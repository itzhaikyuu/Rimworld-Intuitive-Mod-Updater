import { app } from 'electron';
import { spawn } from 'node:child_process';
import fsp from 'node:fs/promises';
import path from 'node:path';

const GITHUB_LATEST_RELEASE_URL =
  'https://api.github.com/repos/itzhaikyuu/Rimworld-Intuative-Mod-Updater/releases/latest';

export interface AppUpdateCheckResult {
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseName: string;
  downloadUrl: string | null;
  releaseUrl: string;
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
    releaseUrl:
      'https://github.com/itzhaikyuu/Rimworld-Intuative-Mod-Updater/releases',
  };

  try {
    const res = await fetch(GITHUB_LATEST_RELEASE_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'RIMU-App-Updater',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return fallback;

    const json = (await res.json()) as {
      tag_name?: string;
      name?: string;
      html_url?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };

    const latestVersion = (json.tag_name || json.name || '').trim();
    if (!latestVersion) return fallback;

    const assets = json.assets ?? [];
    const setupAsset =
      assets.find(
        (a) =>
          a.name?.toLowerCase().includes('setup') &&
          a.name?.toLowerCase().endsWith('.exe')
      ) ??
      assets.find((a) => a.name?.toLowerCase().endsWith('.exe'));

    return {
      updateAvailable: isNewerVersion(latestVersion, currentVersion),
      currentVersion,
      latestVersion,
      releaseName: json.name || latestVersion,
      downloadUrl: setupAsset?.browser_download_url ?? null,
      releaseUrl: json.html_url || fallback.releaseUrl,
    };
  } catch {
    return fallback;
  }
}

export async function downloadAndInstallAppUpdate(
  downloadUrl: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(downloadUrl, {
      headers: { 'User-Agent': 'RIMU-App-Updater' },
      signal: AbortSignal.timeout(120000),
    });
    if (!res.ok) {
      return { ok: false, error: `Download failed (${res.status})` };
    }

    const arrayBuffer = await res.arrayBuffer();
    const installerPath = path.join(
      app.getPath('temp'),
      'RIMU-Setup-Update.exe'
    );
    await fsp.writeFile(installerPath, Buffer.from(arrayBuffer));

    const currentExe = process.execPath;
    if (process.platform === 'win32') {
      const child = spawn(
        'cmd.exe',
        [
          '/c',
          `timeout /t 1 /nobreak >nul && "${installerPath}" /S && start "" "${currentExe}"`,
        ],
        {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        }
      );
      child.unref();
    } else {
      const child = spawn(installerPath, ['/S'], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
    }

    setTimeout(() => {
      app.quit();
    }, 300);

    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
