/**
 * Pure About.xml parsing helpers.
 *
 * Many mods declare `<modDependencies>` before their own root-level
 * `<packageId>`, and dependency entries contain their own `<packageId>`. A
 * naive first-match read therefore identifies e.g. "Achtung!" as
 * `brrainz.harmony`, which made every mod that depends on Harmony look
 * active in `ModsConfig.xml` (and made provisioning write dependency IDs).
 * Root tags are read from a copy of the XML with the nested metadata blocks
 * removed so only the mod's own values are used.
 */

export interface AboutDependency {
  packageId: string;
  displayName: string;
  steamWorkshopUrl?: string;
  workshopId?: string;
}

export interface ParsedAboutXml {
  name: string;
  author: string;
  packageId: string;
  /** False when About.xml is missing <packageId> and `packageId` is a guess. */
  declaresPackageId: boolean;
  version: string;
  supportedVersions: string[];
  description: string;
  dependencies: AboutDependency[];
  /**
   * Package ids this mod declares itself incompatible with, lowercased.
   * `<incompatibleWithVersion>` is folded in here as well: RimWorld treats both
   * as "do not run these together", and a load-order check only needs the ids.
   */
  incompatibleWith: string[];
}

const NESTED_META_TAGS = [
  'modDependencies',
  'modDependenciesByVersion',
  'loadAfter',
  'loadBefore',
  'forceLoadAfter',
  'forceLoadBefore',
  'incompatibleWith',
  'incompatibleWithVersion',
];

function stripComments(xml: string): string {
  return xml.replace(/<!--[\s\S]*?-->/g, '');
}

/**
 * Returns the XML with dependency/load-order blocks (and comments) removed,
 * leaving only top-level `<ModMetaData>` children for tag lookup.
 */
export function withoutNestedMetaBlocks(xml: string): string {
  let out = stripComments(xml);
  for (const tag of NESTED_META_TAGS) {
    out = out.replace(
      new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}>`, 'gi'),
      ''
    );
  }
  return out;
}

export function extractXmlTag(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
  return match ? match[1].trim() : '';
}

function extractSupportedVersions(xml: string): string[] {
  const blockMatch = xml.match(
    /<supportedVersions>([\s\S]*?)<\/supportedVersions>/i
  );
  // No <supportedVersions> block means the mod declares nothing (Core and
  // many older mods). Never invent a version: an empty list shows no badge.
  if (!blockMatch) return [];
  const items = Array.from(blockMatch[1].matchAll(/<li>(.*?)<\/li>/gi))
    .map((m) => m[1].trim())
    .filter(Boolean);
  return items;
}

/** `<incompatibleWith>` and `<incompatibleWithVersion>` li items, lowercased. */
function extractIncompatibleWith(xml: string): string[] {
  const ids = new Set<string>();
  for (const tag of ['incompatibleWith', 'incompatibleWithVersion']) {
    const block = xml.match(
      new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i')
    );
    if (!block) continue;
    for (const match of block[1].matchAll(/<li>([\s\S]*?)<\/li>/gi)) {
      const id = match[1].replace(/<[^>]*>/g, '').trim().toLowerCase();
      if (id) ids.add(id);
    }
  }
  return [...ids];
}

function parseDependencyBlocks(xmlBlock: string): AboutDependency[] {
  const deps: AboutDependency[] = [];
  const liMatches = xmlBlock.matchAll(/<li>([\s\S]*?)<\/li>/gi);
  for (const match of liMatches) {
    const inner = match[1];
    const packageId = extractXmlTag(inner, 'packageId');
    const displayName = extractXmlTag(inner, 'displayName') || packageId;
    const steamWorkshopUrl = extractXmlTag(inner, 'steamWorkshopUrl') || undefined;
    const downloadUrl = extractXmlTag(inner, 'downloadUrl') || undefined;
    const urlForId = steamWorkshopUrl || downloadUrl || '';
    const idMatch = urlForId.match(/[?&]id=(\d+)/);
    if (packageId || displayName) {
      deps.push({
        packageId: packageId || displayName,
        displayName: displayName || packageId,
        steamWorkshopUrl: steamWorkshopUrl || downloadUrl,
        workshopId: idMatch ? idMatch[1] : undefined,
      });
    }
  }
  return deps;
}

export function parseAboutXml(
  xml: string,
  fallbackName: string
): ParsedAboutXml {
  const rootXml = withoutNestedMetaBlocks(xml);
  const name = extractXmlTag(rootXml, 'name') || fallbackName;
  const author = extractXmlTag(rootXml, 'author') || 'Unknown Author';
  const declaredPackageId = extractXmlTag(rootXml, 'packageId');
  const packageId =
    declaredPackageId ||
    `local.${fallbackName.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  // Many mods never set modVersion. An empty string keeps the UI from
  // inventing a 1.0.0 that the mod never claimed.
  const version = extractXmlTag(rootXml, 'modVersion') || '';
  const supportedVersions = extractSupportedVersions(rootXml);
  const description = extractXmlTag(rootXml, 'description') || '';

  const depMap = new Map<string, AboutDependency>();

  const modDepsMatch = xml.match(/<modDependencies>([\s\S]*?)<\/modDependencies>/i);
  if (modDepsMatch) {
    for (const dep of parseDependencyBlocks(modDepsMatch[1])) {
      depMap.set(dep.packageId.toLowerCase(), dep);
    }
  }

  const byVerMatch = xml.match(
    /<modDependenciesByVersion>([\s\S]*?)<\/modDependenciesByVersion>/i
  );
  if (byVerMatch) {
    for (const dep of parseDependencyBlocks(byVerMatch[1])) {
      const key = dep.packageId.toLowerCase();
      if (!depMap.has(key)) {
        depMap.set(key, dep);
      }
    }
  }

  return {
    name,
    author,
    packageId,
    declaresPackageId: declaredPackageId.length > 0,
    version,
    supportedVersions,
    description,
    dependencies: Array.from(depMap.values()),
    incompatibleWith: extractIncompatibleWith(xml),
  };
}
