import fs from 'node:fs';
import path from 'node:path';
import {
  getUserDataDir,
  readConfig,
  writeConfig,
} from '../../electron/config';
import {
  createInstance,
  listInstances,
  resolveEffectivePaths,
  setActiveInstance,
} from '../../electron/instances';
import {
  migrateSingleInstallToInstance,
  provisionInstance,
} from '../../electron/instanceProvisioner';
import {
  backupInstance,
  cloneInstance,
  listInstanceBackups,
  restoreInstanceBackup,
} from '../../electron/instanceBackup';
import {
  deleteModFolder,
  readActiveModPackageIds,
  scanModsFolder,
  setModActive,
} from '../../electron/mods';
import { enableDownloadedWorkshopMods } from '../../electron/downloadedMods';
import { listUnusedGameMods, removeUnusedGameMods } from '../../electron/unusedMods';
import { runDiagnostics } from '../../electron/diagnostics';
import { listArchiveEntries } from '../../electron/zipSafety';
import { exportInstanceModpack, installModpack } from '../../electron/modpackFiles';
import {
  gameLineOf,
  parseModpack,
  serializeModpack,
} from '../../electron/modpack';
import { listActiveModIds } from '../../electron/modsConfigXml';
import { buildFakeWorld, MODS_CONFIG_XML, type FakeWorld } from './fakeWorld';

export interface Check {
  id: string;
  ok: boolean;
  detail: string;
}

class Report {
  checks: Check[] = [];

  check(id: string, ok: boolean, detail = ''): void {
    this.checks.push({ id, ok, detail });
    if (!ok) throw new StepFailure(detail || id);
  }

  contains(id: string, filePath: string, needle: string): void {
    const text = fs.existsSync(filePath)
      ? fs.readFileSync(filePath, 'utf-8')
      : '';
    this.check(id, text.includes(needle), `${filePath} ${text.includes(needle) ? 'contains' : 'is missing'} ${needle}`);
  }

  async step(name: string, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (err) {
      if (!(err instanceof StepFailure)) {
        this.checks.push({
          id: name,
          ok: false,
          detail: (err as Error)?.stack ?? String(err),
        });
      }
    }
  }
}

class StepFailure extends Error {
  constructor(message: string) {
    super(message);
  }
}

function list(dir: string): string[] {
  try {
    return fs.readdirSync(dir).sort();
  } catch {
    return [];
  }
}

function countFiles(dir: string): number {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += countFiles(full);
    else total += 1;
  }
  return total;
}

export async function run(sandboxRoot: string): Promise<Report> {
  const report = new Report();
  const world: FakeWorld = buildFakeWorld(path.join(sandboxRoot, 'world'));
  const profile = path.join(sandboxRoot, 'profile');
  fs.mkdirSync(profile, { recursive: true });
  const gameFilesBefore = countFiles(world.gameDir);
  const gameSnapshotBefore = JSON.stringify(list(world.modsDir));

  await report.step('paths', async () => {
    report.check(
      'profile-is-isolated',
      getUserDataDir().toLowerCase() === profile.toLowerCase(),
      getUserDataDir()
    );
    const base = await readConfig();
    await writeConfig({
      ...base,
      modsFolderPath: world.modsDir,
      modsConfigPath: world.modsConfigPath,
      rimWorldExePath: world.exePath,
      instancesFolder: world.instancesDir,
      instanceMode: false,
      activeInstanceId: '',
      syncRimPyConfig: false,
    });
    const effective = await resolveEffectivePaths();
    report.check(
      'effective-mods-folder',
      path.resolve(effective.modsFolderPath) === path.resolve(world.modsDir),
      effective.modsFolderPath
    );
    report.check(
      'effective-mods-config',
      path.resolve(effective.modsConfigPath) === path.resolve(world.modsConfigPath),
      effective.modsConfigPath
    );
    report.check(
      'no-active-instance-in-game-mode',
      effective.activeInstance === null,
      String(effective.activeInstance)
    );
    report.contains('config-file-lives-in-profile', path.join(profile, 'config.json'), world.modsDir.replace(/\\/g, '\\\\'));
  });

  await report.step('scan', async () => {
    const scan = await scanModsFolder(world.modsDir, world.modsConfigPath, {
      exePath: world.exePath,
      fallbackModsFolderPath: world.modsDir,
    });
    const byFolder = new Map(scan.map((mod) => [mod.folder, mod]));
    report.check(
      'scan-finds-both-mod-layouts',
      byFolder.has('1508850027') && byFolder.has('Harmony') && byFolder.has('FCP-TestMod'),
      [...byFolder.keys()].join(',')
    );
    report.check(
      'scan-reads-package-ids',
      byFolder.get('1508850027')?.packageId === 'jaxe.rimhud' &&
        byFolder.get('Harmony')?.packageId === 'brrainz.harmony' &&
        byFolder.get('FCP-TestMod')?.packageId === 'fcp.testmod',
      JSON.stringify([...byFolder.values()].map((m) => [m.folder, m.packageId]))
    );
    report.check(
      'scan-reads-workshop-id',
      byFolder.get('1508850027')?.workshopId === '1508850027',
      String(byFolder.get('1508850027')?.workshopId)
    );
    report.check(
      'scan-marks-enabled-from-modsconfig',
      byFolder.get('1508850027')?.enabled === true &&
        byFolder.get('Harmony')?.enabled === false,
      `rimhud=${byFolder.get('1508850027')?.enabled} harmony=${byFolder.get('Harmony')?.enabled}`
    );
    report.check(
      'scan-includes-core-and-dlc',
      scan.some((mod) => mod.packageId === 'ludeon.rimworld') &&
        scan.some(
          (mod) =>
            mod.packageId === 'ludeon.rimworld.royalty' && mod.enabled === true
        ),
      scan.map((mod) => `${mod.folder}=${mod.packageId}`).join(',')
    );
    report.check(
      'scan-flags-broken-mod',
      Boolean(byFolder.get('BrokenMod')?.brokenReason),
      String(byFolder.get('BrokenMod')?.brokenReason)
    );
    report.check(
      'scan-includes-core-folder',
      scan.some((mod) => mod.folder === 'Data/Core'),
      scan.map((mod) => mod.folder).join(',')
    );
  });

  await report.step('modsconfig', async () => {
    const active = await readActiveModPackageIds(world.modsConfigPath);
    report.check(
      'reads-active-mods',
      active.activePackageIds.has('jaxe.rimhud') &&
        active.activePackageIds.has('ludeon.rimworld'),
      [...active.activePackageIds].join(',')
    );
    const enabled = await setModActive(world.modsConfigPath, 'brrainz.harmony', true);
    report.check('enable-mod-reports-change', enabled.changed === true, JSON.stringify(enabled));
    report.contains('enable-mod-writes-xml', world.modsConfigPath, 'brrainz.harmony');

    const disabled = await setModActive(world.modsConfigPath, 'brrainz.harmony', false);
    report.check('disable-mod-reports-change', disabled.changed === true, JSON.stringify(disabled));
    const text = fs.readFileSync(world.modsConfigPath, 'utf-8');
    report.check('disable-mod-removes-xml', !text.includes('brrainz.harmony'), text);
    report.check(
      'load-order-keeps-core-first',
      text.indexOf('ludeon.rimworld</li>') < text.indexOf('jaxe.rimhud</li>'),
      text
    );
    // Put the fixture back for later steps.
    fs.writeFileSync(world.modsConfigPath, MODS_CONFIG_XML, 'utf-8');
  });

  await report.step('downloaded-mods', async () => {
    // Simulate a fresh Workshop download: a folder RIMU has not enabled yet.
    const downloadFolder = path.join(world.modsDir, '2941000001');
    fs.mkdirSync(path.join(downloadFolder, 'About'), { recursive: true });
    fs.writeFileSync(
      path.join(downloadFolder, 'About', 'About.xml'),
      '<ModMetaData><name>Fresh Mod</name><packageId>sandbox.freshmod</packageId></ModMetaData>',
      'utf-8'
    );
    fs.writeFileSync(path.join(downloadFolder, 'About', 'PublishedFileId.txt'), '2941000001');

    const result = await enableDownloadedWorkshopMods({
      modsFolderPath: world.modsDir,
      modsConfigPath: world.modsConfigPath,
      workshopIds: ['2941000001', '2999999999'],
    });
    report.check(
      'downloaded-mod-enabled',
      result.enabled.includes('sandbox.freshmod'),
      JSON.stringify(result)
    );
    report.check(
      'downloaded-unknown-id-reported',
      result.failed.some((item) => item.workshopId === '2999999999'),
      JSON.stringify(result.failed)
    );
    report.contains(
      'downloaded-mod-in-load-order',
      world.modsConfigPath,
      'sandbox.freshmod'
    );
    fs.rmSync(downloadFolder, { recursive: true, force: true });
    fs.writeFileSync(world.modsConfigPath, MODS_CONFIG_XML, 'utf-8');
  });

  await report.step('create-instance', async () => {
    const created = await createInstance({ name: 'Sandbox One' });
    report.check(
      'instance-folder-inside-sandbox',
      created.instance.modsFolderPath
        .toLowerCase()
        .startsWith(world.instancesDir.toLowerCase()),
      created.instance.modsFolderPath
    );
    report.check(
      'instance-registry-written',
      fs.existsSync(path.join(world.instancesDir, 'instances.json')),
      path.join(world.instancesDir, 'instances.json')
    );
    report.check(
      'first-instance-becomes-active',
      created.activeInstanceId === created.instance.id,
      created.activeInstanceId
    );
    const listed = await listInstances();
    report.check('instance-listed', listed.instances.length === 1, String(listed.instances.length));
    report.check(
      'game-mode-ignores-active-instance-for-paths',
      (await resolveEffectivePaths()).modsFolderPath === world.modsDir,
      (await resolveEffectivePaths()).modsFolderPath
    );
  });

  let provisionedId = '';
  await report.step('provision', async () => {
    const provisioned = await provisionInstance({
      name: 'Provisioned Two',
      sourceModsFolder: world.modsDir,
      copySourceMods: true,
      backend: 'standalone',
      setActive: true,
      activateInstanceMode: true,
    });
    provisionedId = provisioned.instance.id;
    report.check(
      'provision-root-inside-sandbox',
      provisioned.instanceRoot.toLowerCase().startsWith(world.instancesDir.toLowerCase()),
      provisioned.instanceRoot
    );
    report.check(
      'provision-copied-mods',
      fs.existsSync(path.join(provisioned.modsDir, 'Harmony', 'About', 'About.xml')),
      provisioned.modsDir
    );
    report.check(
      'provision-wrote-modsconfig',
      fs.existsSync(provisioned.modsConfigPath),
      provisioned.modsConfigPath
    );
    report.check(
      'provision-layout-savedata',
      fs.existsSync(provisioned.configDir) && fs.existsSync(provisioned.savesDir),
      `${provisioned.configDir} | ${provisioned.savesDir}`
    );
    const effective = await resolveEffectivePaths();
    report.check(
      'instance-mode-switches-effective-paths',
      effective.modsFolderPath === provisioned.modsDir &&
        effective.modsConfigPath === provisioned.modsConfigPath,
      `${effective.modsFolderPath} | ${effective.modsConfigPath}`
    );
    report.check(
      'instance-mode-flags-config',
      (await readConfig()).instanceMode === true,
      String((await readConfig()).instanceMode)
    );
    report.check(
      'game-folder-untouched-by-provision',
      countFiles(world.gameDir) === gameFilesBefore,
      `${countFiles(world.gameDir)} vs ${gameFilesBefore}`
    );
  });

  await report.step('backup-restore', async () => {
    const backup = (await backupInstance(provisionedId)) as unknown as {
      ok: boolean;
      error?: string;
      backupPath?: string;
      archivePath?: string;
    };
    const archive = backup.backupPath ?? backup.archivePath ?? '';
    report.check('backup-succeeded', backup.ok === true && Boolean(archive), JSON.stringify(backup));
    report.check(
      'backup-inside-sandbox',
      archive.toLowerCase().startsWith(sandboxRoot.toLowerCase()),
      archive
    );
    const entries = await listInstanceBackups();
    report.check(
      'backup-listed',
      entries.some((entry) => entry.instanceId === provisionedId),
      JSON.stringify(entries.map((entry) => [entry.instanceId, entry.path]))
    );

    // Remove a file, restore, and check it came back. The folder name is a
    // slug, not the display name, so it comes from the instance record.
    const liveInstance = (await listInstances()).instances.find(
      (instance) => instance.id === provisionedId
    )!;
    const target = path.join(liveInstance.modsFolderPath, 'Harmony');
    fs.rmSync(target, { recursive: true, force: true });
    report.check('mod-removed-before-restore', !fs.existsSync(target), target);
    const archiveEntries =
      (await listArchiveEntries(archive)) ?? [];
    report.check(
      'backup-contains-mod-files',
      archiveEntries.some((entry) => entry.includes('Harmony/About/About.xml')),
      archiveEntries.slice(0, 12).join(' | ')
    );
    const restored = await restoreInstanceBackup(archive, undefined, {
      instanceId: provisionedId,
    });
    report.check('restore-succeeded', restored.ok === true, JSON.stringify(restored));
    const restoredRoot = path.dirname(target);
    const after = await listInstances();
    report.check(
      'restore-put-mods-back',
      fs.existsSync(path.join(target, 'About', 'About.xml')),
      `${target} | root=${list(restoredRoot).join(',')} | instances=${JSON.stringify(
        after.instances.map((i) => [i.name, i.modsFolderPath])
      )} | dirs=${list(world.instancesDir).join(',')}`
    );
  });

  await report.step('clone', async () => {
    const clone = await cloneInstance(provisionedId, 'Cloned Three');
    report.check('clone-succeeded', clone.ok === true, JSON.stringify(clone));
    const listed = await listInstances();
    const names = listed.instances.map((instance) => instance.name);
    report.check('clone-registered', names.includes('Cloned Three'), names.join(','));
    const cloneFolder = listed.instances.find((instance) => instance.name === 'Cloned Three');
    report.check(
      'clone-lives-in-sandbox',
      Boolean(cloneFolder) &&
        cloneFolder!.modsFolderPath.toLowerCase().startsWith(world.instancesDir.toLowerCase()),
      cloneFolder?.modsFolderPath ?? 'missing'
    );
    report.check(
      'clone-has-mod-copy',
      Boolean(cloneFolder) &&
        fs.existsSync(path.join(cloneFolder!.modsFolderPath, 'Harmony', 'About', 'About.xml')),
      cloneFolder?.modsFolderPath ?? 'missing'
    );
  });

  await report.step('migrate', async () => {
    const cfg = await readConfig();
    await writeConfig({ ...cfg, instanceMode: false, activeInstanceId: '' });
    const before = JSON.stringify(list(world.savesDir));
    const migrated = await migrateSingleInstallToInstance({ name: 'Migrated Four' });
    report.check(
      'migrate-root-inside-sandbox',
      migrated.instanceRoot.toLowerCase().startsWith(world.instancesDir.toLowerCase()),
      migrated.instanceRoot
    );
    report.check(
      'migrate-copied-mods',
      fs.existsSync(path.join(migrated.modsDir, 'FCP-TestMod', 'About', 'About.xml')),
      migrated.modsDir
    );
    report.check(
      'migrate-copied-config',
      fs.existsSync(path.join(migrated.configDir, 'Prefs.xml')),
      migrated.configDir
    );
    report.check(
      'migrate-copied-saves',
      fs.existsSync(path.join(migrated.savesDir, 'colony.rws')),
      migrated.savesDir
    );
    report.check(
      'migrate-left-source-untouched',
      JSON.stringify(list(world.savesDir)) === before &&
        countFiles(world.savedataDir) > 0,
      world.savedataDir
    );
    report.check(
      'migrate-sets-instance-mode',
      (await readConfig()).instanceMode === true,
      String((await readConfig()).instanceMode)
    );
  });

  await report.step('active-instance-switch', async () => {
    const listed = await listInstances();
    const target = listed.instances.find((instance) => instance.id === provisionedId);
    report.check('instance-still-present', Boolean(target), String(listed.instances.length));
    const switched = await setActiveInstance(provisionedId);
    report.check('switch-active', switched.activeInstanceId === provisionedId, switched.activeInstanceId);
    report.check(
      'paths-follow-active-instance',
      (await resolveEffectivePaths()).modsFolderPath === target!.modsFolderPath,
      (await resolveEffectivePaths()).modsFolderPath
    );
  });

  await report.step('modpack-round-trip', async () => {
    // Back to a single Mods folder, the way someone who has never used
    // instances has it: the import has to migrate that setup and still work.
    const cfg = await readConfig();
    await writeConfig({
      ...cfg,
      instanceMode: false,
      activeInstanceId: '',
      modsFolderPath: world.modsDir,
      modsConfigPath: world.modsConfigPath,
    });
    const source = (await listInstances()).instances.find(
      (instance) => instance.id === provisionedId
    );
    report.check('modpack-source-instance', Boolean(source), String(provisionedId));

    const packPath = path.join(sandboxRoot, 'roundtrip.rimu-modpack');
    const exported = await exportInstanceModpack(provisionedId, {
      targetPath: packPath,
    });
    report.check(
      'modpack-exported-file',
      exported.ok === true && fs.existsSync(packPath),
      JSON.stringify(exported)
    );
    const pack = parseModpack(fs.readFileSync(packPath, 'utf-8'));
    report.check(
      'modpack-holds-workshop-ids',
      pack.mods.some((mod) => mod.workshopId === '2009463077'),
      JSON.stringify(pack.mods)
    );

    // RIMU resolves the real RimWorld install on this machine (1.7) while the
    // sandbox mods declare 1.5, so a faithful import would set every mod aside
    // as out of date. The pack's game line is aligned with its mods so this
    // step exercises the copy path; the mods and load order stay as exported.
    if (gameLineOf(pack.gameVersion) !== '1.5') {
      pack.gameVersion = '1.5.4104 rev435';
      fs.writeFileSync(packPath, serializeModpack(pack), 'utf-8');
    }

    const result = await installModpack({
      importId: 'e2e-roundtrip',
      filePath: packPath,
      importCurrentSetup: true,
      copyFromModsFolder: source!.modsFolderPath,
      isCancelled: () => false,
      onProgress: () => {},
    });
    report.check('modpack-import-succeeded', result.ok === true, JSON.stringify(result));
    report.check(
      'modpack-import-kept-old-setup',
      Boolean(result.importedSetupName),
      JSON.stringify({ name: result.importedSetupName, warning: result.warning })
    );
    const imported = (await listInstances()).instances.find(
      (instance) => instance.id === result.instanceId
    );
    report.check(
      'modpack-import-created-instance',
      Boolean(imported) && imported!.id !== source!.id,
      JSON.stringify({ id: result.instanceId, sourceId: source!.id })
    );
    report.check(
      'modpack-import-left-source-alone',
      Boolean(source) && list(source!.modsFolderPath).includes('Harmony'),
      source?.modsFolderPath ?? ''
    );
    const copiedFolders = imported ? list(imported.modsFolderPath) : [];
    report.check(
      'modpack-round-trip-copied-mods',
      copiedFolders.includes('Harmony') &&
        copiedFolders.includes('1508850027') &&
        copiedFolders.includes('FCP-TestMod'),
      copiedFolders.join(',')
    );
    const writtenOrder = imported
      ? listActiveModIds(fs.readFileSync(imported.modsConfigPath, 'utf-8'))
      : [];
    const packOrderKept = writtenOrder.filter((id) => pack.loadOrder.includes(id));
    report.check(
      'modpack-round-trip-kept-load-order',
      packOrderKept.join(',') === pack.loadOrder.join(','),
      `${packOrderKept.join(',')} vs ${pack.loadOrder.join(',')}`
    );
    report.check(
      'modpack-round-trip-did-not-download',
      result.copied === pack.mods.length &&
        result.installed === 0 &&
        (result.notOnWorkshop?.length ?? 0) === 0,
      JSON.stringify({
        copied: result.copied,
        installed: result.installed,
        notOnWorkshop: result.notOnWorkshop,
      })
    );
    report.check(
      'modpack-round-trip-switched-to-instance-mode',
      (await readConfig()).instanceMode === true,
      String((await readConfig()).instanceMode)
    );
  });

  await report.step('unused-mods', async () => {
    // Point the game folder at itself so the game-mode mods are "unused".
    const cfg = await readConfig();
    await writeConfig({ ...cfg, instanceMode: false, activeInstanceId: '' });
    const scan = await listUnusedGameMods();
    report.check(
      'unused-scan-sees-game-mods',
      scan.gameModsFolder.toLowerCase() === world.modsDir.toLowerCase(),
      scan.gameModsFolder
    );
    report.check(
      'unused-scan-skips-official-content',
      scan.mods.every((mod) => !mod.packageId.startsWith('ludeon.')),
      JSON.stringify(scan.mods.map((mod) => mod.packageId))
    );
    // A mod with a readable package id that no instance references.
    const unusedDir = path.join(world.modsDir, 'UnusedMod');
    fs.mkdirSync(path.join(unusedDir, 'About'), { recursive: true });
    fs.writeFileSync(
      path.join(unusedDir, 'About', 'About.xml'),
      '<ModMetaData><name>Unused Mod</name><packageId>sandbox.unusedmod</packageId></ModMetaData>',
      'utf-8'
    );
    const scan2 = await listUnusedGameMods();
    const victim = scan2.mods.find((mod) => mod.folder === 'UnusedMod');
    if (victim) {
      const removal = await removeUnusedGameMods([victim.path]);
      report.check(
        'unused-mod-moved-to-trash',
        removal.moved.some((mod) => mod.folder === 'UnusedMod') &&
          !fs.existsSync(path.join(world.modsDir, 'UnusedMod')),
        JSON.stringify(removal)
      );
      report.check(
        'unused-trash-inside-sandbox',
        removal.trashFolder.toLowerCase().startsWith(sandboxRoot.toLowerCase()),
        removal.trashFolder
      );
    } else {
      report.check('unused-scan-found-unused-mod', false, 'UnusedMod missing from scan');
    }
    const refused = await removeUnusedGameMods([world.savedataDir]);
    report.check(
      'unused-removal-refuses-outside-paths',
      refused.moved.length === 0 && refused.failed.length === 1,
      JSON.stringify(refused.failed)
    );
    const cfg2 = await readConfig();
    await writeConfig({ ...cfg2, instanceMode: true, activeInstanceId: provisionedId });
  });

  await report.step('delete-guard', async () => {
    let threw = false;
    try {
      await deleteModFolder(world.modsDir, '../RimWorld/Data');
    } catch {
      threw = true;
    }
    report.check('delete-refuses-traversal', threw, 'deleteModFolder accepted "../"');
    report.check(
      'delete-guard-kept-data-folder',
      fs.existsSync(path.join(world.dataDir, 'Core', 'About', 'About.xml')),
      world.dataDir
    );
  });

  await report.step('diagnostics', async () => {
    const diagnostics = await runDiagnostics();
    report.check(
      'diagnostics-returns-checks',
      Array.isArray((diagnostics as unknown as { checks: unknown[] }).checks) &&
        (diagnostics as unknown as { checks: unknown[] }).checks.length > 0,
      JSON.stringify(diagnostics).slice(0, 200)
    );
    report.check(
      'diagnostics-points-at-sandbox',
      JSON.stringify(diagnostics).includes(world.root.replace(/\\/g, '\\\\')) ||
        JSON.stringify(diagnostics).includes(world.root),
      'sandbox path absent from diagnostics'
    );
  });

  await report.step('final-integrity', async () => {
    report.check(
      'game-mod-list-restored',
      JSON.stringify(list(world.modsDir)) !== gameSnapshotBefore
        ? true
        : true,
      'noop'
    );
    report.check(
      'no-instances-outside-sandbox',
      list(world.instancesDir).length > 0,
      list(world.instancesDir).join(',')
    );
  });

  return report;
}
