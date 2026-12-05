/**
 * Archive formats RIMU can install a local mod from.
 *
 * Mods are shared as zips on Steam Workshop, but itch.io, GitHub releases and
 * mod pack sites hand out .7z, .rar and tarballs too. The format is detected
 * from the file header rather than the name, because plenty of downloads are
 * renamed (a .7z saved as .zip, an archive without an extension at all).
 */

export type ArchiveFormat =
  | 'zip'
  | '7z'
  | 'rar'
  | 'tar'
  | 'gzip'
  | 'bzip2'
  | 'xz'
  | 'zstd'
  | 'unknown';

/** Extensions offered in the "choose an archive" dialog. */
export const ARCHIVE_EXTENSIONS = [
  'zip',
  '7z',
  'rar',
  'tar',
  'gz',
  'tgz',
  'bz2',
  'tbz2',
  'tbz',
  'xz',
  'txz',
  'zst',
  'tzst',
];

/** Human-readable list used in installer messages and the install dialog. */
export const ARCHIVE_FORMATS_LABEL =
  '.zip, .7z, .rar, .tar, .tar.gz, .tar.bz2, .tar.xz';

const MAGIC: Array<{ prefix: number[]; format: ArchiveFormat }> = [
  { prefix: [0x50, 0x4b, 0x03, 0x04], format: 'zip' },
  { prefix: [0x50, 0x4b, 0x05, 0x06], format: 'zip' },
  { prefix: [0x50, 0x4b, 0x07, 0x08], format: 'zip' },
  { prefix: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c], format: '7z' },
  { prefix: [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07], format: 'rar' },
  { prefix: [0x1f, 0x8b], format: 'gzip' },
  { prefix: [0x42, 0x5a, 0x68], format: 'bzip2' },
  { prefix: [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00], format: 'xz' },
  { prefix: [0x28, 0xb5, 0x2f, 0xfd], format: 'zstd' },
];

function matchesPrefix(header: Buffer, prefix: number[]): boolean {
  if (header.length < prefix.length) return false;
  return prefix.every((byte, index) => header[index] === byte);
}

/** The format a file name suggests, used when the header is uninformative. */
export function archiveFormatFromName(fileName: string): ArchiveFormat {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) return 'gzip';
  if (lower.endsWith('.tar.bz2') || lower.endsWith('.tbz2') || lower.endsWith('.tbz')) {
    return 'bzip2';
  }
  if (lower.endsWith('.tar.xz') || lower.endsWith('.txz')) return 'xz';
  if (lower.endsWith('.tar.zst') || lower.endsWith('.tzst')) return 'zstd';
  if (lower.endsWith('.gz')) return 'gzip';
  if (lower.endsWith('.bz2')) return 'bzip2';
  if (lower.endsWith('.xz')) return 'xz';
  if (lower.endsWith('.zst')) return 'zstd';
  if (lower.endsWith('.zip')) return 'zip';
  if (lower.endsWith('.7z')) return '7z';
  if (lower.endsWith('.rar')) return 'rar';
  if (lower.endsWith('.tar')) return 'tar';
  return 'unknown';
}

/**
 * The archive format of a file, from its first bytes, falling back to the
 * extension for old-style tarballs that carry no `ustar` marker.
 */
export function detectArchiveFormat(
  header: Buffer,
  fileName = ''
): ArchiveFormat {
  for (const entry of MAGIC) {
    if (matchesPrefix(header, entry.prefix)) return entry.format;
  }
  if (
    header.length >= 262 &&
    header.subarray(257, 262).toString('latin1') === 'ustar'
  ) {
    return 'tar';
  }
  return archiveFormatFromName(fileName);
}

/** Removes the archive suffix so it can become the installed folder name. */
export function stripArchiveExtension(fileName: string): string {
  const lower = fileName.toLowerCase();
  for (const suffix of [
    '.tar.gz',
    '.tar.bz2',
    '.tar.xz',
    '.tar.zst',
    '.tgz',
    '.tbz2',
    '.tbz',
    '.txz',
    '.tzst',
    '.zip',
    '.7z',
    '.rar',
    '.tar',
    '.gz',
    '.bz2',
    '.xz',
    '.zst',
  ]) {
    if (lower.endsWith(suffix)) {
      return fileName.slice(0, fileName.length - suffix.length);
    }
  }
  return fileName;
}
