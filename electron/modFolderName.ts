/**
 * Folder names the user has to live with in <RimWorld>/Mods.
 *
 * RimWorld does not care what a mod folder is called (it reads packageId from
 * About/About.xml), so a numeric Workshop id is a legal but useless name. These
 * helpers turn a mod's real name into a folder name Windows accepts.
 */

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const MAX_LENGTH = 80;

export function sanitizeModFolderName(raw?: string): string {
  if (!raw) return '';
  let name = raw
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/[<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    // Windows strips trailing dots and spaces, so a name ending in them would
    // silently differ from the one we asked for.
    .replace(/^[. ]+|[. ]+$/g, '');

  if (!name) return '';
  if (RESERVED.test(name)) name = `${name} mod`;
  if (name.length > MAX_LENGTH) {
    name = name.slice(0, MAX_LENGTH).replace(/[. ]+$/g, '');
  }
  return name;
}

/** True for the Workshop-id folder names RIMU used to create. */
export function isNumericFolderName(name: string): boolean {
  return /^\d{5,12}$/.test(name.trim());
}

/**
 * Picks a folder name that does not collide with one already in the Mods
 * folder, using " (2)", " (3)" instead of overwriting another mod.
 */
export function pickModFolderName(desired: string, taken: string[]): string {
  const base = sanitizeModFolderName(desired);
  if (!base) return '';
  const used = new Set(taken.map((name) => name.trim().toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let index = 2; index < 100; index += 1) {
    const candidate = `${base} (${index})`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return `${base} (${taken.length + 1})`;
}
