import { app, BrowserWindow } from 'electron';
import { spawn } from 'node:child_process';
import { getInstallerArgs } from './installerArgs';
import {
  pickLinuxReleaseAsset,
  pickReleaseAsset,
  type InstallKind,
} from './releaseAssets';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  findLatestYmlFile,
  isTrustedUpdateUrl,
  normalizeAssetName,
  parseLatestYml,
  resolveExpectedChecksum,
  verifyUpdatePayload,
  type LatestYmlInfo,
} from './updateVerification';

const RELEASE_OWNER = 'itzhaikyuu';
const RELEASE_REPO = 'Rimworld-Intuitive-Mod-Updater';
const GITHUB_LATEST_RELEASE_URL = `https://api.github.com/repos/${RELEASE_OWNER}/${RELEASE_REPO}/releases/latest`;
const LATEST_YML_URL = `https://github.com/${RELEASE_OWNER}/${RELEASE_REPO}/releases/latest/download/latest.yml`;
const MAX_UPDATE_BYTES = 512 * 1024 * 1024;

export interface AppUpdateProgress {
  phase: 'download' | 'verify' | 'launch';
  /** 0-100, and 0 while the size is still unknown. */
  percent: number;
  receivedBytes?: number;
  totalBytes?: number;
}

/**
 * Tells the window how far the update has got. Without this the Install button
 * sat on "Installing..." for the whole download with nothing moving.
 */
function sendUpdateProgress(progress: AppUpdateProgress): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('app:updateProgress', progress);
  }
}

export interface AppUpdateCheckResult {
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseName: string;
  downloadUrl: string | null;
  releaseUrl: string;
  /** Release body, shown in the in-app patch notes panel. */
  releaseNotes: string;
  releasePublishedAt: string;
}

interface GithubReleaseJson {
  tag_name?: string;
  name?: string;
  html_url?: string;
  body?: string;
  published_at?: string;
  assets?: Array<{ name?: string; browser_download_url?: string }>;
}

/** Portable builds are single executables; electron-builder exposes them via env. */
function isPortableBuild(): boolean {
  return Boolean(
    process.env.PORTABLE_EXECUTABLE_FILE || process.env.PORTABLE_EXECUTABLE_DIR
  );
}

function installKind(): InstallKind {
  return isPortableBuild() ? 'portable' : 'setup';
}

/** Running inside a Flatpak sandbox: the host package manager owns updates. */
function isFlatpakBuild(): boolean {
  if (process.env.FLATPAK_ID) return true;
  return process.platform === 'linux' && fs.existsSync('/.flatpak-info');
}

async function fetchLatestRelease(): Promise<GithubReleaseJson | null> {
  try {
    const res = await fetch(GITHUB_LATEST_RELEASE_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'RIMU-App-Updater',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return (await res.json()) as GithubReleaseJson;
  } catch {
    return null;
  }
}

function normalizeSemver(raw: string): [number, number, number] {
  const match = raw.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return [0, 0, 0];
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function isNewerVersion(latest: string, current: string): boolean {
  const [lMaj, lMin, lPat] = normalizeSemver(latest);
  const [cMaj, cMin, cPat] = normalizeSemver(current);
  if (lMaj !== cMaj) return lMaj > cMaj;
  if (lMin !== cMin) return lMin > cMin;
  return lPat > cPat;
}

export async function checkAppUpdate(): Promise<AppUpdateCheckResult> {
  const currentVersion = app.getVersion();
  const fallback: AppUpdateCheckResult = {
    updateAvailable: false,
    currentVersion,
    latestVersion: currentVersion,
    releaseName: '',
    downloadUrl: null,
    releaseUrl: `https://github.com/${RELEASE_OWNER}/${RELEASE_REPO}/releases`,
    releaseNotes: '',
    releasePublishedAt: '',
  };

  const json = await fetchLatestRelease();
  if (!json) return fallback;

  const latestVersion = (json.tag_name || json.name || '').trim();
  if (!latestVersion) return fallback;

  const asset =
    process.platform === 'linux'
      ? pickLinuxReleaseAsset(json.assets ?? [])
      : pickReleaseAsset(json.assets ?? [], installKind());

  return {
    updateAvailable: isNewerVersion(latestVersion, currentVersion),
    currentVersion,
    latestVersion,
    releaseName: json.name || latestVersion,
    downloadUrl: asset?.browser_download_url ?? null,
    releaseUrl: json.html_url || fallback.releaseUrl,
    releaseNotes: json.body || '',
    releasePublishedAt: json.published_at || '',
  };
}

async function fetchLatestYml(): Promise<LatestYmlInfo | null> {
  try {
    const res = await fetch(LATEST_YML_URL, {
      headers: { 'User-Agent': 'RIMU-App-Updater' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    return parseLatestYml(await res.text());
  } catch {
    return null;
  }
}

const UPDATE_HELPER_NAME = 'rimu-update-run.vbs';
const PORTABLE_HELPER_NAME = 'rimu-portable-update.vbs';
/**
 * How long the helper pauses before starting the installer.
 *
 * Deliberately a plain pause rather than a process check. The installer waits
 * for a running RIMU and closes it itself, so the helper only has to give this
 * process a moment to exit. The previous version polled WMI for the process
 * id, and on machines whose WMI repository cannot enumerate processes that
 * query fails outright — the helper died without ever starting the installer,
 * so those users silently never updated.
 */
const HELPER_START_DELAY_MS = 3000;

function vbsString(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/**
 * Start the installer only after RIMU has exited.
 *
 * Launching it first and quitting half a second later loses a race the app
 * always loses: while RIMU is still running, the assisted NSIS installer
 * backs out without installing anything and still exits 0, so the update
 * silently never happens. A detached helper waits for this process to end and
 * only then runs the installer.
 */
async function launchInstaller(
  installerPath: string
): Promise<{ ok: boolean; error?: string }> {
  const args = getInstallerArgs();

  if (process.platform !== 'win32') {
    const child = spawn(installerPath, args, { detached: true, stdio: 'ignore' });
    child.unref();
    setTimeout(() => app.quit(), 250);
    return { ok: true };
  }

  const scriptPath = path.join(app.getPath('temp'), UPDATE_HELPER_NAME);
  const argText = args.join(' ');
  const script = [
    'Option Explicit',
    'Dim installer, shell, fso',
    `installer = ${vbsString(installerPath)}`,
    `WScript.Sleep ${HELPER_START_DELAY_MS}`,
    'Set shell = CreateObject("WScript.Shell")',
    `shell.Run """" & installer & """ ${argText}", 1, False`,
    'On Error Resume Next',
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    'fso.DeleteFile WScript.ScriptFullName, True',
  ].join('\r\n');

  try {
    await fsp.writeFile(scriptPath, script, 'utf8');
  } catch (err) {
    return {
      ok: false,
      error: `Could not prepare the update installer: ${(err as Error).message}`,
    };
  }

  const helper = spawn('wscript.exe', ['//B', '//NoLogo', scriptPath], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  helper.once('error', (err) => {
    console.error('[appUpdater] update helper did not start:', err.message);
  });
  helper.unref();

  setTimeout(() => {
    app.quit();
  }, 500);
  return { ok: true };
}

/**
 * Portable builds cannot be overwritten while running, and they are not
 * installers. A tiny detached script waits for RIMU to exit, replaces the
 * portable executable in place, then starts it again.
 */
async function launchPortableReplace(newExePath: string): Promise<boolean> {
  const target = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  if (!target || !newExePath) return false;

  const scriptPath = path.join(
    path.dirname(newExePath),
    PORTABLE_HELPER_NAME
  );
  const script = [
    'Option Explicit',
    'Dim sourcePath, targetPath, copied, tries, shell, fso',
    `sourcePath = ${vbsString(newExePath)}`,
    `targetPath = ${vbsString(target)}`,
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    // The old executable stays locked until this process is gone, so retry the
    // copy instead of guessing how long that takes (up to a minute).
    'copied = False',
    'tries = 0',
    'Do',
    '  Err.Clear',
    '  On Error Resume Next',
    '  fso.CopyFile sourcePath, targetPath, True',
    '  If Err.Number = 0 Then copied = True',
    '  On Error GoTo 0',
    '  If copied Then Exit Do',
    '  WScript.Sleep 500',
    '  tries = tries + 1',
    'Loop While tries < 120',
    'Set shell = CreateObject("WScript.Shell")',
    'If copied Then',
    '  shell.Run """" & targetPath & """", 1, False',
    'Else',
    '  shell.Run """" & sourcePath & """", 1, False',
    'End If',
    'On Error Resume Next',
    'fso.DeleteFile WScript.ScriptFullName, True',
  ].join('\r\n');

  await fsp.writeFile(scriptPath, script, 'utf8');
  const child = spawn('wscript.exe', ['//B', '//NoLogo', scriptPath], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();

  setTimeout(() => {
    app.quit();
  }, 500);
  return true;
}

/**
 * Linux self-update for an AppImage: download the new image, then swap it in
 * once this process has exited. A Flatpak or an unpacked install cannot be
 * replaced this way and gets a clear message instead.
 */
async function downloadAndInstallLinuxAppImage(
  downloadUrl: string
): Promise<{ ok: boolean; error?: string }> {
  const release = await fetchLatestRelease();
  const asset = pickLinuxReleaseAsset(release?.assets ?? []);
  if (!asset?.browser_download_url || asset.browser_download_url !== downloadUrl) {
    return {
      ok: false,
      error:
        'The download URL does not match the latest release AppImage; refusing to run it.',
    };
  }
  const target = (process.env.APPIMAGE || '').trim();
  if (!target) {
    return {
      ok: false,
      error:
        'This copy of RIMU is not an AppImage, so it cannot update itself. Download the new AppImage from the release page.',
    };
  }

  const res = await fetch(downloadUrl, {
    headers: { 'User-Agent': 'RIMU-App-Updater' },
    signal: AbortSignal.timeout(180000),
  });
  if (!res.ok) return { ok: false, error: `Download failed (${res.status})` };

  const totalBytes = Number(res.headers.get('content-length') ?? '') || 0;
  const chunks: Buffer[] = [];
  let receivedBytes = 0;
  if (res.body) {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      receivedBytes += value.byteLength;
      if (receivedBytes > MAX_UPDATE_BYTES) {
        return { ok: false, error: 'Update download exceeded the size limit; aborted.' };
      }
      chunks.push(Buffer.from(value));
      sendUpdateProgress({
        phase: 'download',
        percent:
          totalBytes > 0
            ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100))
            : 0,
        receivedBytes,
        totalBytes: totalBytes || undefined,
      });
    }
  }

  const updateDir = path.join(app.getPath('temp'), 'rimu-update');
  await fsp.mkdir(updateDir, { recursive: true });
  const downloadedPath = path.join(updateDir, 'RIMU-Update.AppImage');
  await fsp.rm(downloadedPath, { force: true });
  await fsp.writeFile(downloadedPath, Buffer.concat(chunks));
  await fsp.chmod(downloadedPath, 0o755).catch(() => {});

  const scriptPath = path.join(updateDir, 'rimu-appimage-update.sh');
  const pid = process.pid;
  const script = [
    '#!/bin/sh',
    `pid=${pid}`,
    'while kill -0 "$pid" 2>/dev/null; do sleep 0.5; done',
    `cp "${downloadedPath.replace(/"/g, '\\"')}" "${target.replace(/"/g, '\\"')}" || exit 1`,
    `chmod +x "${target.replace(/"/g, '\\"')}"`,
    `rm -f "${downloadedPath.replace(/"/g, '\\"')}" "$0"`,
    `"${target.replace(/"/g, '\\"')}" >/dev/null 2>&1 &`,
  ].join('\n');
  await fsp.writeFile(scriptPath, script, 'utf-8');
  await fsp.chmod(scriptPath, 0o755).catch(() => {});

  sendUpdateProgress({ phase: 'launch', percent: 100 });
  const child = spawn('/bin/sh', [scriptPath], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  setTimeout(() => app.quit(), 500);
  return { ok: true };
}

export async function downloadAndInstallAppUpdate(
  downloadUrl: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!isTrustedUpdateUrl(downloadUrl)) {
      return {
        ok: false,
        error:
          'Refusing to install an update from an untrusted URL (only HTTPS GitHub release assets are allowed).',
      };
    }
    if (isFlatpakBuild()) {
      return {
        ok: false,
        error:
          'RIMU is installed as a Flatpak. Update it with `flatpak update` or from your software center.',
      };
    }

    if (process.platform === 'linux') {
      return downloadAndInstallLinuxAppImage(downloadUrl);
    }

    const latestYml = await fetchLatestYml();
    const portableBuild = isPortableBuild();
    let expected: { sha512?: string; size?: number } | null = null;

    if (latestYml) {
      // latest.yml only lists NSIS artifacts, so a portable build must match
      // its exact entry instead of falling back to the setup checksum.
      const file = portableBuild
        ? (latestYml.files.find(
            (entry) =>
              normalizeAssetName(entry.url) === normalizeAssetName(downloadUrl)
          ) ?? null)
        : findLatestYmlFile(latestYml, downloadUrl);
      if (!portableBuild || file) {
        const resolved = resolveExpectedChecksum(latestYml, file);
        if (!resolved.sha512) {
          return {
            ok: false,
            error:
              'The release does not publish a SHA-512 checksum for this update; refusing to run it.',
          };
        }
        expected = resolved;
      }
    }

    if (!latestYml || expected === null) {
      // Older releases were published without latest.yml, and portable builds
      // are not listed in it. Only accept the exact URL of the matching asset
      // in the latest GitHub release, so the renderer cannot point us at an
      // arbitrary executable.
      const release = await fetchLatestRelease();
      const asset = pickReleaseAsset(release?.assets ?? [], installKind());
      if (
        !asset?.browser_download_url ||
        asset.browser_download_url !== downloadUrl
      ) {
        return {
          ok: false,
          error:
            'No SHA-512 checksum is published for this update and the URL does not match the latest release installer; refusing to run it.',
        };
      }
      console.warn(
        '[appUpdater] No latest.yml entry for this download; falling back to exact latest-release URL matching without checksum verification.'
      );
    }

    const res = await fetch(downloadUrl, {
      headers: { 'User-Agent': 'RIMU-App-Updater' },
      signal: AbortSignal.timeout(120000),
    });
    if (!res.ok) {
      return { ok: false, error: `Download failed (${res.status})` };
    }

    const declaredSize = Number(res.headers.get('content-length') ?? '');
    if (Number.isFinite(declaredSize) && declaredSize > MAX_UPDATE_BYTES) {
      return {
        ok: false,
        error: `Update is unexpectedly large (${declaredSize} bytes); aborted.`,
      };
    }

    const totalBytes = Number(res.headers.get('content-length') ?? '') || 0;
    const chunks: Buffer[] = [];
    let receivedBytes = 0;
    if (res.body) {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        receivedBytes += value.byteLength;
        if (receivedBytes > MAX_UPDATE_BYTES) {
          return {
            ok: false,
            error: 'Update download exceeded the size limit; aborted.',
          };
        }
        chunks.push(Buffer.from(value));
        sendUpdateProgress({
          phase: 'download',
          percent:
            totalBytes > 0
              ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100))
              : 0,
          receivedBytes,
          totalBytes: totalBytes || undefined,
        });
      }
    }

    const buffer = Buffer.concat(chunks);
    if (buffer.byteLength > MAX_UPDATE_BYTES) {
      return { ok: false, error: 'Update download exceeded the size limit; aborted.' };
    }

    sendUpdateProgress({ phase: 'verify', percent: 100 });

    const verification = expected
      ? verifyUpdatePayload(buffer, expected)
      : ({ ok: true } as const);
    if (!verification.ok) {
      return { ok: false, error: verification.reason };
    }

    // Installers belong in the temp folder, not next to user data: writing a
    // large unsigned executable into Roaming and running it from there is the
    // pattern antivirus engines block without telling the app.
    const updateDir = path.join(app.getPath('temp'), 'rimu-update');
    await fsp.mkdir(updateDir, { recursive: true });
    const portable = isPortableBuild();
    const downloadedPath = path.join(
      updateDir,
      portable ? 'RIMU-Portable-Update.exe' : 'RIMU-Setup-Update.exe'
    );
    await fsp.rm(downloadedPath, { force: true });
    await fsp.writeFile(downloadedPath, buffer);

    if (portable) {
      sendUpdateProgress({ phase: 'launch', percent: 100 });
      const started = await launchPortableReplace(downloadedPath);
      if (!started) {
        return {
          ok: false,
          error:
            'Could not start the portable update helper. Run the downloaded file manually.',
        };
      }
      return { ok: true };
    }

    sendUpdateProgress({ phase: 'launch', percent: 100 });
    return launchInstaller(downloadedPath);
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
