import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { parseAboutXml } from './aboutParse';
import { listActiveModIds, listKnownExpansions } from './modsConfigXml';

/**
 * Load-order problems that RimWorld only reports in-game, if at all.
 *
 * Sorting decides where a mod goes; this decides whether the list can actually
 * load: a dependency that is missing or switched off, two mods that declare
 * each other incompatible, a broken folder that is still enabled, or a mod that
 * does not claim the installed game line.
 *
 * It is deliberately conservative. Everything here comes from what the mods
 * declare, so a finding is a reason to look, not proof of a crash: a mod with
 * no `supportedVersions` block says nothing and is never flagged for it.
 */

export type LoadOrderViolationKind =
  | 'missing-dependency'
  | 'inactive-dependency'
  | 'incompatible'
  | 'missing-package-id'
  | 'unsupported-version';

export interface LoadOrderViolation {
  kind: LoadOrderViolationKind;
  severity: 'error' | 'warning';
  packageId: string;
  name: string;
  detail: string;
  /** For dependency findings: the dependency's package id. */
  relatedPackageId?: string;
}

export interface LoadOrderCheckMod {
  packageId: string;
  name: string;
  folder: string;
  enabled: boolean;
  dependencies?: string[];
  supportedVersions?: string[];
  /** Declared `incompatibleWith` package ids. */
  incompatibleWith?: string[];
  /** Set when the folder cannot load as a mod at all. */
  brokenReason?: string;
}

export interface LoadOrderCheckInput {
  mods: LoadOrderCheckMod[];
  /** Active package ids, any casing. */
  active: string[];
  /** Installed game version, e.g. `1.6.4109 rev435`. */
  gameLine?: string;
}

function normalizeId(value: string): string {
  return value.trim().toLowerCase();
}

/** `1.6.4109 rev435` → `1.6`; what mods declare in `supportedVersions`. */
export function gameLineFromVersion(version: string): string {
  const match = version.trim().match(/^(\d+)\.(\d+)/);
  return match ? `${match[1]}.${match[2]}` : '';
}

function supportsGameLine(
  supportedVersions: string[],
  gameLine: string
): boolean {
  const line = gameLineFromVersion(gameLine);
  if (!line) return true;
  return supportedVersions.some(
    (version) => gameLineFromVersion(version) === line
  );
}

const KIND_ORDER: LoadOrderViolationKind[] = [
  'missing-dependency',
  'inactive-dependency',
  'incompatible',
  'missing-package-id',
  'unsupported-version',
];

export function checkLoadOrder(input: LoadOrderCheckInput): LoadOrderViolation[] {
  const mods = input.mods ?? [];
  const byId = new Map<string, LoadOrderCheckMod>();
  for (const mod of mods) {
    const id = normalizeId(mod.packageId);
    if (id && !byId.has(id)) byId.set(id, mod);
  }

  const activeIds = new Set((input.active ?? []).map(normalizeId).filter(Boolean));
  const violations: LoadOrderViolation[] = [];
  const seenPairs = new Set<string>();

  for (const mod of mods) {
    const id = normalizeId(mod.packageId);
    if (!id || !activeIds.has(id)) continue;

    if (mod.brokenReason) {
      violations.push({
        kind: 'missing-package-id',
        severity: 'warning',
        packageId: id,
        name: mod.name || mod.folder,
        detail: `${mod.folder}: ${mod.brokenReason}`,
      });
    }

    for (const dependency of mod.dependencies ?? []) {
      const depId = normalizeId(dependency);
      if (!depId || depId === id) continue;
      const installed = byId.get(depId);
      if (!installed) {
        violations.push({
          kind: 'missing-dependency',
          severity: 'error',
          packageId: id,
          name: mod.name || mod.folder,
          detail: `Requires ${depId}, which is not installed.`,
          relatedPackageId: depId,
        });
      } else if (!activeIds.has(depId)) {
        violations.push({
          kind: 'inactive-dependency',
          severity: 'error',
          packageId: id,
          name: mod.name || mod.folder,
          detail: `Requires ${installed.name || depId} (${depId}), which is installed but switched off.`,
          relatedPackageId: depId,
        });
      }
    }

    if (
      mod.supportedVersions &&
      mod.supportedVersions.length > 0 &&
      input.gameLine &&
      !supportsGameLine(mod.supportedVersions, input.gameLine)
    ) {
      const line = gameLineFromVersion(input.gameLine);
      violations.push({
        kind: 'unsupported-version',
        severity: 'warning',
        packageId: id,
        name: mod.name || mod.folder,
        detail: `Declares RimWorld ${mod.supportedVersions.join(', ')} but the installed game is ${line}.`,
      });
    }

    for (const other of mod.incompatibleWith ?? []) {
      const otherId = normalizeId(other);
      if (!otherId || otherId === id || !activeIds.has(otherId)) continue;
      const otherMod = byId.get(otherId);
      const reciprocal = (otherMod?.incompatibleWith ?? [])
        .map(normalizeId)
        .includes(id);
      // One-sided declarations always count. A reciprocal pair is reported by
      // the mod that sorts first, so the same clash is not listed twice.
      if (reciprocal && id > otherId) continue;
      const pairKey = [id, otherId].sort().join('|');
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      violations.push({
        kind: 'incompatible',
        severity: 'error',
        packageId: id < otherId ? id : otherId,
        name: (id < otherId ? mod.name : otherMod?.name) || id,
        detail: `${mod.name || id} and ${otherMod?.name || otherId} are both active, and ${reciprocal ? 'each declares the other incompatible' : 'one of them declares the other incompatible'}.`,
      });
    }
  }

  const deduped = new Map<string, LoadOrderViolation>();
  for (const violation of violations) {
    const key = `${violation.kind}|${violation.packageId}|${violation.detail}`;
    if (!deduped.has(key)) deduped.set(key, violation);
  }

  return [...deduped.values()].sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'error' ? -1 : 1;
    const kindDiff =
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);
    if (kindDiff !== 0) return kindDiff;
    return a.packageId.localeCompare(b.packageId);
  });
}

/**
 * Reads the active list and the Mods folder, then checks them.
 *
 * Only folders with an `About/About.xml` take part: a stray folder is not a
 * mod, so it can neither satisfy nor break a dependency. A missing
 * ModsConfig.xml means nothing is active, which this reports as no violations
 * rather than as every mod being disabled.
 */
export async function checkLoadOrderFromDisk(params: {
  modsFolderPath: string;
  modsConfigPath: string;
  /** Game install folder. Its `Data` folder holds Core and the DLCs. */
  gameFolderPath?: string;
  gameLine?: string;
}): Promise<LoadOrderViolation[]> {
  const { modsFolderPath, modsConfigPath } = params;
  let entries: fs.Dirent[] = [];
  try {
    entries = await fsp.readdir(modsFolderPath, { withFileTypes: true });
  } catch {
    return [];
  }

  let configXml = '';
  try {
    configXml = await fsp.readFile(modsConfigPath, 'utf-8');
  } catch {
    configXml = '';
  }
  const active = listActiveModIds(configXml);
  const activeSet = new Set(active);
  const expansions = new Set(listKnownExpansions(configXml));

  const mods: LoadOrderCheckMod[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const aboutPath = path.join(modsFolderPath, entry.name, 'About', 'About.xml');
    let xml: string;
    try {
      xml = await fsp.readFile(aboutPath, 'utf-8');
    } catch {
      continue;
    }
    const parsed = parseAboutXml(xml, entry.name);
    mods.push({
      packageId: parsed.packageId,
      name: parsed.name,
      folder: entry.name,
      // `enabled` is filled from ModsConfig.xml below.
      enabled: false,
      dependencies: parsed.dependencies.map((dep) => dep.packageId),
      supportedVersions: parsed.supportedVersions,
      incompatibleWith: parsed.incompatibleWith,
      brokenReason: parsed.declaresPackageId
        ? undefined
        : 'About.xml has no <packageId>.',
    });
  }

  for (const mod of mods) {
    mod.enabled = activeSet.has(normalizeId(mod.packageId));
  }

  // Core and the DLCs are packages too, but they sit in `<game>/Data`, not in
  // the Mods folder. Without them every mod that requires an expansion reads
  // as having a missing dependency on an install that owns it.
  if (params.gameFolderPath) {
    let dataEntries: fs.Dirent[] = [];
    try {
      dataEntries = await fsp.readdir(path.join(params.gameFolderPath, 'Data'), {
        withFileTypes: true,
      });
    } catch {
      dataEntries = [];
    }
    for (const entry of dataEntries) {
      if (!entry.isDirectory()) continue;
      const dataFolder = `Data/${entry.name}`;
      const aboutPath = path.join(
        params.gameFolderPath,
        'Data',
        entry.name,
        'About',
        'About.xml'
      );
      let xml: string;
      try {
        xml = await fsp.readFile(aboutPath, 'utf-8');
      } catch {
        continue;
      }
      const parsed = parseAboutXml(xml, entry.name);
      if (!parsed.declaresPackageId) continue;
      const id = normalizeId(parsed.packageId);
      mods.push({
        packageId: parsed.packageId,
        name: parsed.name,
        folder: dataFolder,
        // Core always loads; a DLC loads when it is a known expansion or is
        // listed in the active mods.
        enabled:
          id === 'ludeon.rimworld' || expansions.has(id) || activeSet.has(id),
        dependencies: parsed.dependencies.map((dep) => dep.packageId),
        supportedVersions: parsed.supportedVersions,
        incompatibleWith: parsed.incompatibleWith,
      });
    }
  }

  return checkLoadOrder({ mods, active, gameLine: params.gameLine });
}
