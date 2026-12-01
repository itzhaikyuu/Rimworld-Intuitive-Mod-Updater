import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { getRimSortDataDir } from './rimsort';
import type { ExternalSortRules } from './loadOrder';
import bundledCommunityRules from '../data/communityRules.json';

export interface RimSortSortConfig {
  rules: Map<string, ExternalSortRules>;
  sources: string[];
  settings: {
    gameVersion: string;
    preferVersioned: boolean;
    useModDependenciesAsLoadAfter: boolean;
  };
}

interface ExternalRuleEntry {
  loadAfter?: Record<string, unknown>;
  loadBefore?: Record<string, unknown>;
  loadTop?: { value?: unknown };
  loadBottom?: { value?: unknown };
}

function mergeRules(
  target: Map<string, ExternalSortRules>,
  packageId: string,
  entry: ExternalRuleEntry
): void {
  const key = packageId.trim().toLowerCase();
  if (!key || !entry || typeof entry !== 'object') return;
  const existing = target.get(key) ?? {
    loadAfter: [],
    loadBefore: [],
    loadFirst: false,
    loadLast: false,
  };
  const loadAfter = new Set(existing.loadAfter);
  const loadBefore = new Set(existing.loadBefore);
  for (const dep of Object.keys(entry.loadAfter ?? {})) {
    const normalized = dep.trim().toLowerCase();
    if (normalized) loadAfter.add(normalized);
  }
  for (const dep of Object.keys(entry.loadBefore ?? {})) {
    const normalized = dep.trim().toLowerCase();
    if (normalized) loadBefore.add(normalized);
  }
  target.set(key, {
    loadAfter: [...loadAfter],
    loadBefore: [...loadBefore],
    loadFirst: existing.loadFirst || entry.loadTop?.value === true,
    loadLast: existing.loadLast || entry.loadBottom?.value === true,
  });
}

async function readRules(
  filePath: string,
  target: Map<string, ExternalSortRules>,
  sources: string[]
): Promise<void> {
  try {
    const raw = await fsp.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as {
      rules?: Record<string, ExternalRuleEntry>;
    };
    if (!parsed || typeof parsed !== 'object' || !parsed.rules) return;
    for (const [packageId, entry] of Object.entries(parsed.rules)) {
      mergeRules(target, packageId, entry);
    }
    sources.push(filePath);
  } catch {
    // Missing or malformed DB: sorting still works from About.xml alone.
  }
}

function resolveCommunityRulesPath(settings: Record<string, unknown>): string | null {
  const dataDir = getRimSortDataDir();
  const source = settings.external_community_rules_metadata_source;
  if (source === 'None' || source === 'Disabled') return null;
  if (source === 'Configured file path') {
    const configured = settings.external_community_rules_file_path;
    if (typeof configured === 'string' && configured.trim()) return configured;
  }
  const repo = settings.external_community_rules_repo;
  if (typeof repo === 'string' && repo.trim()) {
    const repoName = path.basename(repo.replace(/[/\\]+$/, ''));
    return path.join(dataDir, 'dbs', repoName, 'communityRules.json');
  }
  return null;
}

async function readGameVersion(params: {
  modsConfigPath: string;
  settings: Record<string, unknown>;
}): Promise<string> {
  const instances = params.settings.instances as
    | Record<string, { config_folder?: unknown; game_folder?: unknown }>
    | undefined;
  const configDir = path.dirname(path.resolve(params.modsConfigPath));
  if (instances && typeof instances === 'object') {
    for (const instance of Object.values(instances)) {
      if (!instance || typeof instance !== 'object') continue;
      const instanceConfig =
        typeof instance.config_folder === 'string' ? instance.config_folder : '';
      if (instanceConfig && path.resolve(instanceConfig) !== configDir) continue;
      const gameFolder =
        typeof instance.game_folder === 'string' ? instance.game_folder : '';
      if (!gameFolder) continue;
      try {
        const version = await fsp.readFile(
          path.join(gameFolder, 'Version.txt'),
          'utf-8'
        );
        if (version.trim()) return version.trim();
      } catch {
        // fall through to the ModsConfig version
      }
    }
  }

  try {
    const xml = await fsp.readFile(params.modsConfigPath, 'utf-8');
    const match = xml.match(/<version>([\s\S]*?)<\/version>/i);
    if (match) return match[1].trim();
  } catch {
    // no version available
  }
  return '';
}

/** Reads RimSort's sort configuration and rule databases, if RimSort is installed. */
export async function loadRimSortSortConfig(
  modsConfigPath: string
): Promise<RimSortSortConfig> {
  const dataDir = getRimSortDataDir();
  const settingsPath = path.join(dataDir, 'settings.json');
  let settings: Record<string, unknown> = {};
  if (fs.existsSync(settingsPath)) {
    try {
      const parsed: unknown = JSON.parse(await fsp.readFile(settingsPath, 'utf-8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        settings = parsed as Record<string, unknown>;
      }
    } catch {
      settings = {};
    }
  }

  const rules = new Map<string, ExternalSortRules>();
  const sources: string[] = [];

  const communityCandidates = [
    resolveCommunityRulesPath(settings),
    path.join(dataDir, 'dbs', 'Community-Rules-Database', 'communityRules.json'),
    path.join(dataDir, 'communityRules.json'),
  ].filter((candidate): candidate is string => Boolean(candidate));
  let communityRulesLoaded = false;
  for (const candidate of communityCandidates) {
    if (!fs.existsSync(candidate)) continue;
    await readRules(candidate, rules, sources);
    communityRulesLoaded = true;
    break;
  }

  // Users without RimSort still get the community load-order rules: the CC0
  // database is bundled with RIMU and used whenever RimSort's copy is absent.
  if (!communityRulesLoaded) {
    const bundled = bundledCommunityRules as {
      rules?: Record<string, ExternalRuleEntry>;
    };
    for (const [packageId, entry] of Object.entries(bundled.rules ?? {})) {
      mergeRules(rules, packageId, entry);
    }
    sources.push('bundled:communityRules.json');
  }

  const userRulesPaths = [
    path.join(dataDir, 'dbs', 'userRules.json'),
    path.join(dataDir, 'userRules.json'),
  ];
  for (const candidate of userRulesPaths) {
    if (!fs.existsSync(candidate)) continue;
    await readRules(candidate, rules, sources);
    break;
  }

  const gameVersion = await readGameVersion({ modsConfigPath, settings });

  return {
    rules,
    sources,
    settings: {
      gameVersion,
      preferVersioned: settings.prefer_versioned_about_tags !== false,
      useModDependenciesAsLoadAfter:
        settings.use_moddependencies_as_loadTheseBefore === true,
    },
  };
}
