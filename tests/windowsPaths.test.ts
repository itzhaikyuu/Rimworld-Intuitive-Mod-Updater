import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  isWindowsStylePath,
  mapWindowsGameExeToLinux,
  remapWindowsPathToLinux,
  rimWorldDataDirForPlatform,
  sanitizeWindowsPathFields,
  type LinuxPathContext,
} from '../electron/windowsPaths';
import { gameCachePaths } from '../electron/textureOptimizer';

const ctx: LinuxPathContext = {
  home: '/home/player',
  documentsDir: '/home/player/Documents',
  userDataDir: '/home/player/.config/RIMU',
  gameFolder: '/home/player/.local/share/Steam/steamapps/common/RimWorld',
  saveDataDir:
    '/home/player/.config/unity3d/Ludeon Studios/RimWorld by Ludeon Studios',
};

test('recognises Windows paths and ignores Linux ones', () => {
  assert.equal(isWindowsStylePath('C:\\Users\\Alex\\Documents'), true);
  assert.equal(isWindowsStylePath('D:/SteamLibrary/steamapps'), true);
  assert.equal(isWindowsStylePath('\\\\server\\share\\file'), true);
  assert.equal(isWindowsStylePath('/home/player/Documents'), false);
  assert.equal(isWindowsStylePath('Documents/RIMU'), false);
  assert.equal(isWindowsStylePath(''), false);
  assert.equal(isWindowsStylePath('C:'), true);
});

test('Documents\\RIMU maps to ~/Documents/RIMU', () => {
  assert.equal(
    remapWindowsPathToLinux(
      'C:\\Users\\Alex\\Documents\\RIMU\\Instances\\Pack\\Mods',
      ctx
    ),
    '/home/player/Documents/RIMU/Instances/Pack/Mods'
  );
  assert.equal(
    remapWindowsPathToLinux(
      'C:\\Users\\Alex\\Documents\\RIMU\\Instances\\instances.json',
      ctx
    ),
    '/home/player/Documents/RIMU/Instances/instances.json'
  );
});

test('the old Documents folder name maps to RIMU', () => {
  assert.equal(
    remapWindowsPathToLinux(
      'C:\\Users\\Alex\\Documents\\RimWorld Mod Updater\\Instances\\Pack',
      ctx
    ),
    '/home/player/Documents/RIMU/Instances/Pack'
  );
});

test('AppData\\Roaming\\RIMU maps to the Linux settings folder', () => {
  assert.equal(
    remapWindowsPathToLinux('C:\\Users\\Alex\\AppData\\Roaming\\RIMU\\config.json', ctx),
    '/home/player/.config/RIMU/config.json'
  );
  assert.equal(
    remapWindowsPathToLinux(
      'C:\\Users\\Alex\\AppData\\Roaming\\rimworld-mod-updater\\config.json',
      ctx
    ),
    '/home/player/.config/RIMU/config.json'
  );
});

test('RimWorld save data maps to the Linux Unity folder', () => {
  assert.equal(
    remapWindowsPathToLinux(
      'C:\\Users\\Alex\\AppData\\LocalLow\\Ludeon Studios\\RimWorld by Ludeon Studios\\Config\\ModsConfig.xml',
      ctx
    ),
    '/home/player/.config/unity3d/Ludeon Studios/RimWorld by Ludeon Studios/Config/ModsConfig.xml'
  );
});

test('Steam RimWorld paths map to the game found on this PC', () => {
  assert.equal(
    remapWindowsPathToLinux(
      'C:\\Program Files (x86)\\Steam\\steamapps\\common\\RimWorld\\Mods',
      ctx
    ),
    '/home/player/.local/share/Steam/steamapps/common/RimWorld/Mods'
  );
  assert.equal(
    remapWindowsPathToLinux(
      'D:\\SteamLibrary\\steamapps\\common\\RimWorld\\Mods',
      ctx
    ),
    '/home/player/.local/share/Steam/steamapps/common/RimWorld/Mods'
  );
  // No game on this PC: the path is left alone instead of pointing nowhere.
  assert.equal(
    remapWindowsPathToLinux(
      'C:\\Program Files (x86)\\Steam\\steamapps\\common\\RimWorld\\Mods',
      { ...ctx, gameFolder: '' }
    ),
    null
  );
});

test('the Windows game executable maps to the Linux executable', () => {
  assert.equal(
    mapWindowsGameExeToLinux(
      'C:\\Program Files (x86)\\Steam\\steamapps\\common\\RimWorld\\RimWorldWin64.exe',
      ctx
    ),
    '/home/player/.local/share/Steam/steamapps/common/RimWorld/RimWorldLinux'
  );
});

test('non-Windows and unknown system paths are left alone', () => {
  assert.equal(remapWindowsPathToLinux('/home/player/Documents/RIMU', ctx), null);
  assert.equal(
    remapWindowsPathToLinux('C:\\Windows\\System32\\drivers', ctx),
    null
  );
  assert.equal(remapWindowsPathToLinux('C:\\', ctx), null);
  assert.equal(remapWindowsPathToLinux('', ctx), null);
});

test('an instance on another Windows drive maps under the Linux instances folder', () => {
  const withInstances = {
    ...ctx,
    instancesFolder: '/home/player/Documents/RIMU/Instances',
  };
  assert.equal(
    remapWindowsPathToLinux('D:\\RIMU\\Instances\\Pack\\Mods', withInstances),
    '/home/player/Documents/RIMU/Instances/Pack/Mods'
  );
});

test('RimWorld data folders match the platform', () => {
  assert.equal(
    rimWorldDataDirForPlatform('/home/player', 'linux'),
    '/home/player/.config/unity3d/Ludeon Studios/RimWorld by Ludeon Studios'
  );
  assert.equal(
    rimWorldDataDirForPlatform('C:\\Users\\Alex', 'win32'),
    path.win32.join(
      'C:\\Users\\Alex',
      'AppData',
      'LocalLow',
      'Ludeon Studios',
      'RimWorld by Ludeon Studios'
    )
  );
  assert.equal(
    rimWorldDataDirForPlatform('/Users/alex', 'darwin'),
    '/Users/alex/Library/Application Support/RimWorld'
  );
});

test('Windows paths never survive on Linux: mapped or reset to the default', () => {
  const defaults = {
    modsFolderPath: '/home/player/default/Mods',
    modsConfigPath: '',
    rimWorldExePath: '',
    steamCmdPath: '',
    instancesFolder: '/home/player/Documents/RIMU/Instances',
  };
  const saved = {
    modsFolderPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\RimWorld\\Mods',
    modsConfigPath: 'D:\\Odd\\ModsConfig.xml',
    // A repack on another drive has no Linux match: fall back to the default.
    rimWorldExePath: 'C:\\Games\\AnkerGames\\RimWorld-261\\RimWorld.exe',
    steamCmdPath: 'C:\\Users\\Alex\\AppData\\Roaming\\RIMU\\steamcmd\\steamcmd.exe',
    instancesFolder: 'C:\\Users\\Alex\\Documents\\RIMU\\Instances',
  };

  const { fields, changed } = sanitizeWindowsPathFields(saved, ctx, defaults, 'linux');
  assert.equal(changed, 5);
  assert.equal(
    fields.modsFolderPath,
    '/home/player/.local/share/Steam/steamapps/common/RimWorld/Mods'
  );
  assert.equal(fields.modsConfigPath, '');
  assert.equal(fields.rimWorldExePath, '');
  assert.equal(fields.steamCmdPath, '');
  assert.equal(fields.instancesFolder, '/home/player/Documents/RIMU/Instances');
  for (const value of Object.values(fields)) {
    assert.equal(isWindowsStylePath(value), false, value);
  }
});

test('on Windows saved paths are left exactly as they are', () => {
  const saved = {
    modsFolderPath: 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\RimWorld\\Mods',
    modsConfigPath: '',
    rimWorldExePath: 'C:\\Games\\RimWorld.exe',
    steamCmdPath: '',
    instancesFolder: 'C:\\Users\\Alex\\Documents\\RIMU\\Instances',
  };
  const result = sanitizeWindowsPathFields(saved, ctx, saved, 'win32');
  assert.equal(result.changed, 0);
  assert.deepEqual(result.fields, saved);
});

test('game cache folders follow the platform RimWorld uses', () => {
  assert.equal(
    gameCachePaths('/home/player', 'linux').texture,
    '/home/player/.config/unity3d/Ludeon Studios/RimWorld by Ludeon Studios/TextureCache'
  );
  assert.equal(
    gameCachePaths('/home/player', 'linux').shader,
    '/home/player/.config/unity3d/Ludeon Studios/RimWorld by Ludeon Studios/ShaderCache'
  );
  assert.equal(
    gameCachePaths('C:\\Users\\Alex', 'win32').texture,
    path.win32.join(
      'C:\\Users\\Alex',
      'AppData',
      'LocalLow',
      'Ludeon Studios',
      'RimWorld by Ludeon Studios',
      'TextureCache'
    )
  );
  assert.equal(
    gameCachePaths('/Users/alex', 'darwin').shader,
    '/Users/alex/Library/Application Support/RimWorld/ShaderCache'
  );
});
