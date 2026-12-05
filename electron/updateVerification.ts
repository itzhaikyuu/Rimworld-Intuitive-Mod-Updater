import { createHash } from 'node:crypto';

/**
 * Pure helpers for validating app updates.
 *
 * Kept free of Electron imports so they can be unit tested directly.
 * Mirrors the `latest.yml` format produced by electron-builder for the
 * GitHub publish provider.
 */

export interface LatestYmlFile {
  url: string;
  sha512?: string;
  size?: number;
}

export interface LatestYmlInfo {
  version?: string;
  files: LatestYmlFile[];
  path?: string;
  sha512?: string;
  size?: number;
}

export interface ExpectedUpdateChecksum {
  sha512?: string;
  size?: number;
}

/**
 * Hosts that may serve the update, split by how much of the URL can be pinned.
 *
 * A host-only check was too loose: `github.com` hosts every repository on
 * GitHub, so a URL naming somebody else's release satisfied it. Downloads from
 * this repository go through `github.com/<owner>/<repo>/releases/...`, and that
 * prefix is now required. GitHub's asset CDN hosts cannot be pinned that way
 * (their object paths are opaque and generated per upload), so they stay
 * allowed by host alone; only GitHub itself redirects there.
 */
const RELEASE_REPO_PATH = '/itzhaikyuu/rimworld-intuitive-mod-updater/';
const GITHUB_UPDATE_HOSTS: ReadonlySet<string> = new Set([
  'github.com',
  'www.github.com',
]);
const RELEASE_CDN_HOSTS: ReadonlySet<string> = new Set([
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function isTrustedUpdateUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;

  const host = parsed.hostname.toLowerCase();
  if (RELEASE_CDN_HOSTS.has(host)) return true;
  if (!GITHUB_UPDATE_HOSTS.has(host)) return false;

  const pathname = safeDecode(parsed.pathname).toLowerCase();
  return (
    pathname.startsWith(RELEASE_REPO_PATH) && pathname.includes('/releases/')
  );
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' || first === "'") && first === last) {
      return trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}

/**
 * Minimal parser for electron-builder's `latest.yml`. Avoids adding a YAML
 * dependency for the handful of flat fields we need.
 */
export function parseLatestYml(text: string): LatestYmlInfo {
  const info: LatestYmlInfo = { files: [] };
  let inFiles = false;
  let currentFile: LatestYmlFile | null = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+#.*$/, '').trimEnd();
    if (!line.trim() || line.trimStart().startsWith('#')) {
      continue;
    }

    if (/^files:\s*$/.test(line)) {
      inFiles = true;
      continue;
    }

    // Any unindented key ends the `files:` block.
    if (/^\S/.test(line)) {
      inFiles = false;
    }

    const match = line.match(/^\s*(?:-\s+)?([A-Za-z0-9_]+):\s*(.*)$/);
    if (!match) {
      continue;
    }
    const key = match[1];
    const value = unquote(match[2]);

    if (inFiles) {
      if (/^\s*-\s+url:/.test(line)) {
        currentFile = { url: value };
        info.files.push(currentFile);
      } else if (currentFile && key === 'sha512') {
        currentFile.sha512 = value;
      } else if (currentFile && key === 'size') {
        const size = Number(value);
        if (Number.isFinite(size)) currentFile.size = size;
      }
      continue;
    }

    if (key === 'version') {
      info.version = value;
    } else if (key === 'path') {
      info.path = value;
    } else if (key === 'sha512') {
      info.sha512 = value;
    } else if (key === 'size') {
      const size = Number(value);
      if (Number.isFinite(size)) info.size = size;
    }
  }

  return info;
}

export function normalizeAssetName(nameOrUrl: string): string {
  const withoutQuery = nameOrUrl.split(/[?#]/, 1)[0];
  const base = withoutQuery.split(/[\\/]/).pop() || withoutQuery;
  let decoded = base;
  try {
    decoded = decodeURIComponent(base);
  } catch {
    // Keep the raw name if it is not valid percent-encoding.
  }
  // GitHub renames spaces to dots while electron-builder writes dashes in
  // latest.yml, so treat whitespace, dots, underscores, and dashes as equal.
  return decoded.trim().toLowerCase().replace(/[\s._-]+/g, '-');
}

/**
 * Finds the `latest.yml` entry describing the asset we are about to run.
 * Falls back to the single published file, then to the top-level fields used
 * by older electron-builder versions.
 */
export function findLatestYmlFile(
  latest: LatestYmlInfo,
  assetNameOrUrl: string
): LatestYmlFile | null {
  const target = normalizeAssetName(assetNameOrUrl);
  const byName = latest.files.find(
    (file) => normalizeAssetName(file.url) === target
  );
  if (byName) return byName;
  if (latest.files.length === 1) return latest.files[0];
  return null;
}

export function resolveExpectedChecksum(
  latest: LatestYmlInfo,
  file: LatestYmlFile | null
): ExpectedUpdateChecksum {
  return {
    sha512: file?.sha512 ?? latest.sha512,
    size: file?.size ?? latest.size,
  };
}

export function sha512Base64(buffer: Buffer): string {
  return createHash('sha512').update(buffer).digest('base64');
}

export function verifyUpdatePayload(
  buffer: Buffer,
  expected: ExpectedUpdateChecksum
): { ok: true } | { ok: false; reason: string } {
  if (!expected.sha512) {
    return { ok: false, reason: 'No SHA-512 checksum available for this update.' };
  }
  if (
    typeof expected.size === 'number' &&
    expected.size > 0 &&
    buffer.byteLength !== expected.size
  ) {
    return {
      ok: false,
      reason: `Update size mismatch (expected ${expected.size} bytes, got ${buffer.byteLength}).`,
    };
  }
  const actual = sha512Base64(buffer);
  if (actual !== expected.sha512.trim()) {
    return { ok: false, reason: 'Update checksum mismatch; the download was rejected.' };
  }
  return { ok: true };
}
