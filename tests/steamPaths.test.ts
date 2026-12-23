import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import {
  getRimWorldGameCandidates,
  getSteamRootCandidates,
  parseSteamLibraryFolders,
} from '../electron/steamPaths';

test('parses quoted library paths from libraryfolders.vdf', () => {
  const vdf = `"libraryfolders"
{
  "0"
  {
    "path" "C:\\\\Program Files (x86)\\\\Steam"
  }
  "1"
  {
    "path" "D:\\\\SteamLibrary"
  }
}`;
  assert.deepEqual(parseSteamLibraryFolders(vdf), [
    'C:\\Program Files (x86)\\Steam',
    'D:\\SteamLibrary',
  ]);
});

test('Steam roots come from the environment, not fixed drive letters', () => {
  const roots = getSteamRootCandidates(
    'win32',
    {
      'ProgramFiles(x86)': 'E:\\Programs',
      ProgramFiles: 'E:\\Program Files',
    },
    'C:\\Users\\someone'
  );
  assert.deepEqual(roots, [
    path.normalize('E:\\Programs\\Steam'),
    path.normalize('E:\\Program Files\\Steam'),
  ]);
});

test('no steam roots are returned when the environment has none', () => {
  assert.deepEqual(getSteamRootCandidates('win32', {}, 'C:\\Users\\someone'), []);
  assert.deepEqual(
    getRimWorldGameCandidates('win32', {}, 'C:\\Users\\someone'),
    []
  );
});

test('Linux Steam roots cover native, Flatpak and Snap Steam', () => {
  const roots = getSteamRootCandidates('linux', {}, '/home/someone');
  assert.ok(roots.includes(path.join('/home/someone', '.local', 'share', 'Steam')));
  assert.ok(
    roots.includes(
      path.join(
        '/home/someone',
        '.var',
        'app',
        'com.valvesoftware.Steam',
        '.local',
        'share',
        'Steam'
      )
    )
  );
  assert.ok(
    roots.includes(
      path.join('/home/someone', 'snap', 'steam', 'common', '.local', 'share', 'Steam')
    )
  );
});

test('Linux game candidates use the user home directory', () => {
  const candidates = getRimWorldGameCandidates(
    'linux',
    {},
    '/home/someone'
  );
  assert.ok(
    candidates.includes(
      path.join(
        '/home/someone',
        '.local',
        'share',
        'Steam',
        'steamapps',
        'common',
        'RimWorld'
      )
    )
  );
});
