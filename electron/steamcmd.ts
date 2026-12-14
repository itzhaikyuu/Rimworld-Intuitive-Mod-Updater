import { app } from 'electron';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  SteamCmdDownloadProgressEvent,
  SteamCmdDownloadResult,
  SteamCmdSetupEvent,
} from '../src/types/mods';
import { ensureDir, readConfig, writeConfig } from './config';
import { resolveEffectivePaths } from './instances';
import { writeModActiveToModsConfig } from './modsConfigXml';
import { buildDependencySkipResult } from './dependencySkip';
import {
  RIMWORLD_APP_ID,
  buildWorkshopBatchArgs,
  buildWorkshopDownloadArgs,
  parseBatchOutputLine,
} from './steamcmdBatch';
import {
  acquireSteamCmdSession,
  killProcessTree,
  releaseSteamCmdSession,
} from './steamCmdSession';
import {
  findInstalledWorkshopMod,
  findModFolderByPackageId,
  installStagingModToModsFolder,
  readModAboutXml,
} from './mods';
import {
  isNumericFolderName,
  pickModFolderName,
  sanitizeModFolderName,
} from './modFolderName';

const execFileAsync = promisify(execFile);

/**
 * Only one SteamCMD process may touch the staging folder at a time.
 *
 * Two clients sharing one `-force_install_dir` corrupt each other's download
 * state and surface as "Download item failed (Failure)", so modpack installs,
 * the download queue and the updater queue behind this lock.
 */
let steamCmdLock: Promise<void> = Promise.resolve();

async function withSteamCmdLock<T>(task: () => Promise<T>): Promise<T> {
  const previous = steamCmdLock;
  let release: () => void = () => {};
  steamCmdLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await task();
  } finally {
    release();
  }
}

const STEAMCMD_ZIP_URL =
  'https://client-update.steamstatic.com/installer/steamcmd.zip';

type DownloadProgressFn = (event: SteamCmdDownloadProgressEvent) => void;

/**
 * SteamCMD runs that are still alive, keyed by the queue item that started
 * them. Removing a queued item has to stop its process, otherwise the download
 * carries on and drops the mod on disk after the user cancelled it.
 */
const activeSteamCmdDownloads = new Map<string, ChildProcess>();

/**
 * Queue items the user has cancelled, whether or not a process was running.
 *
 * The map above only covers the seconds when SteamCMD is actually alive. An
 * item can be cancelled while it waits for the SteamCMD lock, during the retry
 * back-off, or just after Steam reports success — and in every one of those
 * windows there is no child to kill. Recording the intent is what stops the
 * retry loop from starting a fresh download and stops the staged copy from
 * being installed after the user cancelled it.
 */
const cancelledDownloads = new Set<string>();

/**
 * Queue items taking part in a running batched SteamCMD download.
 *
 * One process downloads a whole batch, so there is no per-item child to kill:
 * cancelling an item records the intent above, the batch skips that item, and
 * the rest of the batch keeps going instead of being killed with it.
 */
const batchDownloadItemIds = new Set<string>();

export function isWorkshopDownloadCancelled(queueItemId: string): boolean {
  return cancelledDownloads.has(String(queueItemId ?? '').trim());
}

export function cancelWorkshopDownload(queueItemId: string): boolean {
  const key = String(queueItemId ?? '').trim();
  if (!key) return false;
  cancelledDownloads.add(key);
  // A batched run belongs to several queue items at once; killing it would
  // cancel the ones the user kept. The batch checks this flag per item.
  if (batchDownloadItemIds.has(key)) return true;
  const child = activeSteamCmdDownloads.get(key);
  if (!child) return true;
  activeSteamCmdDownloads.delete(key);
  killProcessTree(child);
  return true;
}

export function getSteamCmdCandidatePaths(savedPath: string): string[] {
  const candidates: string[] = [];
  const pushUnique = (p: string) => {
    const trimmed = p.trim();
    if (trimmed && !candidates.includes(trimmed)) {
      candidates.push(trimmed);
    }
  };

  if (savedPath) pushUnique(savedPath);

  // RIMU's own copy first: it needs no administrator rights and is never tied
  // to a drive letter. Everything else is a guess based on this machine's
  // environment, not a fixed path.
  pushUnique(path.join(app.getPath('userData'), 'steamcmd', 'steamcmd.exe'));

  const systemDrive = process.env.SystemDrive || '';
  if (systemDrive) {
    pushUnique(path.join(systemDrive + path.sep, 'steamcmd', 'steamcmd.exe'));
  }
  for (const root of [
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.ProgramW6432,
  ]) {
    if (root) pushUnique(path.join(root, 'SteamCMD', 'steamcmd.exe'));
  }
  if (process.env.LOCALAPPDATA) {
    pushUnique(path.join(process.env.LOCALAPPDATA, 'SteamCMD', 'steamcmd.exe'));
  }

  return candidates;
}

export async function detectExistingSteamCmd(savedPath: string): Promise<{
  foundPath: string | null;
  checkedPaths: string[];
}> {
  const candidates = getSteamCmdCandidatePaths(savedPath);
  for (const candidate of candidates) {
    try {
      const st = await fsp.stat(candidate);
      if (st.isFile()) {
        return { foundPath: candidate, checkedPaths: candidates };
      }
    } catch {
      // candidate does not exist
    }
  }
  return { foundPath: null, checkedPaths: candidates };
}

/**
 * Forgets one item in the staging folder.
 *
 * Deleting only `content/294100/<id>` leaves Steam's `appworkshop_294100.acf`
 * claiming the item is installed with a recorded manifest, and from then on
 * SteamCMD answers `ERROR! Download item <id> failed (Failure)` on every retry
 * instead of downloading again. The manifest is regenerated on the next run, so
 * it is removed together with the content.
 */
async function resetStagingItem(
  stagingDir: string,
  contentDir: string
): Promise<void> {
  await fsp.rm(contentDir, { recursive: true, force: true }).catch(() => {});
  await fsp
    .rm(path.join(stagingDir, 'steamapps', 'workshop', 'appworkshop_294100.acf'), {
      force: true,
    })
    .catch(() => {});
  await fsp
    .rm(path.join(stagingDir, 'steamapps', 'workshop', 'temp'), {
      recursive: true,
      force: true,
    })
    .catch(() => {});
}

async function isDirWritable(dirPath: string): Promise<boolean> {
  try {
    await ensureDir(dirPath);
    const probe = path.join(dirPath, `.write-test-${Date.now()}`);
    await fsp.writeFile(probe, 'ok', 'utf-8');
    await fsp.rm(probe, { force: true });
    return true;
  } catch {
    return false;
  }
}

async function resolveSteamCmdInstallTarget(): Promise<{
  dir: string;
  exe: string;
  usedFallback: boolean;
}> {
  // RIMU installs its own SteamCMD inside its user data folder, so updating
  // SteamCMD never needs an elevated prompt or a specific drive.
  const managedDir = path.join(app.getPath('userData'), 'steamcmd');
  if (await isDirWritable(managedDir)) {
    return {
      dir: managedDir,
      exe: path.join(managedDir, 'steamcmd.exe'),
      usedFallback: false,
    };
  }

  const fallbackDir = path.join(app.getPath('temp'), 'rimu-steamcmd');
  await ensureDir(fallbackDir);
  return {
    dir: fallbackDir,
    exe: path.join(fallbackDir, 'steamcmd.exe'),
    usedFallback: true,
  };
}

async function runSilentSteamCmdVerification(exePath: string): Promise<void> {
  try {
    await execFileAsync(exePath, ['+quit'], {
      cwd: path.dirname(exePath),
      timeout: 25000,
      windowsHide: true,
      shell: false,
    });
  } catch {
    // SteamCMD may exit non-zero on first self-update bootstrap pass
  }
}

async function extractSteamCmdZip(zipPath: string, destDir: string): Promise<void> {
  await ensureDir(destDir);
  await execFileAsync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Expand-Archive -LiteralPath $env:STEAMCMD_ZIP -DestinationPath $env:STEAMCMD_DIR -Force',
    ],
    {
      windowsHide: true,
      shell: false,
      timeout: 60000,
      env: {
        ...process.env,
        STEAMCMD_ZIP: zipPath,
        STEAMCMD_DIR: destDir,
      },
    }
  );
}

export async function runSteamCmdAutoSetup(
  emit: (event: SteamCmdSetupEvent) => void
): Promise<string | null> {
  try {
    const cfg = await readConfig();
    emit({
      type: 'status',
      phase: 'checking',
      label: 'Checking SteamCMD installation...',
    });
    emit({
      type: 'log',
      line: 'Scanning saved path and common Windows SteamCMD locations...',
    });

    const { foundPath, checkedPaths } = await detectExistingSteamCmd(
      cfg.steamCmdPath
    );

    for (const p of checkedPaths) {
      emit({
        type: 'log',
        line: `Checked: ${p}${p === foundPath ? ' [FOUND]' : ' [not found]'}`,
      });
    }

    if (foundPath) {
      if (foundPath !== cfg.steamCmdPath) {
        await writeConfig({ ...cfg, steamCmdPath: foundPath });
        emit({ type: 'log', line: `Saved SteamCMD path to config: ${foundPath}` });
      }
      emit({
        type: 'log',
        line: 'Verifying SteamCMD silently (windowsHide: true, shell: false)...',
      });
      await runSilentSteamCmdVerification(foundPath);
      emit({
        type: 'status',
        phase: 'ready',
        label: 'Ready',
        steamCmdPath: foundPath,
      });
      emit({ type: 'log', line: `SteamCMD Ready at ${foundPath}` });
      emit({
        type: 'done',
        ok: true,
        status: 'Ready',
        steamCmdPath: foundPath,
        installed: false,
      });
      return foundPath;
    }

    const target = await resolveSteamCmdInstallTarget();
    if (target.usedFallback) {
      emit({
        type: 'log',
        line: `The RIMU folder is not writable; installing SteamCMD in ${target.dir}`,
      });
    }

    const zipPath = path.join(target.dir, 'steamcmd.zip');
    emit({
      type: 'status',
      phase: 'downloading',
      label: 'Downloading SteamCMD...',
    });
    emit({
      type: 'log',
      line: `SteamCMD not found. Downloading ${STEAMCMD_ZIP_URL}...`,
    });

    const dlRes = await fetch(STEAMCMD_ZIP_URL);
    if (!dlRes.ok || !dlRes.body) {
      throw new Error(`Failed to download SteamCMD (${dlRes.status})`);
    }

    const totalBytes = Number(dlRes.headers.get('content-length') || 0);
    const reader = dlRes.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    let lastReportedPct = -25;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        if (totalBytes > 0) {
          const pct = Math.floor((received / totalBytes) * 100);
          if (pct - lastReportedPct >= 25) {
            lastReportedPct = pct;
            emit({
              type: 'log',
              line: `Downloading SteamCMD... ${pct}% (${(received / (1024 * 1024)).toFixed(2)} MB)`,
            });
          }
        }
      }
    }

    const zipBuffer = Buffer.concat(chunks);
    await fsp.writeFile(zipPath, zipBuffer);
    emit({
      type: 'log',
      line: `Downloaded steamcmd.zip (${(zipBuffer.byteLength / (1024 * 1024)).toFixed(2)} MB)`,
    });

    emit({ type: 'status', phase: 'extracting', label: 'Extracting...' });
    emit({
      type: 'log',
      line: `Extracting steamcmd.zip into ${target.dir}...`,
    });
    await extractSteamCmdZip(zipPath, target.dir);
    await fsp.rm(zipPath, { force: true });

    if (!fs.existsSync(target.exe)) {
      throw new Error(`Extraction completed, but ${target.exe} was not found.`);
    }

    await writeConfig({ ...cfg, steamCmdPath: target.exe });
    emit({ type: 'log', line: `Saved ${target.exe} to local config.` });
    emit({
      type: 'log',
      line: 'Running silent SteamCMD verification (windowsHide: true, shell: false)...',
    });
    await runSilentSteamCmdVerification(target.exe);

    emit({
      type: 'status',
      phase: 'ready',
      label: 'Ready',
      steamCmdPath: target.exe,
    });
    emit({ type: 'log', line: `SteamCMD Ready at ${target.exe}` });
    emit({
      type: 'done',
      ok: true,
      status: 'Ready',
      steamCmdPath: target.exe,
      installed: true,
    });
    return target.exe;
  } catch (err) {
    const msg = (err as Error).message;
    emit({
      type: 'status',
      phase: 'error',
      label: `SteamCMD setup error: ${msg}`,
    });
    emit({ type: 'log', line: `Error: ${msg}` });
    emit({
      type: 'done',
      ok: false,
      status: 'Error',
      steamCmdPath: '',
      installed: false,
      error: msg,
    });
    return null;
  }
}

/**
 * Finds the SteamCMD binary a download runs with, installing RIMU's own copy
 * when the machine has none. Returns a ready-to-return error instead.
 */
async function ensureSteamCmdExecutable(
  onProgress: DownloadProgressFn,
  queueItemId: string,
  workshopId: string
): Promise<{ exe: string } | { error: string }> {
  const cfg = await readConfig();
  const configured = cfg.steamCmdPath;
  if (configured && fs.existsSync(configured)) return { exe: configured };

  const detected = await detectExistingSteamCmd(configured);
  if (detected.foundPath) {
    await writeConfig({ ...cfg, steamCmdPath: detected.foundPath });
    return { exe: detected.foundPath };
  }

  // A first download should just work: install SteamCMD into RIMU's own folder
  // and carry on, instead of sending the user to Settings.
  onProgress({
    queueItemId,
    workshopId,
    progress: 5,
    statusText: 'Setting up SteamCMD...',
    logLine: 'SteamCMD was not found, so RIMU is installing its own copy.',
    level: 'info',
  });
  const installedPath = await runSteamCmdAutoSetup((event) => {
    onProgress({
      queueItemId,
      workshopId,
      progress: 5,
      logLine:
        event.type === 'log'
          ? event.line
          : `${event.label ?? 'Setting up SteamCMD'}...`,
      level: 'info',
    });
  });
  if (!installedPath) {
    return {
      error:
        'SteamCMD could not be installed automatically. Open Settings, then Auto-Detect or browse to steamcmd.exe.',
    };
  }
  return { exe: installedPath };
}

/** What one SteamCMD attempt for a single item ended up doing. */
interface AttemptResult {
  code: number | null;
  errorMessage?: string;
  sawSuccess: boolean;
  sawFailure: string;
  cancelled: boolean;
}

/** Progress of one item, kept between output lines. */
interface AttemptState {
  progress: number;
  sawSuccess: boolean;
  sawFailure: string;
  downloadedBytes: number;
  totalBytes: number;
}

function createAttemptState(): AttemptState {
  return {
    progress: 15,
    sawSuccess: false,
    sawFailure: '',
    downloadedBytes: 0,
    totalBytes: 0,
  };
}

/**
 * Turns one SteamCMD output line into a queue progress event.
 *
 * The single-item path and the warm session path both feed this, so the queue
 * shows the same percentages whichever one is running.
 */
function trackItemLine(params: {
  state: AttemptState;
  line: string;
  workshopId: string;
  queueItemId: string;
  onProgress: (event: SteamCmdDownloadProgressEvent) => void;
}): void {
  const { state, line, workshopId, queueItemId, onProgress } = params;

  const lower = line.toLowerCase();
  if (lower.includes('logging in')) {
    state.progress = Math.max(state.progress, 30);
  } else if (lower.includes('downloading item')) {
    state.progress = Math.max(state.progress, 50);
  } else if (lower.includes('success. downloaded item')) {
    state.progress = Math.max(state.progress, 85);
    state.sawSuccess = true;
  } else if (
    lower.includes('error! download item') ||
    lower.includes('failed (failure)') ||
    lower.includes('no connection') ||
    lower.includes('failed to download')
  ) {
    state.sawFailure = line;
  }

  // SteamCMD prints "progress: 44.60 (1234567 / 2768291)" while it
  // downloads; older builds use a plain percentage.
  const pctMatch =
    line.match(/progress:\s*(\d{1,3}(?:\.\d+)?)\s*(?:%|\()/i) ??
    line.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
  if (pctMatch) {
    const parsedPct = Math.round(Number(pctMatch[1]));
    if (parsedPct > 0 && parsedPct <= 100) {
      state.progress = Math.max(
        state.progress,
        Math.min(85, Math.round(35 + parsedPct * 0.5))
      );
    }
  }

  const bytesMatch = line.match(/\((\d+)\s*\/\s*(\d+)\)/);
  if (bytesMatch) {
    const done = Number(bytesMatch[1]);
    const total = Number(bytesMatch[2]);
    if (Number.isFinite(done) && Number.isFinite(total) && total >= done) {
      state.downloadedBytes = done;
      state.totalBytes = total;
    }
  }

  onProgress({
    queueItemId,
    workshopId,
    progress: state.progress,
    statusText: 'Downloading via SteamCMD...',
    logLine: line,
    level: lower.includes('error') || lower.includes('failed') ? 'warn' : 'info',
    downloadedBytes: state.downloadedBytes || undefined,
    totalBytes: state.totalBytes || undefined,
  });
}

async function runDownloadWithSteamCmd(params: {
  queueItemId: string;
  workshopId: string;
  targetFolder?: string;
  backupUpdatedMods?: boolean;
  skipIfInstalled?: boolean;
  onProgress: (event: SteamCmdDownloadProgressEvent) => void;
}): Promise<SteamCmdDownloadResult> {
  const { queueItemId, workshopId, onProgress } = params;
  const cleanId = workshopId.trim();

  if (!/^\d{5,12}$/.test(cleanId)) {
    return {
      ok: false,
      workshopId: cleanId,
      error: `Invalid Workshop numeric ID: ${cleanId}`,
    };
  }

  const explicitTargetFolder = params.targetFolder?.trim() || '';

  // Auto-queued dependencies are only queued because the queue believed they
  // were missing. Check the filesystem before touching config or SteamCMD, so a
  // stale renderer scan can never download Harmony a second time.
  if (params.skipIfInstalled && explicitTargetFolder) {
    const skipped = await buildDependencySkipResult({
      queueItemId,
      workshopId: cleanId,
      modsFolderPath: explicitTargetFolder,
      onProgress,
    });
    if (skipped) return skipped;
  }

  const cfg = await readConfig();
  const effectivePaths = await resolveEffectivePaths(cfg);
  const modsFolderPath = explicitTargetFolder || effectivePaths.modsFolderPath;
  const backupUpdatedMods =
    typeof params.backupUpdatedMods === 'boolean'
      ? params.backupUpdatedMods
      : cfg.backupUpdatedMods;

  // Same check for callers that rely on the configured mods folder.
  if (params.skipIfInstalled) {
    const skipped = await buildDependencySkipResult({
      queueItemId,
      workshopId: cleanId,
      modsFolderPath,
      onProgress,
    });
    if (skipped) return skipped;
  }

  const steamCmd = await ensureSteamCmdExecutable(
    onProgress,
    queueItemId,
    cleanId
  );
  if ('error' in steamCmd) {
    return { ok: false, workshopId: cleanId, error: steamCmd.error };
  }
  const steamCmdExe = steamCmd.exe;

  const stagingDir = path.join(app.getPath('userData'), 'steamcmd-staging');
  await ensureDir(stagingDir);

  const expectedContentDir = path.join(
    stagingDir,
    'steamapps',
    'workshop',
    'content',
    '294100',
    cleanId
  );

  const fastMode = cfg.steamCmdFastMode === true;

  // Without the flag every run starts from a clean staging folder, as before.
  // With it the folder and its manifest stay in place, so Steam only fetches
  // what changed; clearing them is then a deliberate repair, not a routine.
  if (!fastMode) await resetStagingItem(stagingDir, expectedContentDir);

  const args = buildWorkshopDownloadArgs(stagingDir, cleanId, {
    validate: !fastMode,
  });

  onProgress({
    queueItemId,
    workshopId: cleanId,
    progress: 10,
    statusText: 'Starting SteamCMD...',
    logLine: `Running SteamCMD silently for Workshop ID ${cleanId}...`,
    level: 'info',
  });

  const runAttempt = (): Promise<AttemptResult> =>
    new Promise((resolve) => {
    const state = createAttemptState();

    // Cancelled while this attempt was waiting for the SteamCMD lock: do not
    // start a download nobody wants any more.
    if (isWorkshopDownloadCancelled(queueItemId)) {
      resolve({
        code: null,
        sawSuccess: false,
        sawFailure: '',
        cancelled: true,
      });
      return;
    }

    const child = spawn(steamCmdExe, args, {
      cwd: path.dirname(steamCmdExe),
      windowsHide: true,
      shell: false,
    });
    activeSteamCmdDownloads.set(queueItemId, child);
    const releaseSlot = () => {
      if (activeSteamCmdDownloads.get(queueItemId) === child) {
        activeSteamCmdDownloads.delete(queueItemId);
      }
    };

    const handleChunk = (chunk: Buffer) => {
      const text = chunk.toString('utf-8');
      for (const rawLine of text.split(/\r?\n|\r/)) {
        const line = rawLine.trim();
        if (!line) continue;
        trackItemLine({
          state,
          line,
          workshopId: cleanId,
          queueItemId,
          onProgress,
        });
      }
    };

    child.stdout?.on('data', handleChunk);
    child.stderr?.on('data', handleChunk);

    child.on('error', (err) => {
      releaseSlot();
      resolve({
        code: 1,
        errorMessage: err.message,
        sawSuccess: state.sawSuccess,
        sawFailure: state.sawFailure,
        cancelled: isWorkshopDownloadCancelled(queueItemId),
      });
    });

    child.on('close', (code) => {
      releaseSlot();
      resolve({
        code,
        sawSuccess: state.sawSuccess,
        sawFailure: state.sawFailure,
        cancelled: isWorkshopDownloadCancelled(queueItemId),
      });
    });
  });

  /**
   * Fetches the item with the warm SteamCMD process instead of a new one.
   *
   * Returns null when no process can be kept open, so the caller runs the item
   * the old way rather than failing because of a feature it does not need.
   */
  const runSessionAttempt = async (): Promise<AttemptResult | null> => {
    const session = await acquireSteamCmdSession(steamCmdExe, stagingDir);
    if (!session) return null;
    const state = createAttemptState();
    // The cancel path kills whatever process the queue item owns, so a warm
    // session has to be registered the same way a plain process is.
    const child = session.child;
    activeSteamCmdDownloads.set(queueItemId, child);
    try {
      const result = await session.download(cleanId, {
        onLine: (line) =>
          trackItemLine({
            state,
            line,
            workshopId: cleanId,
            queueItemId,
            onProgress,
          }),
        shouldCancel: () => isWorkshopDownloadCancelled(queueItemId),
      });
      // The process died before saying anything about the item: let the plain
      // path try, it rebuilds its own process for every attempt.
      if (
        result.exited &&
        !result.sawSuccess &&
        !result.sawFailure &&
        !result.cancelled
      ) {
        return null;
      }
      return {
        code: result.exited ? 1 : 0,
        sawSuccess: result.sawSuccess,
        sawFailure: result.sawFailure,
        cancelled:
          result.cancelled || isWorkshopDownloadCancelled(queueItemId),
      };
    } finally {
      if (activeSteamCmdDownloads.get(queueItemId) === child) {
        activeSteamCmdDownloads.delete(queueItemId);
      }
    }
  };

  const runOnce = async (): Promise<AttemptResult> => {
    if (fastMode) {
      const viaSession = await runSessionAttempt();
      if (viaSession) return viaSession;
    }
    return runAttempt();
  };

  // A Workshop download that Steam itself reports as failed (network blip,
  // Steam outage, half-written depot) still exits with code 0 and leaves a
  // folder behind. Retrying is the difference between a clear failure and a
  // "no About/About.xml" error on a mod that is perfectly fine.
  const execResult = await withSteamCmdLock(async () => {
    let attempt = await runOnce();
    // Steam answers "(Failure)" for transient CDN/rate-limit blips that clear
    // up on their own, so back off far enough for that to happen instead of
    // hammering it twice a second.
    const retryDelays = [5000, 20000, 60000];
    for (const [index, delayMs] of retryDelays.entries()) {
      // A cancelled item must not be retried: the kill already ended the run,
      // and starting another SteamCMD would download what the user cancelled.
      if (attempt.cancelled || isWorkshopDownloadCancelled(queueItemId)) break;
      // A SteamCMD binary that cannot be spawned will not start on a retry.
      if (attempt.errorMessage) break;
      if (attempt.sawSuccess && !attempt.sawFailure) break;
      onProgress({
        queueItemId,
        workshopId: cleanId,
        progress: 10,
        statusText: `Steam download failed — retrying in ${Math.round(
          delayMs / 1000
        )}s (${index + 2}/${retryDelays.length + 1})...`,
        logLine: `SteamCMD reported "${
          attempt.sawFailure || 'no successful download'
        }" for ${cleanId}; retrying in ${Math.round(delayMs / 1000)}s...`,
        level: 'warn',
      });
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      // The pause is a long window for a cancel to arrive.
      if (isWorkshopDownloadCancelled(queueItemId)) break;
      await resetStagingItem(stagingDir, expectedContentDir);
      attempt = await runOnce();
    }
    return attempt;
  });

  if (execResult.cancelled || isWorkshopDownloadCancelled(queueItemId)) {
    await resetStagingItem(stagingDir, expectedContentDir);
    return {
      ok: false,
      workshopId: cleanId,
      cancelled: true,
      error: 'Download cancelled.',
    };
  }

  if (execResult.errorMessage) {
    return {
      ok: false,
      workshopId: cleanId,
      error: `Failed to spawn SteamCMD: ${execResult.errorMessage}`,
    };
  }

  const stagedDirExists = fs.existsSync(expectedContentDir);
  const hasStagedAbout = fs.existsSync(
    path.join(expectedContentDir, 'About', 'About.xml')
  );
  // Steam says nothing new about an item that is already cached and current,
  // so an item folder left by an earlier run counts as delivered too.
  // Only a clean exit counts: a run that died on a network error says nothing
  // about the copy already in staging, and installing that would ship a stale
  // mod as fresh.
  const cachedCopy =
    fastMode &&
    stagedDirExists &&
    execResult.code === 0 &&
    !execResult.sawFailure &&
    !execResult.sawSuccess;
  if (!stagedDirExists || execResult.sawFailure || (!execResult.sawSuccess && !cachedCopy)) {
    const reason =
      execResult.sawFailure ||
      (execResult.sawSuccess
        ? 'Steam finished, but the downloaded folder is empty'
        : `SteamCMD exited with code ${execResult.code ?? 'unknown'} before finishing`);
    return {
      ok: false,
      workshopId: cleanId,
      error: `Steam could not download ${cleanId} (${reason}) after 4 attempts. Nothing was changed — Steam's Workshop is usually back within a few minutes.`,
    };
  }

  if (!hasStagedAbout) {
    return {
      ok: false,
      workshopId: cleanId,
      error: `Workshop item ${cleanId} downloaded, but it has no About/About.xml, so RimWorld would not load it as a mod. Nothing was changed.`,
    };
  }

  // Cancelled after Steam finished but before anything was copied: the mod
  // must not land in the Mods folder after the user asked it to stop.
  if (isWorkshopDownloadCancelled(queueItemId)) {
    await resetStagingItem(stagingDir, expectedContentDir);
    return {
      ok: false,
      workshopId: cleanId,
      cancelled: true,
      error: 'Download cancelled.',
    };
  }

  return installStagedWorkshopItem({
    queueItemId,
    workshopId: cleanId,
    stagingDir,
    expectedContentDir,
    modsFolderPath,
    backupUpdatedMods,
    keepStagedCopy: fastMode,
    onProgress,
  });
}

/**
 * Turns a SteamCMD staging folder into a mod in the Mods folder.
 *
 * Shared by the single-item download and the batched one, so both name
 * folders, take backups and write the load order the same way.
 */
async function installStagedWorkshopItem(params: {
  queueItemId: string;
  workshopId: string;
  stagingDir: string;
  expectedContentDir: string;
  modsFolderPath: string;
  backupUpdatedMods: boolean;
  /** Keep the staged item and its manifest so the next download is a delta. */
  keepStagedCopy?: boolean;
  onProgress: DownloadProgressFn;
}): Promise<SteamCmdDownloadResult> {
  const {
    queueItemId,
    workshopId,
    stagingDir,
    expectedContentDir,
    modsFolderPath,
    backupUpdatedMods,
    keepStagedCopy,
    onProgress,
  } = params;
  const cleanId = workshopId;

  // Cancelled after Steam finished but before anything was copied: the mod
  // must not land in the Mods folder after the user asked it to stop.
  if (isWorkshopDownloadCancelled(queueItemId)) {
    await resetStagingItem(stagingDir, expectedContentDir);
    return {
      ok: false,
      workshopId: cleanId,
      cancelled: true,
      error: 'Download cancelled.',
    };
  }

  // Update the folder the mod already lives in, matched by Workshop id first
  // and by packageId after that: a folder the user (or RimSort) renamed keeps
  // its name, and no second copy appears under the numeric id.
  const installed = await findInstalledWorkshopMod(modsFolderPath, cleanId);
  const stagedAbout = await readModAboutXml(expectedContentDir, cleanId);
  const packageId = (stagedAbout?.packageId ?? '').trim();
  const readableName = sanitizeModFolderName(stagedAbout?.name);
  const takenFolders = await fsp
    .readdir(modsFolderPath)
    .catch(() => [] as string[]);

  let installFolder =
    installed?.folder ??
    (packageId
      ? await findModFolderByPackageId(modsFolderPath, packageId)
      : null) ??
    '';

  if (!installFolder) {
    // New mod: use its real name so the folder can be recognised on disk.
    installFolder = pickModFolderName(readableName || cleanId, takenFolders);
    if (!installFolder) installFolder = cleanId;
  } else if (isNumericFolderName(installFolder) && readableName) {
    // "No more numbers": rename the id-named folder once, in place, provided
    // the readable name is not already used by a different mod.
    const nameIsFree = !takenFolders.some(
      (name) => name.toLowerCase() === readableName.toLowerCase()
    );
    if (nameIsFree) {
      try {
        await fsp.rename(
          path.join(modsFolderPath, installFolder),
          path.join(modsFolderPath, readableName)
        );
        onProgress({
          queueItemId,
          workshopId: cleanId,
          progress: 88,
          logLine: `Renamed mod folder ${installFolder} to ${readableName}`,
          level: 'info',
        });
        installFolder = readableName;
      } catch {
        // A locked folder keeps its old name; the update still installs into it.
      }
    }
  }

  onProgress({
    queueItemId,
    workshopId: cleanId,
    progress: 90,
    statusText: 'Copying mod to RimWorld Mods folder...',
    logLine: `Copying ${expectedContentDir} -> ${path.join(modsFolderPath, installFolder)}`,
    level: 'info',
  });

  try {
    const { destDir, backedUpPath } = await installStagingModToModsFolder({
      stagingModDir: expectedContentDir,
      modsFolderPath,
      modId: installFolder,
      backupUpdatedMods,
    });

    if (backedUpPath) {
      onProgress({
        queueItemId,
        workshopId: cleanId,
        progress: 94,
        logLine: `Backed up existing mod folder to ${backedUpPath}`,
        level: 'info',
      });
    }

    const aboutInfo = await readModAboutXml(destDir, cleanId);
    const modName = aboutInfo?.name || `Workshop Mod ${cleanId}`;
    const aboutDependencies = aboutInfo?.dependencies ?? [];

    if (aboutDependencies.length > 0) {
      const depList = aboutDependencies
        .map((d) =>
          d.workshopId
            ? `${d.displayName} (${d.packageId}, ID ${d.workshopId})`
            : `${d.displayName} (${d.packageId})`
        )
        .join(', ');
      onProgress({
        queueItemId,
        workshopId: cleanId,
        progress: 98,
        logLine: `About/About.xml dependencies for ${modName}: ${depList}`,
        level: 'info',
      });
    } else {
      onProgress({
        queueItemId,
        workshopId: cleanId,
        progress: 98,
        logLine: `Parsed About/About.xml for ${modName} (no additional dependencies listed).`,
        level: 'info',
      });
    }

    // The mod is in the active Mods folder now. When "add new downloads to my
    // load order" is on, it also joins the active load order, so the game loads
    // it without the user opening RimSort or hunting for ModsConfig.xml.
    if (aboutInfo?.packageId) {
      try {
        const cfg = await readConfig();
        if (cfg.autoProvisionInstances) {
          const paths = await resolveEffectivePaths(cfg);
          if (paths.modsConfigPath) {
            const loadOrder = await writeModActiveToModsConfig(
              paths.modsConfigPath,
              aboutInfo.packageId,
              true
            );
            if (loadOrder.changed) {
              onProgress({
                queueItemId,
                workshopId: cleanId,
                progress: 99,
                logLine: `Added ${aboutInfo.packageId} to the load order (${loadOrder.path})`,
                level: 'info',
              });
            }
          }
        }
      } catch (err) {
        onProgress({
          queueItemId,
          workshopId: cleanId,
          progress: 99,
          logLine: `Could not add ${aboutInfo.packageId} to the load order: ${
            (err as Error).message
          }`,
          level: 'warn',
        });
      }
    }

    // The mod now lives in the Mods folder. Without the cache flag the staged
    // copy is dead weight; with it, it is what makes the next update small.
    if (!keepStagedCopy) {
      await resetStagingItem(stagingDir, expectedContentDir);
    }

    onProgress({
      queueItemId,
      workshopId: cleanId,
      progress: 100,
      statusText: 'Extracted',
      logLine: `Installed ${modName} (${cleanId}) to ${destDir}`,
      level: 'info',
    });

    return {
      ok: true,
      workshopId: cleanId,
      installedPath: destDir,
      modName,
      aboutDependencies,
    };
  } catch (err) {
    return {
      ok: false,
      workshopId: cleanId,
      error: (err as Error).message,
    };
  }
}

/**
 * Download one Workshop item into the Mods folder, unless the user cancels it.
 *
 * The wrapper only forgets the cancellation flag. Every exit path, including
 * the early ones above, has to leave the id clean, otherwise a later queue
 * item that reuses the id would abort itself on a stale cancel.
 */
export async function downloadWorkshopModWithSteamCmd(params: {
  queueItemId: string;
  workshopId: string;
  targetFolder?: string;
  backupUpdatedMods?: boolean;
  skipIfInstalled?: boolean;
  onProgress: (event: SteamCmdDownloadProgressEvent) => void;
}): Promise<SteamCmdDownloadResult> {
  try {
    return await runDownloadWithSteamCmd(params);
  } finally {
    cancelledDownloads.delete(String(params.queueItemId ?? '').trim());
  }
}

/**
 * Runs one SteamCMD process for a whole batch and streams its output to the
 * queue item Steam is currently working on.
 *
 * Steam names the item in its progress lines, so the batch can report per-mod
 * progress even though a single process does the work.
 */
function runBatchSteamCmdAttempt(params: {
  steamCmdExe: string;
  args: string[];
  firstWorkshopId: string;
  queueIdByWorkshopId: Map<string, string>;
  onProgress: DownloadProgressFn;
}): Promise<void> {
  return new Promise((resolve) => {
    let currentWorkshopId = params.firstWorkshopId;
    let currentProgress = 15;
    let downloadedBytes = 0;
    let totalBytes = 0;

    const child = spawn(params.steamCmdExe, params.args, {
      cwd: path.dirname(params.steamCmdExe),
      windowsHide: true,
      shell: false,
    });

    const handleChunk = (chunk: Buffer) => {
      for (const rawLine of chunk.toString('utf-8').split(/\r?\n|\r/)) {
        const line = rawLine.trim();
        if (!line) continue;
        const parsed = parseBatchOutputLine(line);

        if (parsed.workshopId && params.queueIdByWorkshopId.has(parsed.workshopId)) {
          if (parsed.workshopId !== currentWorkshopId) {
            currentWorkshopId = parsed.workshopId;
            currentProgress = 15;
            downloadedBytes = 0;
            totalBytes = 0;
          }
        }

        const queueItemId = params.queueIdByWorkshopId.get(currentWorkshopId);
        if (!queueItemId) continue;

        if (parsed.sawSuccess) currentProgress = Math.max(currentProgress, 85);
        if (parsed.percent !== null) {
          currentProgress = Math.max(
            currentProgress,
            Math.min(85, Math.round(35 + parsed.percent * 0.5))
          );
        }
        if (parsed.downloadedBytes !== null) downloadedBytes = parsed.downloadedBytes;
        if (parsed.totalBytes !== null) totalBytes = parsed.totalBytes;

        params.onProgress({
          queueItemId,
          workshopId: currentWorkshopId,
          progress: currentProgress,
          statusText: 'Downloading via SteamCMD...',
          logLine: line,
          level: parsed.isError && !parsed.sawSuccess ? 'warn' : 'info',
          downloadedBytes: downloadedBytes || undefined,
          totalBytes: totalBytes || undefined,
        });
      }
    };

    child.stdout?.on('data', handleChunk);
    child.stderr?.on('data', handleChunk);
    child.on('error', () => resolve());
    child.on('close', () => resolve());
  });
}

export interface SteamCmdBatchRequestItem {
  queueItemId: string;
  workshopId: string;
  skipIfInstalled?: boolean;
}

/**
 * Downloads a batch through the warm SteamCMD process, one item at a time.
 *
 * Returns false when no process can be kept open, so the caller starts a plain
 * process for the batch instead.
 */
async function runBatchSteamCmdSession(params: {
  steamCmdExe: string;
  stagingDir: string;
  pending: Array<{ queueItemId: string; workshopId: string }>;
  onProgress: DownloadProgressFn;
}): Promise<boolean> {
  const session = await acquireSteamCmdSession(
    params.steamCmdExe,
    params.stagingDir
  );
  if (!session) return false;

  for (const entry of params.pending) {
    if (isWorkshopDownloadCancelled(entry.queueItemId)) continue;

    let progress = 15;
    let downloadedBytes = 0;
    let totalBytes = 0;
    const result = await session.download(entry.workshopId, {
      onLine: (line) => {
        const parsed = parseBatchOutputLine(line);
        if (parsed.sawSuccess) progress = Math.max(progress, 85);
        if (parsed.percent !== null) {
          progress = Math.max(
            progress,
            Math.min(85, Math.round(35 + parsed.percent * 0.5))
          );
        }
        if (parsed.downloadedBytes !== null) {
          downloadedBytes = parsed.downloadedBytes;
        }
        if (parsed.totalBytes !== null) totalBytes = parsed.totalBytes;

        params.onProgress({
          queueItemId: entry.queueItemId,
          workshopId: entry.workshopId,
          progress,
          statusText: 'Downloading via SteamCMD...',
          logLine: line,
          level: parsed.isError && !parsed.sawSuccess ? 'warn' : 'info',
          downloadedBytes: downloadedBytes || undefined,
          totalBytes: totalBytes || undefined,
        });
      },
      shouldCancel: () => isWorkshopDownloadCancelled(entry.queueItemId),
    });
    if (result.cancelled) continue;
    // A session that dies, or one that stops answering, is not worth waiting
    // on: the remaining items go through the per-item path, which retries.
    if (result.exited || result.timedOut) break;
  }

  return true;
}

export async function downloadWorkshopBatchWithSteamCmd(params: {
  items: SteamCmdBatchRequestItem[];
  targetFolder?: string;
  backupUpdatedMods?: boolean;
  onProgress: DownloadProgressFn;
}): Promise<SteamCmdDownloadResult[]> {
  const { items, onProgress } = params;
  if (items.length === 0) return [];

  const cfg = await readConfig();
  const fastMode = cfg.steamCmdFastMode === true;
  const effectivePaths = await resolveEffectivePaths(cfg);
  const modsFolderPath =
    params.targetFolder?.trim() || effectivePaths.modsFolderPath;
  const backupUpdatedMods =
    typeof params.backupUpdatedMods === 'boolean'
      ? params.backupUpdatedMods
      : cfg.backupUpdatedMods;

  const itemResults: Array<SteamCmdDownloadResult | null> = items.map(
    () => null
  );
  const pending: Array<{
    index: number;
    queueItemId: string;
    workshopId: string;
  }> = [];

  for (const [index, item] of items.entries()) {
    const cleanId = item.workshopId.trim();
    if (!/^\d{5,12}$/.test(cleanId)) {
      itemResults[index] = {
        ok: false,
        workshopId: cleanId,
        error: `Invalid Workshop numeric ID: ${cleanId}`,
      };
      continue;
    }

    // Auto-queued dependencies only need confirming, exactly like the
    // single-item path: a stale renderer scan must not download Harmony twice.
    if (item.skipIfInstalled) {
      const skipped = await buildDependencySkipResult({
        queueItemId: item.queueItemId,
        workshopId: cleanId,
        modsFolderPath,
        onProgress,
      });
      if (skipped) {
        itemResults[index] = skipped;
        continue;
      }
    }

    if (isWorkshopDownloadCancelled(item.queueItemId)) {
      itemResults[index] = {
        ok: false,
        workshopId: cleanId,
        cancelled: true,
        error: 'Download cancelled.',
      };
      continue;
    }

    pending.push({ index, queueItemId: item.queueItemId, workshopId: cleanId });
  }

  const cleanupCancels = () => {
    for (const entry of pending) {
      cancelledDownloads.delete(entry.queueItemId);
    }
  };
  const finish = () =>
    itemResults.map(
      (result, index) =>
        result ?? {
          ok: false,
          workshopId: items[index]?.workshopId?.trim() ?? '',
          error: 'No download result was produced.',
        }
    );

  if (pending.length === 0) {
    cleanupCancels();
    return finish();
  }

  const steamCmd = await ensureSteamCmdExecutable(
    onProgress,
    pending[0].queueItemId,
    pending[0].workshopId
  );
  if ('error' in steamCmd) {
    for (const entry of pending) {
      itemResults[entry.index] = {
        ok: false,
        workshopId: entry.workshopId,
        error: steamCmd.error,
      };
    }
    cleanupCancels();
    return finish();
  }

  const stagingDir = path.join(app.getPath('userData'), 'steamcmd-staging');
  await ensureDir(stagingDir);
  const contentDirFor = (workshopId: string) =>
    path.join(
      stagingDir,
      'steamapps',
      'workshop',
      'content',
      RIMWORLD_APP_ID,
      workshopId
    );

  // Cached content and the manifest that describes it stay together: neither
  // is cleared on its own, so Steam never sees a manifest without files.
  if (!fastMode) {
    for (const entry of pending) {
      await resetStagingItem(stagingDir, contentDirFor(entry.workshopId));
    }
  }

  const queueIdByWorkshopId = new Map(
    pending.map((entry) => [entry.workshopId, entry.queueItemId])
  );
  const batchItemIds = new Set(pending.map((entry) => entry.queueItemId));
  for (const id of batchItemIds) batchDownloadItemIds.add(id);

  onProgress({
    queueItemId: pending[0].queueItemId,
    workshopId: pending[0].workshopId,
    progress: 10,
    statusText: `Downloading ${pending.length} mods in one SteamCMD pass...`,
    logLine: `Running one SteamCMD pass for ${pending.length} Workshop item(s): ${pending
      .map((entry) => entry.workshopId)
      .join(', ')}`,
    level: 'info',
  });

  try {
    await withSteamCmdLock(async () => {
      if (fastMode) {
        const usedSession = await runBatchSteamCmdSession({
          steamCmdExe: steamCmd.exe,
          stagingDir,
          pending,
          onProgress,
        });
        if (usedSession) return;
      }
      await runBatchSteamCmdAttempt({
        steamCmdExe: steamCmd.exe,
        args: buildWorkshopBatchArgs(
          stagingDir,
          pending.map((entry) => entry.workshopId),
          { validate: !fastMode }
        ),
        firstWorkshopId: pending[0].workshopId,
        queueIdByWorkshopId,
        onProgress,
      });
    });
  } finally {
    for (const id of batchItemIds) batchDownloadItemIds.delete(id);
  }

  for (const entry of pending) {
    const stagedDir = contentDirFor(entry.workshopId);

    if (isWorkshopDownloadCancelled(entry.queueItemId)) {
      await resetStagingItem(stagingDir, stagedDir);
      itemResults[entry.index] = {
        ok: false,
        workshopId: entry.workshopId,
        cancelled: true,
        error: 'Download cancelled.',
      };
      continue;
    }

    const stagedAbout = fs.existsSync(
      path.join(stagedDir, 'About', 'About.xml')
    );
    if (!stagedAbout) {
      // Steam was told about the item but nothing usable landed. The single
      // item path retries with back-off and reports a precise reason.
      itemResults[entry.index] = await runDownloadWithSteamCmd({
        queueItemId: entry.queueItemId,
        workshopId: entry.workshopId,
        targetFolder: modsFolderPath,
        backupUpdatedMods,
        onProgress,
      });
      continue;
    }

    itemResults[entry.index] = await installStagedWorkshopItem({
      queueItemId: entry.queueItemId,
      workshopId: entry.workshopId,
      stagingDir,
      expectedContentDir: stagedDir,
      modsFolderPath,
      backupUpdatedMods,
      keepStagedCopy: fastMode,
      onProgress,
    });
  }

  cleanupCancels();
  return finish();
}

/**
 * Runs SteamCMD once at startup so its self-update is already done.
 *
 * A fresh SteamCMD binary spends a while replacing itself on first launch, and
 * that wait lands on the first download today. This never installs SteamCMD,
 * never shows a window and never retries: when anything is missing it just
 * returns.
 */
export async function prewarmSteamCmd(): Promise<boolean> {
  try {
    const cfg = await readConfig();
    if (cfg.steamCmdFastMode !== true) return false;
    const detected = await detectExistingSteamCmd(cfg.steamCmdPath);
    if (!detected.foundPath) return false;
    if (detected.foundPath !== cfg.steamCmdPath) {
      await writeConfig({ ...cfg, steamCmdPath: detected.foundPath });
    }

    await new Promise<void>((resolve) => {
      const child = spawn(detected.foundPath as string, ['+quit'], {
        cwd: path.dirname(detected.foundPath as string),
        windowsHide: true,
        shell: false,
        stdio: 'ignore',
      });
      const timer = setTimeout(() => {
        killProcessTree(child);
        resolve();
      }, 180_000);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      child.on('close', done);
      child.on('error', done);
    });
    console.log(`[steamcmd] Warmed SteamCMD at ${detected.foundPath}`);
    return true;
  } catch (err) {
    console.warn(
      '[steamcmd] Could not warm SteamCMD:',
      (err as Error).message
    );
    return false;
  }
}

/** Closes the warm SteamCMD process, e.g. when RIMU quits. */
export function releaseSteamCmdProcess(): void {
  releaseSteamCmdSession();
}
