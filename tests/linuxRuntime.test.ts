import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildLinuxLaunchSpec,
  detectProtonPrefix,
  findProtonCommand,
  gameDataDirForConfig,
  nativeLinuxGameDataDir,
  nativeRuntimeExeError,
  normalizeLinuxRuntime,
  resolveProtonPrefix,
  resolveWinePrefix,
  steamRootFromPrefix,
  toWindowsPath,
  windowsRimWorldDataDirInPrefix,
} from '../electron/linuxRuntime';

const LOCAL_LOW = ['AppData', 'LocalLow', 'Ludeon Studios', 'RimWorld by Ludeon Studios'];

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-linux-runtime-'));
}

/** A fake Steam library with a Proton prefix and Proton program folder. */
function fakeSteamLibrary(options: { prefix?: boolean; proton?: string[] } = {}): string {
  const library = tempDir();
  if (options.prefix) {
    fs.mkdirSync(path.join(library, 'steamapps', 'compatdata', '294100', 'pfx', 'drive_c'), {
      recursive: true,
    });
  }
  for (const name of options.proton ?? []) {
    const dir = path.join(library, 'steamapps', 'common', name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'proton'), '#!/bin/sh\n');
  }
  return library;
}

test('the Linux runtime defaults to the native game', () => {
  assert.equal(normalizeLinuxRuntime(undefined), 'native');
  assert.equal(normalizeLinuxRuntime('native'), 'native');
  assert.equal(normalizeLinuxRuntime('proton'), 'proton');
  assert.equal(normalizeLinuxRuntime('wine'), 'wine');
  assert.equal(normalizeLinuxRuntime('something-else'), 'native');
  assert.equal(
    nativeLinuxGameDataDir('/home/player'),
    path.posix.join('/home/player', '.config', 'unity3d', 'Ludeon Studios', 'RimWorld by Ludeon Studios')
  );
});

test('the Proton prefix is auto-detected in a Steam library', () => {
  const library = fakeSteamLibrary({ prefix: true });
  const expected = path.join(library, 'steamapps', 'compatdata', '294100', 'pfx');
  assert.equal(detectProtonPrefix([library]), expected);
  assert.equal(resolveProtonPrefix('', [library], '/home/player'), expected);
  // A saved prefix always wins.
  assert.equal(
    resolveProtonPrefix('/custom/pfx', [library], '/home/player'),
    '/custom/pfx'
  );
  // No prefix yet: still give the usual place.
  const empty = fakeSteamLibrary();
  assert.equal(
    resolveProtonPrefix('', [empty], '/home/player'),
    path.join(empty, 'steamapps', 'compatdata', '294100', 'pfx')
  );
  assert.equal(
    resolveWinePrefix(undefined, '/home/player'),
    path.posix.join('/home/player', '.wine')
  );
  assert.equal(resolveWinePrefix('/tmp/my-wine', '/home/player'), '/tmp/my-wine');
});

test('the Windows game data folder is found inside a Proton or Wine prefix', () => {
  const prefix = tempDir();
  const steamUserDir = path.join(
    prefix,
    'drive_c',
    'users',
    'steamuser',
    ...LOCAL_LOW
  );
  fs.mkdirSync(steamUserDir, { recursive: true });
  assert.equal(windowsRimWorldDataDirInPrefix(prefix, 'player'), steamUserDir);

  // Wine: the user folder has the Linux user name.
  const winePrefix = tempDir();
  const wineUserDir = path.join(winePrefix, 'drive_c', 'users', 'player', ...LOCAL_LOW);
  fs.mkdirSync(wineUserDir, { recursive: true });
  assert.equal(windowsRimWorldDataDirInPrefix(winePrefix, 'player'), wineUserDir);

  // Not created yet: fall back to the expected user folder.
  const fresh = tempDir();
  fs.mkdirSync(path.join(fresh, 'drive_c', 'users'), { recursive: true });
  assert.equal(
    windowsRimWorldDataDirInPrefix(fresh, 'steamuser'),
    path.join(fresh, 'drive_c', 'users', 'steamuser', ...LOCAL_LOW)
  );
});

test('game data folders follow the chosen Linux runtime', () => {
  const library = fakeSteamLibrary({ prefix: true });
  const prefix = path.join(library, 'steamapps', 'compatdata', '294100', 'pfx');
  const protonDir = path.join(prefix, 'drive_c', 'users', 'steamuser', ...LOCAL_LOW);
  fs.mkdirSync(protonDir, { recursive: true });

  assert.equal(
    gameDataDirForConfig({ linuxRuntime: 'native' }, { platform: 'linux', home: '/home/player', libraries: [library] }),
    '/home/player/.config/unity3d/Ludeon Studios/RimWorld by Ludeon Studios'
  );
  assert.equal(
    gameDataDirForConfig({ linuxRuntime: 'proton' }, { platform: 'linux', home: '/home/player', libraries: [library] }),
    protonDir
  );

  const winePrefix = tempDir();
  const wineDir = path.join(winePrefix, 'drive_c', 'users', 'player', ...LOCAL_LOW);
  fs.mkdirSync(wineDir, { recursive: true });
  assert.equal(
    gameDataDirForConfig(
      { linuxRuntime: 'wine', linuxWinePrefix: winePrefix },
      { platform: 'linux', home: '/home/player', libraries: [library] }
    ),
    wineDir
  );
});

test('Linux paths are passed to the Windows game as Z: paths', () => {
  assert.equal(
    toWindowsPath('/home/player/Documents/RIMU/Instances/Pack/SaveData'),
    'Z:\\home\\player\\Documents\\RIMU\\Instances\\Pack\\SaveData'
  );
  assert.equal(toWindowsPath('relative/dir'), 'relative/dir');
  assert.equal(
    steamRootFromPrefix('/home/player/.local/share/Steam/steamapps/compatdata/294100/pfx'),
    '/home/player/.local/share/Steam'
  );
});

test('Wine launch uses the prefix and converts the save folder argument', () => {
  const spec = buildLinuxLaunchSpec({
    cfg: { linuxRuntime: 'wine' },
    exePath: '/games/RimWorld/RimWorldWin64.exe',
    launchArgs: ['-savedatafolder=/home/player/Documents/RIMU/Instances/Pack/SaveData', '-logfile', 'x.log'],
    libraries: [],
    home: '/home/player',
  });
  assert.ok(spec);
  assert.equal(spec.command, 'wine');
  assert.deepEqual(spec.args, [
    '/games/RimWorld/RimWorldWin64.exe',
    '-savedatafolder=Z:\\home\\player\\Documents\\RIMU\\Instances\\Pack\\SaveData',
    '-logfile',
    'x.log',
  ]);
  assert.equal(spec.env.WINEPREFIX, path.posix.join('/home/player', '.wine'));

  const custom = buildLinuxLaunchSpec({
    cfg: { linuxRuntime: 'wine', linuxWinePrefix: '/tmp/prefix', linuxRuntimeCommand: 'wine-staging' },
    exePath: '/games/RimWorld/RimWorld.exe',
    launchArgs: [],
    libraries: [],
    home: '/home/player',
  });
  assert.equal(custom?.command, 'wine-staging');
  assert.equal(custom?.env.WINEPREFIX, '/tmp/prefix');
});

test('Proton launch uses the detected Proton and the compatdata folder', () => {
  const library = fakeSteamLibrary({ prefix: true, proton: ['Proton - Experimental', 'Proton 9.0'] });
  const prefix = path.join(library, 'steamapps', 'compatdata', '294100', 'pfx');
  assert.equal(
    findProtonCommand([library]),
    path.join(library, 'steamapps', 'common', 'Proton 9.0', 'proton')
  );
  const spec = buildLinuxLaunchSpec({
    cfg: { linuxRuntime: 'proton' },
    exePath: '/games/RimWorld/RimWorld.exe',
    launchArgs: ['-savedatafolder=/tmp/save'],
    libraries: [library],
    home: '/home/player',
  });
  assert.ok(spec);
  assert.equal(spec.command, path.join(library, 'steamapps', 'common', 'Proton 9.0', 'proton'));
  assert.deepEqual(spec.args, [
    'run',
    '/games/RimWorld/RimWorld.exe',
    '-savedatafolder=Z:\\tmp\\save',
  ]);
  assert.equal(spec.env.STEAM_COMPAT_DATA_PATH, path.dirname(prefix));
  assert.equal(spec.env.STEAM_COMPAT_CLIENT_INSTALL_PATH, library);
});

test('a Windows exe with the native Linux runtime gives a clear error', () => {
  assert.match(
    nativeRuntimeExeError({ linuxRuntime: 'native' }, '/games/RimWorld/RimWorld.exe', 'linux') ?? '',
    /Proton or Wine/
  );
  // A Linux build is fine, and Proton/Wine is the right answer for a .exe.
  assert.equal(
    nativeRuntimeExeError({ linuxRuntime: 'native' }, '/games/RimWorld/RimWorldLinux', 'linux'),
    null
  );
  assert.equal(
    nativeRuntimeExeError({ linuxRuntime: 'proton' }, '/games/RimWorld/RimWorld.exe', 'linux'),
    null
  );
  assert.equal(
    nativeRuntimeExeError({ linuxRuntime: 'wine' }, '/games/RimWorld/RimWorld.exe', 'linux'),
    null
  );
  // Windows starts its .exe directly.
  assert.equal(
    nativeRuntimeExeError({ linuxRuntime: 'native' }, 'C:\\Games\\RimWorld\\RimWorld.exe', 'win32'),
    null
  );
});

test('launch errors are clear and the native runtime starts the exe directly', () => {
  assert.equal(
    buildLinuxLaunchSpec({
      cfg: { linuxRuntime: 'native' },
      exePath: '/games/RimWorld/RimWorldLinux',
      launchArgs: [],
      libraries: [],
    }),
    null
  );
  assert.throws(
    () =>
      buildLinuxLaunchSpec({
        cfg: { linuxRuntime: 'proton' },
        exePath: '/games/RimWorld/RimWorldLinux',
        launchArgs: [],
        libraries: [],
      }),
    /Linux build/
  );
  assert.throws(
    () =>
      buildLinuxLaunchSpec({
        cfg: { linuxRuntime: 'proton' },
        exePath: '/games/RimWorld/RimWorld.exe',
        launchArgs: [],
        libraries: [fakeSteamLibrary()],
      }),
    /Proton was not found/
  );
  // A saved Proton script works even when no Proton folder is found.
  const library = fakeSteamLibrary({ prefix: true });
  const spec = buildLinuxLaunchSpec({
    cfg: { linuxRuntime: 'proton', linuxRuntimeCommand: '/opt/proton/proton' },
    exePath: '/games/RimWorld/RimWorld.exe',
    launchArgs: [],
    libraries: [library],
  });
  assert.equal(spec?.command, '/opt/proton/proton');
});

test('a Proton prefix outside Steam (like a third-party launcher) is used as saved', () => {
  const compatDir = tempDir();
  const prefix = path.join(compatDir, 'pfx');
  fs.mkdirSync(path.join(prefix, 'drive_c', 'users', 'steamuser', ...LOCAL_LOW), {
    recursive: true,
  });
  const spec = buildLinuxLaunchSpec({
    cfg: {
      linuxRuntime: 'proton',
      linuxProtonPrefix: prefix,
      linuxRuntimeCommand: '/opt/proton-cachyos/proton',
    },
    exePath: '/games/RimWorld/RimWorld.exe',
    launchArgs: ['-savedatafolder=/tmp/save'],
    libraries: [],
    home: '/home/player',
  });
  assert.ok(spec);
  assert.equal(spec.command, '/opt/proton-cachyos/proton');
  assert.deepEqual(spec.args.slice(0, 2), ['run', '/games/RimWorld/RimWorld.exe']);
  // Proton expects the folder that holds `pfx` as its compat data path.
  assert.equal(spec.env.STEAM_COMPAT_DATA_PATH, compatDir);
  assert.equal(
    gameDataDirForConfig({ linuxRuntime: 'proton', linuxProtonPrefix: prefix }, {
      platform: 'linux',
      home: '/home/player',
      libraries: [],
    }),
    path.join(prefix, 'drive_c', 'users', 'steamuser', ...LOCAL_LOW)
  );
});
