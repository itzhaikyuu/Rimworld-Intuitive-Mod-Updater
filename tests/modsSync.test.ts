import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { syncModsToGameFolder } from '../electron/modsSync';

function writeMod(root: string, folder: string, packageId: string): void {
  const aboutDir = path.join(root, folder, 'About');
  fs.mkdirSync(aboutDir, { recursive: true });
  fs.writeFileSync(
    path.join(aboutDir, 'About.xml'),
    `<?xml version="1.0"?><ModMetaData><name>${folder}</name><packageId>${packageId}</packageId></ModMetaData>`,
    'utf8'
  );
  fs.writeFileSync(path.join(root, folder, 'marker.txt'), folder, 'utf8');
}

function makeRoots() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-mods-sync-'));
  const source = path.join(base, 'instance', 'Mods');
  const game = path.join(base, 'game', 'Mods');
  fs.mkdirSync(source, { recursive: true });
  fs.mkdirSync(game, { recursive: true });
  return { base, source, game };
}

test('copies only mods missing from the game Mods folder', async () => {
  const { base, source, game } = makeRoots();
  try {
    writeMod(source, 'Alpha', 'author.alpha');
    writeMod(source, 'Beta', 'author.beta');
    writeMod(game, 'Alpha', 'author.alpha');
    fs.mkdirSync(path.join(source, 'not-a-mod'));

    const result = await syncModsToGameFolder({
      sourceModsFolder: source,
      gameModsFolder: game,
    });

    assert.equal(result.copied, 1);
    assert.equal(result.existed, 1);
    assert.equal(result.failed, 0);
    assert.ok(fs.existsSync(path.join(game, 'Beta', 'marker.txt')));
    assert.ok(fs.existsSync(path.join(game, 'Alpha', 'marker.txt')));
    assert.ok(!fs.existsSync(path.join(game, 'not-a-mod')));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('matches by packageId even when folder names differ', async () => {
  const { base, source, game } = makeRoots();
  try {
    writeMod(source, 'Readable Name', 'author.same');
    writeMod(game, '2512345678', 'author.same');

    const result = await syncModsToGameFolder({
      sourceModsFolder: source,
      gameModsFolder: game,
    });

    assert.equal(result.copied, 0);
    assert.equal(result.existed, 1);
    assert.ok(!fs.existsSync(path.join(game, 'Readable Name')));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('is idempotent and never overwrites existing folders', async () => {
  const { base, source, game } = makeRoots();
  try {
    writeMod(source, 'Alpha', 'author.alpha');
    fs.mkdirSync(path.join(game, 'Alpha'), { recursive: true });
    fs.writeFileSync(path.join(game, 'Alpha', 'keep.txt'), 'local', 'utf8');

    const first = await syncModsToGameFolder({
      sourceModsFolder: source,
      gameModsFolder: game,
    });
    const second = await syncModsToGameFolder({
      sourceModsFolder: source,
      gameModsFolder: game,
    });

    assert.equal(first.copied, 0);
    assert.equal(second.copied, 0);
    assert.equal(fs.readFileSync(path.join(game, 'Alpha', 'keep.txt'), 'utf8'), 'local');
    assert.ok(!fs.existsSync(path.join(game, 'Alpha', 'marker.txt')));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('never moves or removes mods that are not in the instance', async () => {
  const { base, source, game } = makeRoots();
  try {
    writeMod(source, 'Kept', 'author.kept');
    writeMod(game, 'Kept', 'author.kept');
    writeMod(game, 'User Installed', 'author.user');

    const result = await syncModsToGameFolder({
      sourceModsFolder: source,
      gameModsFolder: game,
    });

    assert.equal(result.copied, 0);
    assert.equal(result.failed, 0);
    assert.ok(fs.existsSync(path.join(game, 'User Installed', 'marker.txt')));
    assert.deepEqual(fs.readdirSync(path.join(base, 'game')).sort(), ['Mods']);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('reports progress and creates the game Mods folder when absent', async () => {
  const { base, source } = makeRoots();
  const game = path.join(base, 'game', 'Missing Mods');
  try {
    writeMod(source, 'Alpha', 'author.alpha');
    const phases: string[] = [];

    const result = await syncModsToGameFolder({
      sourceModsFolder: source,
      gameModsFolder: game,
      onProgress: (event) => phases.push(event.phase),
    });

    assert.equal(result.copied, 1);
    assert.deepEqual(phases, ['scanning', 'copying', 'done']);
    assert.ok(fs.existsSync(path.join(game, 'Alpha', 'About', 'About.xml')));
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
