/**
 * The same mod installed twice: a local copy next to a Workshop copy.
 *
 * RimWorld loads both folders if both sit in Mods and are listed, which can
 * break things in ways that look unrelated to the duplicate. This only finds
 * them from the installed list; removing one is always a user decision.
 */

export interface DuplicateCheckMod {
  id: string;
  folder: string;
  workshopId?: string;
  packageId: string;
  name: string;
  enabled: boolean;
  isCore?: boolean;
  isDlc?: boolean;
}

export interface DuplicateCopyGroup {
  packageId: string;
  name: string;
  modIds: string[];
  folders: string[];
  /** At least one copy is a plain folder, not a Workshop item. */
  hasLocal: boolean;
  /** At least one copy is a Workshop item (numeric folder or workshopId). */
  hasWorkshop: boolean;
}

function isWorkshopCopy(mod: DuplicateCheckMod): boolean {
  return (
    Boolean(mod.workshopId && /^\d{5,12}$/.test(mod.workshopId.trim())) ||
    /^\d{5,12}$/.test(mod.folder.trim())
  );
}

export function findDuplicateCopies(
  mods: readonly DuplicateCheckMod[]
): DuplicateCopyGroup[] {
  const groups = new Map<string, DuplicateCheckMod[]>();
  for (const mod of mods) {
    if (mod.isCore || mod.isDlc) continue;
    const key = mod.packageId.trim().toLowerCase();
    // A guessed or empty id is not proof that two folders are the same mod.
    if (!key || key.startsWith('local.') && !mod.packageId) continue;
    const list = groups.get(key) ?? [];
    list.push(mod);
    groups.set(key, list);
  }

  const duplicates: DuplicateCopyGroup[] = [];
  for (const [packageId, list] of groups) {
    if (list.length < 2) continue;
    duplicates.push({
      packageId,
      name: list[0].name || list[0].folder,
      modIds: list.map((mod) => mod.id),
      folders: list.map((mod) => mod.folder),
      hasLocal: list.some((mod) => !isWorkshopCopy(mod)),
      hasWorkshop: list.some(isWorkshopCopy),
    });
  }
  duplicates.sort((a, b) => a.name.localeCompare(b.name));
  return duplicates;
}

/** True when the duplicate group is one local copy plus one Workshop copy. */
export function isLocalWorkshopPair(group: DuplicateCopyGroup): boolean {
  return group.hasLocal && group.hasWorkshop;
}
