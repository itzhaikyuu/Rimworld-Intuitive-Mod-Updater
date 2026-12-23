/**
 * Read-only demo mode.
 *
 * `RIMU_SANDBOX=1 npm run dev:sandbox` starts RIMU against a throwaway
 * user-data folder, so it behaves like a first launch: the setup wizard runs,
 * there are no saved paths, and no real config is used. Every IPC channel that
 * would write is refused, so nothing on the real machine changes.
 */

export const SANDBOX_ENV_VAR = 'RIMU_SANDBOX';

export function isSandboxMode(
  env: NodeJS.ProcessEnv = process.env,
  packaged = false
): boolean {
  return !packaged && env[SANDBOX_ENV_VAR] === '1';
}

/**
 * Channels that only read: config, scans, detections, listings and the native
 * file pickers. Everything else is refused by default, so a new feature that
 * writes files is safe in the sandbox without anyone remembering to add it.
 */
const READ_ONLY_CHANNELS = new Set<string>([
  'config:get',
  'app:getVersion',
  'app:checkUpdate',
  'app:legacyMigration',
  // Reads the process list to see whether RimWorld is open. Writes nothing.
  'app:isGameRunning',
  'app:sorterImportDetect',
  'app:countModsInFolder',
  'app:checkRimWorldExePath',
  // Read-only game detection (Steam files plus registry/GOG probes).
  'app:detectGameInstall',
  'app:gameVersion',
  'workshop:planCollection',
  'settings:conflict',
  'mods:scan',
  // Measures folder sizes on disk; writes nothing.
  'mods:folderSizes',
  'mods:activeModIds',
  'mods:parseAbout',
  'mods:sortLoadOrder',
  'mods:moveMod',
  'mods:setLoadOrder',
  'mods:searchText',
  'mods:textureConflicts',
  'textures:optimizeScan',
  'textures:optimizeLastScan',
  'registry:list',
  'registry:packInfo',
  'mods:texturePreview',
  'modMeta:list',
  'modMeta:set',
  'loadOrders:list',
  'loadOrders:history',
  'loadOrders:save',
  'loadOrders:delete',
  // Reads About.xml and ModsConfig.xml; the check changes nothing.
  'mods:checkLoadOrder',
  // Reads the bundled replacement list and the installed mods. Writes nothing.
  'mods:useThisInstead',
  // Reads each mod's Languages folder; writes nothing.
  'mods:translations',
  'mods:sortState',
  'instances:list',
  'instances:listMods',
  'instances:scenariosRestored',
  'rimsort:detect',
  'rimpy:detect',
  'steam:status',
  'steamcmd:status',
  'fcp:getRepos',
  'fcp:checkUpdates',
  'fcp:getHistory',
  'escp:getRepos',
  'escp:checkUpdates',
  'escp:getHistory',
  'github:listMods',
  'github:lookupRepo',
  'workshop:fetchDetails',
  // Reads Steam's published-file metadata only; writes nothing locally.
  'workshop:checkUpdates',
  'clipboard:writeText',
  // Repaints the window buttons; touches no file.
  'app:titleBarOverlay',
  'logs:readGameLog',
  'fs:browse',
  'localMods:pickArchive',
  'dialog:selectDirectory',
  'dialog:selectRimWorldExe',
  'dialog:selectSteamCmdFile',
]);

export function isReadOnlyChannel(channel: string): boolean {
  return READ_ONLY_CHANNELS.has(channel);
}

export interface SandboxRefusal {
  ok: false;
  sandbox: true;
  error: string;
  cancelled: true;
}

/** Shape most callers already understand as "nothing happened". */
export function sandboxRefusal(channel: string): SandboxRefusal {
  return {
    ok: false,
    sandbox: true,
    cancelled: true,
    error: `Sandbox mode: ${channel} would have changed files. Nothing was applied.`,
  };
}
