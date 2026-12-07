/**
 * Where a shared mod list is actually read from.
 *
 * dpaste shows a paste as a colourised page; its plain text is the same address
 * with `.txt`. GitHub and gist raw links already serve the document. Keeping
 * this separate from `modpackShare` means the URL rules can be tested with plain
 * Node, without Electron.
 */

export function rawUrlFor(input: string): string | null {
  let url: URL;
  try {
    url = new URL(String(input ?? '').trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);
  if (host === 'dpaste.com' && parts.length === 1 && !parts[0].endsWith('.txt')) {
    return `${url.origin}/${parts[0]}.txt`;
  }
  return url.toString();
}
