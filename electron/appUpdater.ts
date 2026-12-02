import { app, BrowserWindow } from 'electron';
import { spawn } from 'node:child_process';
import { getInstallerArgs } from './installerArgs';
import { pickReleaseAsset, type InstallKind } from './releaseAssets';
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

  const asset = pickReleaseAsset(json.assets ?? [], installKind());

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

const UPDATE_HELPER_NAME = 'rimu-update-run.cmd';

/**
 * Batch lines that block until this process has ended.
 *
 * `timeout` refuses to run without a console, and the detached helpers have
 * none, so it returned at once and the loop spun without ever sleeping.
 * `ping` waits for real. `findstr` is the Windows tool; Git for Windows ships
 * a GNU `find` that could otherwise answer first.
 */
function waitForExitLines(): string[] {
  return [
    ':wait',
    `tasklist /FI "PID eq ${process.pid}" /NH 2>nul | findstr /C:"${process.pid}" >nul`,
    'if not errorlevel 1 (',
    '  ping -n 2 127.0.0.1 >nul',
    '  goto wait',
    ')',
  ];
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
  const quotedArgs = args.map((arg) => `"${arg}"`).join(' ');
  const script = [
    '@echo off',
    'setlocal',
    ...waitForExitLines(),
    `start "" "${installerPath}" ${quotedArgs}`,
    'del "%~f0" >nul 2>&1',
  ].join('\r\n');

  try {
    await fsp.writeFile(scriptPath, script, 'utf8');
  } catch (err) {
    return {
      ok: false,
      error: `Could not prepare the update installer: ${(err as Error).message}`,
    };
  }

  const helper = spawn(
    process.env.ComSpec || 'cmd.exe',
    ['/d', '/s', '/c', scriptPath],
    { detached: true, stdio: 'ignore', windowsHide: true }
  );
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
    'rimu-portable-update.cmd'
  );
  const script = [
    '@echo off',
    'setlocal',
    `set "TARGET=${target}"`,
    `set "SOURCE=${newExePath}"`,
    ...waitForExitLines(),
    'copy /Y "%SOURCE%" "%TARGET%" >nul 2>&1',
    'if errorlevel 1 (',
    '  start "" "%SOURCE%"',
    ') else (',
    '  start "" "%TARGET%"',
    ')',
    'del "%~f0"',
  ].join('\r\n');

  await fsp.writeFile(scriptPath, script, 'utf8');
  const child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', scriptPath], {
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
