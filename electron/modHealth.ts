/**
 * Health of one mod folder on disk.
 *
 * RimWorld silently ignores a folder that has no About/About.xml, and sorters
 * (RimSort, RimPy) report such a folder as a mod with a missing packageId. A
 * half-written download looks exactly like that, so every scan flags it instead
 * of listing it as a normal mod.
 */

export interface ModHealthInput {
  hasAboutXml: boolean;
  declaresPackageId: boolean;
}

/** '' when the folder is a loadable mod, otherwise a short, user-facing reason. */
export function brokenModReason({
  hasAboutXml,
  declaresPackageId,
}: ModHealthInput): string {
  if (!hasAboutXml) {
    return 'No About/About.xml — RimWorld will not load this folder.';
  }
  if (!declaresPackageId) {
    return 'About.xml has no <packageId> — load order and updates cannot identify it.';
  }
  return '';
}
