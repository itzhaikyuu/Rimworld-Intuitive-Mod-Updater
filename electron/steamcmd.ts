import { app } from 'electron';
import { execFile, spawn } from 'node:child_process';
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
import { installStagingModToModsFolder, readModAboutXml } from './mods';

const execFileAsync = promisify(execFile);

const STEAMCMD_ZIP_URL =
  'https://client-update.steamstatic.com/installer/steamcmd.zip';

export function getSteamCmdCandidatePaths(savedPath: string): string[] {
  const candidates: string[] = [];
  const pushUnique = (p: string) => {
    const trimmed = p.trim();
    if (trimmed && !candidates.includes(trimmed)) {
      candidates.push(trimmed);
    }
  };

  if (savedPath) pushUnique(savedPath);

  pushUnique('C:\\steamcmd\\steamcmd.exe');
  pushUnique('C:\\Program Files (x86)\\SteamCMD\\steamcmd.exe');
  pushUnique('C:\\Program Files\\SteamCMD\\steamcmd.exe');

  if (fs.existsSync('D:\\')) {
    pushUnique('D:\\steamcmd\\steamcmd.exe');
  }

  if (process.env.LOCALAPPDATA) {
    pushUnique(path.join(process.env.LOCALAPPDATA, 'SteamCMD', 'steamcmd.exe'));
  }

  pushUnique(path.join(app.getPath('userData'), 'steamcmd', 'steamcmd.exe'));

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
  const defaultDir = 'C:\\steamcmd';
  if (await isDirWritable(defaultDir)) {
    return {
      dir: defaultDir,
      exe: path.join(defaultDir, 'steamcmd.exe'),
      usedFallback: false,
    };
  }

  const fallbackDir = path.join(app.getPath('userData'), 'steamcmd');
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
        line: `C:\\steamcmd not writable; using user-writable fallback ${target.dir}`,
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

export async function downloadWorkshopModWithSteamCmd(params: {
  queueItemId: string;
  workshopId: string;
  targetFolder?: string;
  backupUpdatedMods?: boolean;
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

  const cfg = await readConfig();
  const effectivePaths = await resolveEffectivePaths(cfg);
  const modsFolderPath =
    params.targetFolder?.trim() || effectivePaths.modsFolderPath;
  const backupUpdatedMods =
    typeof params.backupUpdatedMods === 'boolean'
      ? params.backupUpdatedMods
      : cfg.backupUpdatedMods;

  let steamCmdExe = cfg.steamCmdPath;
  if (!steamCmdExe || !fs.existsSync(steamCmdExe)) {
    const detected = await detectExistingSteamCmd(steamCmdExe);
    if (detected.foundPath) {
      steamCmdExe = detected.foundPath;
      await writeConfig({ ...cfg, steamCmdPath: steamCmdExe });
    } else {
      return {
        ok: false,
        workshopId: cleanId,
        error:
          'steamcmd.exe was not found. Open Settings and click Auto-Detect or browse to steamcmd.exe.',
      };
    }
  }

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

  // Clean previous staging folder for this item so we verify fresh output
  await fsp.rm(expectedContentDir, { recursive: true, force: true });

  const args = [
    '+force_install_dir',
    stagingDir,
    '+login',
    'anonymous',
    '+workshop_download_item',
    '294100',
    cleanId,
    'validate',
    '+quit',
  ];

  onProgress({
    queueItemId,
    workshopId: cleanId,
    progress: 10,
    statusText: 'Starting SteamCMD...',
    logLine: `Running SteamCMD silently for Workshop ID ${cleanId}...`,
    level: 'info',
  });

  const execResult = await new Promise<{
    code: number | null;
    errorMessage?: string;
    outputLines: string[];
  }>((resolve) => {
    const outputLines: string[] = [];
    let currentProgress = 15;

    const child = spawn(steamCmdExe, args, {
      cwd: path.dirname(steamCmdExe),
      windowsHide: true,
      shell: false,
    });

    const handleChunk = (chunk: Buffer) => {
      const text = chunk.toString('utf-8');
      for (const rawLine of text.split(/\r?\n|\r/)) {
        const line = rawLine.trim();
        if (!line) continue;
        outputLines.push(line);

        const lower = line.toLowerCase();
        if (lower.includes('logging in')) {
          currentProgress = Math.max(currentProgress, 30);
        } else if (lower.includes('downloading item')) {
          currentProgress = Math.max(currentProgress, 50);
        } else if (lower.includes('success. downloaded item')) {
          currentProgress = Math.max(currentProgress, 85);
        }

        const pctMatch = line.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
        if (pctMatch) {
          const parsedPct = Math.round(Number(pctMatch[1]));
          if (parsedPct > 0 && parsedPct <= 100) {
            currentProgress = Math.max(
              currentProgress,
              Math.min(85, Math.round(35 + parsedPct * 0.5))
            );
          }
        }

        onProgress({
          queueItemId,
          workshopId: cleanId,
          progress: currentProgress,
          statusText: 'Downloading via SteamCMD...',
          logLine: line,
          level: lower.includes('error') || lower.includes('failed') ? 'warn' : 'info',
        });
      }
    };

    child.stdout?.on('data', handleChunk);
    child.stderr?.on('data', handleChunk);

    child.on('error', (err) => {
      resolve({
        code: 1,
        errorMessage: err.message,
        outputLines,
      });
    });

    child.on('close', (code) => {
      resolve({ code, outputLines });
    });
  });

  if (execResult.errorMessage) {
    return {
      ok: false,
      workshopId: cleanId,
      error: `Failed to spawn SteamCMD: ${execResult.errorMessage}`,
    };
  }

  if (!fs.existsSync(expectedContentDir)) {
    const errorLine =
      [...execResult.outputLines]
        .reverse()
        .find((l) => /error|failed|timeout|no connection/i.test(l)) ||
      `SteamCMD exited with code ${execResult.code ?? 'unknown'} and did not produce ${expectedContentDir}`;
    return {
      ok: false,
      workshopId: cleanId,
      error: errorLine,
    };
  }

  onProgress({
    queueItemId,
    workshopId: cleanId,
    progress: 90,
    statusText: 'Copying mod to RimWorld Mods folder...',
    logLine: `Copying ${expectedContentDir} -> ${path.join(modsFolderPath, cleanId)}`,
    level: 'info',
  });

  try {
    const { destDir, backedUpPath } = await installStagingModToModsFolder({
      stagingModDir: expectedContentDir,
      modsFolderPath,
      modId: cleanId,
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
