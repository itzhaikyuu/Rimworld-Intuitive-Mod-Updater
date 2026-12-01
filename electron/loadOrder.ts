/**
 * Port of RimSort's load-order algorithm.
 *
 * RimSort (https://github.com/RimSort/RimSort) is licensed under GPL-3.0. This
 * file reimplements app/controllers/sort_controller.py, app/sort/topo_sort.py
 * and app/sort/dependencies.py in TypeScript; RIMU as a whole is distributed
 * under AGPL-3.0, which is compatible with including GPL-3.0 code.
 */
import { parseAboutXml, extractXmlTag, withoutNestedMetaBlocks } from './aboutParse';

/**
 * RimSort's load-order algorithm, ported:
 *  1. Rules come from About.xml (loadAfter/loadBefore/forceLoad*), the
 *     community rules DB and userRules.json, merged per package id.
 *  2. Nodes are partitioned into four tiers: known zero-tier mods (Core,
 *     Harmony, Prepatcher, DLCs) expanded by their dependencies, known
 *     framework mods plus loadTop expanded by their dependencies, everything
 *     else, and loadBottom plus its recursive dependents.
 *  3. Each tier is sorted independently with a topological sort that yields
 *     one level at a time, and each level is sorted alphabetically by mod name.
 *  4. The tier results are concatenated in order.
 */

export const KNOWN_TIER_ZERO_MODS = new Set([
  'zetrith.prepatcher',
  'brrainz.harmony',
  'brrainz.visualexceptions',
  'ludeon.rimworld',
  'ludeon.rimworld.royalty',
  'ludeon.rimworld.ideology',
  'ludeon.rimworld.biotech',
  'ludeon.rimworld.anomaly',
  'ludeon.rimworld.odyssey',
]);

export const KNOWN_TIER_ONE_MODS = new Set([
  'adaptive.storage.framework',
  'aoba.framework',
  'aoba.exosuit.framework',
  'ebsg.framework',
  'imranfish.xmlextensions',
  'thesepeople.ritualattachableoutcomes',
  'ohno.asf.ab.local',
  'oskarpotocki.vanillafactionsexpanded.core',
  'owlchemist.cherrypicker',
  'redmattis.betterprerequisites',
  'smashphil.vehicleframework',
  'unlimitedhugs.hugslib',
  'vanillaexpanded.backgrounds',
]);

/** Core and DLC load order used when their About.xml is not available locally. */
const CORE_CHAIN: { packageId: string; name: string }[] = [
  { packageId: 'ludeon.rimworld', name: 'RimWorld' },
  { packageId: 'ludeon.rimworld.royalty', name: 'RimWorld - Royalty' },
  { packageId: 'ludeon.rimworld.ideology', name: 'RimWorld - Ideology' },
  { packageId: 'ludeon.rimworld.biotech', name: 'RimWorld - Biotech' },
  { packageId: 'ludeon.rimworld.anomaly', name: 'RimWorld - Anomaly' },
  { packageId: 'ludeon.rimworld.odyssey', name: 'RimWorld - Odyssey' },
];

export interface AboutOrderRules {
  packageId: string;
  name: string;
  loadAfter: string[];
  loadBefore: string[];
  dependencies: string[];
}

export interface ExternalSortRules {
  loadAfter: string[];
  loadBefore: string[];
  loadFirst: boolean;
  loadLast: boolean;
}

export interface SortOptions {
  /** RimWorld version like "1.6.1234", used for *ByVersion tags. */
  gameVersion?: string;
  /** RimSort's `prefer_versioned_about_tags`. */
  preferVersioned?: boolean;
  /** RimSort's `use_moddependencies_as_loadTheseBefore`. */
  useModDependenciesAsLoadAfter?: boolean;
  /** Community + user rules keyed by lowercase package id. */
  externalRules?: Map<string, ExternalSortRules>;
}

export interface SortResult {
  order: string[];
  /** Active ids with no local About.xml; kept at the end in their old order. */
  unplaced: string[];
  warnings: string[];
}

function stripComments(xml: string): string {
  return xml.replace(/<!--[\s\S]*?-->/g, '');
}

function liValues(inner: string): string[] {
  if (!inner) return [];
  return Array.from(inner.matchAll(/<li>([\s\S]*?)<\/li>/gi))
    .map((match) => match[1].trim().toLowerCase())
    .filter(Boolean);
}

function versionedMatch(
  xml: string,
  tag: string,
  gameVersion: string
): string[] | null {
  const block = extractXmlTag(xml, `${tag}ByVersion`);
  if (!block) return null;
  const parts = gameVersion.split('.');
  if (parts.length < 2) return null;
  const wanted = [`v${parts[0]}.${parts[1]}`, `${parts[0]}.${parts[1]}`];
  const entries = block.matchAll(/<([A-Za-z0-9_.]+)>([\s\S]*?)<\/\1>/g);
  for (const entry of entries) {
    const key = entry[1].trim().toLowerCase();
    if (wanted.some((candidate) => key === candidate)) {
      return liValues(entry[2]);
    }
  }
  return null;
}

function loadRuleValues(
  xml: string,
  key: 'loadAfter' | 'loadBefore',
  forceKey: 'forceLoadAfter' | 'forceLoadBefore',
  options: SortOptions
): string[] {
  const version = options.gameVersion ?? '';
  let values = liValues(extractXmlTag(xml, key));
  if (options.preferVersioned !== false && version) {
    const versioned = versionedMatch(xml, key, version);
    if (versioned) values = versioned;
  }
  // forceLoad* applies regardless of the versioned preference.
  values = values.concat(liValues(extractXmlTag(xml, forceKey)));
  return Array.from(new Set(values));
}

/** Reads the load-order rules RimSort uses from one About.xml document. */
export function parseAboutOrderRules(
  xml: string,
  fallbackName: string,
  options: SortOptions = {}
): AboutOrderRules {
  const cleaned = stripComments(xml);
  const parsed = parseAboutXml(cleaned, fallbackName);
  const rootXml = withoutNestedMetaBlocks(cleaned);
  const packageId = parsed.packageId.trim().toLowerCase();

  return {
    packageId,
    name: parsed.name,
    loadAfter: loadRuleValues(cleaned, 'loadAfter', 'forceLoadAfter', options),
    loadBefore: loadRuleValues(
      cleaned,
      'loadBefore',
      'forceLoadBefore',
      options
    ),
    dependencies: parsed.dependencies.map((dep) =>
      dep.packageId.trim().toLowerCase()
    ),
  };
}

function reverseRecursive(
  start: string,
  reverse: Map<string, Set<string>>,
  active: Set<string>
): string[] {
  const found = new Set<string>();
  const stack = [start];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const dependent of reverse.get(current) ?? []) {
      if (!active.has(dependent) || found.has(dependent)) continue;
      found.add(dependent);
      stack.push(dependent);
    }
  }
  return [...found];
}

function dependencyRecursive(
  start: string,
  deps: Map<string, Set<string>>,
  active: Set<string>
): string[] {
  const found = new Set<string>();
  const stack = [start];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const dependency of deps.get(current) ?? []) {
      if (!active.has(dependency) || found.has(dependency)) continue;
      found.add(dependency);
      stack.push(dependency);
    }
  }
  return [...found];
}

function topoLevels(
  ids: Set<string>,
  deps: Map<string, Set<string>>
): string[][] {
  const remaining = new Map<string, Set<string>>();
  for (const id of ids) {
    remaining.set(
      id,
      new Set([...(deps.get(id) ?? [])].filter((dep) => ids.has(dep)))
    );
  }

  const levels: string[][] = [];
  while (remaining.size > 0) {
    const level = [...remaining.entries()]
      .filter(([, pending]) => pending.size === 0)
      .map(([id]) => id);
    if (level.length === 0) {
      throw new Error(
        `Circular load-order rules between: ${[...remaining.keys()].join(', ')}`
      );
    }
    levels.push(level);
    for (const id of level) remaining.delete(id);
    for (const pending of remaining.values()) {
      for (const id of level) pending.delete(id);
    }
  }
  return levels;
}

/**
 * Sorts the active package ids the way RimSort's default topological sort
 * does. Ids without local metadata are not sorted; they are returned in
 * `unplaced` so the caller can keep them at the end instead of dropping them.
 */
export function computeLoadOrder(
  activeIds: string[],
  mods: AboutOrderRules[],
  options: SortOptions = {}
): SortResult {
  const active = new Set<string>();
  for (const id of activeIds) {
    const normalized = id.trim().toLowerCase();
    if (normalized) active.add(normalized);
  }

  const local = new Map<string, AboutOrderRules>();
  for (const mod of mods) {
    if (mod.packageId && active.has(mod.packageId)) {
      local.set(mod.packageId, mod);
    }
  }

  const names = new Map<string, string>();
  for (const mod of local.values()) names.set(mod.packageId, mod.name);
  const syntheticCore = new Set<string>();
  for (const core of CORE_CHAIN) {
    if (!active.has(core.packageId) || local.has(core.packageId)) continue;
    syntheticCore.add(core.packageId);
    names.set(core.packageId, core.name);
  }

  const externalRules = options.externalRules;
  const deps = new Map<string, Set<string>>();
  const reverse = new Map<string, Set<string>>();
  const addEdge = (dependent: string, dependency: string) => {
    if (dependent === dependency) return;
    if (!active.has(dependent) || !active.has(dependency)) return;
    const set = deps.get(dependent) ?? new Set<string>();
    set.add(dependency);
    deps.set(dependent, set);
    const rev = reverse.get(dependency) ?? new Set<string>();
    rev.add(dependent);
    reverse.set(dependency, rev);
  };

  for (const id of active) {
    const rules = local.get(id);
    const external = externalRules?.get(id);
    for (const dependency of rules?.loadAfter ?? []) addEdge(id, dependency);
    for (const dependency of external?.loadAfter ?? [])
      addEdge(id, dependency);
    for (const target of rules?.loadBefore ?? []) addEdge(target, id);
    for (const target of external?.loadBefore ?? []) addEdge(target, id);
    if (options.useModDependenciesAsLoadAfter && rules) {
      for (const dependency of rules.dependencies) addEdge(id, dependency);
    }
  }

  // Core/DLC order when their own About.xml was not parsed from the game
  // folder. Each DLC loads after the previous entry in the chain.
  for (let index = 1; index < CORE_CHAIN.length; index += 1) {
    const current = CORE_CHAIN[index].packageId;
    const previous = CORE_CHAIN[index - 1].packageId;
    if (active.has(current) && active.has(previous)) {
      deps.set(current, new Set([...(deps.get(current) ?? []), previous]));
      const rev = reverse.get(previous) ?? new Set<string>();
      rev.add(current);
      reverse.set(previous, rev);
    }
  }

  // Only mods RIMU can actually see rules for are sorted; active ids without
  // a local About.xml are reported and kept in their old order at the end.
  const sortable = new Set(
    [...active].filter((id) => local.has(id) || syntheticCore.has(id))
  );

  const tierZero = new Set<string>();
  const tierOne = new Set<string>();
  const tierThree = new Set<string>();
  for (const id of sortable) {
    if (KNOWN_TIER_ZERO_MODS.has(id)) tierZero.add(id);
    if (KNOWN_TIER_ONE_MODS.has(id)) tierOne.add(id);
    const external = externalRules?.get(id);
    if (external?.loadFirst && !KNOWN_TIER_ZERO_MODS.has(id)) tierOne.add(id);
    if (external?.loadLast) tierThree.add(id);
  }
  for (const id of [...tierZero]) {
    for (const dependency of dependencyRecursive(id, deps, sortable)) {
      tierZero.add(dependency);
    }
  }
  for (const id of [...tierOne]) {
    for (const dependency of dependencyRecursive(id, deps, sortable)) {
      tierOne.add(dependency);
    }
  }
  for (const id of [...tierThree]) {
    for (const dependent of reverseRecursive(id, reverse, sortable)) {
      tierThree.add(dependent);
    }
  }

  const tiered = new Set<string>([...tierZero, ...tierOne, ...tierThree]);
  const tierTwo = new Set([...sortable].filter((id) => !tiered.has(id)));

  const warnings: string[] = [];
  const order: string[] = [];
  const seen = new Set<string>();
  const tiers = [tierZero, tierOne, tierTwo, tierThree];

  for (const tier of tiers) {
    const ids = new Set([...tier].filter((id) => sortable.has(id)));
    if (ids.size === 0) continue;
    for (const level of topoLevels(ids, deps)) {
      level.sort((a, b) => {
        const nameA = (names.get(a) ?? a).toLowerCase();
        const nameB = (names.get(b) ?? b).toLowerCase();
        if (nameA !== nameB) return nameA < nameB ? -1 : 1;
        return a < b ? -1 : a > b ? 1 : 0;
      });
      for (const id of level) {
        if (seen.has(id)) continue;
        seen.add(id);
        order.push(id);
      }
    }
  }

  const unplaced: string[] = [];
  for (const id of activeIds.map((value) => value.trim().toLowerCase())) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unplaced.push(id);
  }
  if (unplaced.length > 0) {
    warnings.push(
      `${unplaced.length} active mod(s) have no local About.xml and were kept at the end.`
    );
  }

  return { order: [...order, ...unplaced], unplaced, warnings };
}

/**
 * Replaces the whole `<activeMods>` list, preserving the document's line
 * endings, indentation, version and knownExpansions.
 */
export function replaceActiveModsInXml(
  xml: string,
  orderedIds: string[]
): string {
  const blockMatch = xml.match(/<activeMods>([\s\S]*?)<\/activeMods>/i);
  if (!blockMatch) {
    throw new Error('ModsConfig.xml has no <activeMods> list.');
  }
  const block = blockMatch[1];
  const newline = block.includes('\r\n') ? '\r\n' : '\n';
  const indent = block.match(/\r?\n([ \t]+)<li>/)?.[1] ?? '    ';
  const closingIndent = block.match(/(\r?\n)([ \t]*)$/)?.[2] ?? '  ';

  const ids = Array.from(
    new Set(orderedIds.map((id) => id.trim().toLowerCase()).filter(Boolean))
  );
  const body = ids
    .map((id) => `${newline}${indent}<li>${id}</li>`)
    .join('');
  const nextBlock = `${body}${newline}${closingIndent}`;

  return xml.replace(block, () => nextBlock);
}
