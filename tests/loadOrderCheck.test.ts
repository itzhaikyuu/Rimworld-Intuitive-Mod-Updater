import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkLoadOrder,
  gameLineFromVersion,
  type LoadOrderCheckMod,
} from '../electron/loadOrderCheck';
import { parseAboutXml } from '../electron/aboutParse';

function mod(
  packageId: string,
  extra: Partial<LoadOrderCheckMod> = {}
): LoadOrderCheckMod {
  return {
    packageId,
    name: packageId,
    folder: packageId,
    enabled: true,
    dependencies: [],
    supportedVersions: ['1.6'],
    ...extra,
  };
}

test('a dependency that is not installed is an error', () => {
  const result = checkLoadOrder({
    mods: [mod('a.mod', { dependencies: ['b.missing'] })],
    active: ['a.mod'],
    gameLine: '1.6.4109 rev435',
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].kind, 'missing-dependency');
  assert.equal(result[0].severity, 'error');
  assert.equal(result[0].packageId, 'a.mod');
  assert.match(result[0].detail, /b\.missing/);
});

test('an installed but switched-off dependency is an error', () => {
  const result = checkLoadOrder({
    mods: [mod('a.mod', { dependencies: ['b.mod'] }), mod('b.mod')],
    active: ['a.mod'],
    gameLine: '1.6.0',
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].kind, 'inactive-dependency');
  assert.match(result[0].detail, /switched off/);
});

test('an active dependency produces nothing', () => {
  const result = checkLoadOrder({
    mods: [mod('a.mod', { dependencies: ['b.mod'] }), mod('b.mod')],
    active: ['a.mod', 'b.mod'],
    gameLine: '1.6.0',
  });
  assert.deepEqual(result, []);
});

test('an incompatible pair is reported once, not once per direction', () => {
  const result = checkLoadOrder({
    mods: [
      mod('a.mod', { incompatibleWith: ['b.mod'] }),
      mod('b.mod', { incompatibleWith: ['a.mod'] }),
    ],
    active: ['a.mod', 'b.mod'],
    gameLine: '1.6.0',
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].kind, 'incompatible');
  assert.equal(result[0].packageId, 'a.mod');
  assert.match(result[0].detail, /a\.mod and b\.mod/);
});

test('a one-sided incompatibility still counts once', () => {
  const result = checkLoadOrder({
    mods: [mod('a.mod', { incompatibleWith: ['b.mod'] }), mod('b.mod')],
    active: ['a.mod', 'b.mod'],
    gameLine: '1.6.0',
  });
  assert.equal(result.filter((v) => v.kind === 'incompatible').length, 1);
});

test('an incompatible mod that is switched off is not reported', () => {
  const result = checkLoadOrder({
    mods: [mod('a.mod', { incompatibleWith: ['b.mod'] }), mod('b.mod')],
    active: ['a.mod'],
    gameLine: '1.6.0',
  });
  assert.deepEqual(result, []);
});

test('a mod that only declares 1.5 is flagged against 1.6.4109 rev435', () => {
  const result = checkLoadOrder({
    mods: [mod('a.mod', { supportedVersions: ['1.5'] })],
    active: ['a.mod'],
    gameLine: '1.6.4109 rev435',
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].kind, 'unsupported-version');
  assert.equal(result[0].severity, 'warning');
  assert.match(result[0].detail, /1\.6/);
});

test('an empty supportedVersions list is never flagged', () => {
  const result = checkLoadOrder({
    mods: [mod('a.mod', { supportedVersions: [] })],
    active: ['a.mod'],
    gameLine: '1.6.0',
  });
  assert.deepEqual(result, []);
});

test('a broken folder that is active warns without blocking the check', () => {
  const result = checkLoadOrder({
    mods: [
      mod('a.mod', {
        brokenReason: 'No About/About.xml — RimWorld will not load this folder.',
      }),
    ],
    active: ['a.mod'],
    gameLine: '1.6.0',
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].kind, 'missing-package-id');
  assert.equal(result[0].severity, 'warning');
});

test('violations are deduped and sorted errors first, then kind', () => {
  const result = checkLoadOrder({
    mods: [
      mod('b.mod', { supportedVersions: ['1.5'], dependencies: ['missing.one'] }),
      mod('a.mod', { dependencies: ['missing.one'] }),
    ],
    active: ['a.mod', 'b.mod'],
    gameLine: '1.6.0',
  });
  assert.ok(result.every((v, i) => i === 0 || result[i - 1].severity === 'error' || v.severity === 'warning'));
  const errors = result.filter((v) => v.severity === 'error');
  assert.deepEqual(
    errors.map((v) => v.packageId),
    ['a.mod', 'b.mod']
  );
  const keys = result.map((v) => `${v.kind}|${v.packageId}|${v.detail}`);
  assert.equal(new Set(keys).size, keys.length);
});

test('gameLineFromVersion keeps only the x.y prefix', () => {
  assert.equal(gameLineFromVersion('1.6.4109 rev435'), '1.6');
  assert.equal(gameLineFromVersion('1.5'), '1.5');
  assert.equal(gameLineFromVersion(''), '');
  assert.equal(gameLineFromVersion('nonsense'), '');
});

test('parseAboutXml exposes incompatibleWith, lowercased', () => {
  const parsed = parseAboutXml(
    `<ModMetaData>
      <packageId>me.mod</packageId>
      <name>Me</name>
      <incompatibleWith>
        <li>Other.Mod</li>
        <li>third.mod</li>
      </incompatibleWith>
    </ModMetaData>`,
    'Me'
  );
  assert.deepEqual(parsed.incompatibleWith, ['other.mod', 'third.mod']);
});

test('a one-sided incompatible declaration counts when its mod sorts last', () => {
  const result = checkLoadOrder({
    mods: [
      {
        packageId: 'a.sortsearly',
        name: 'Early',
        folder: 'Early',
        enabled: true,
      },
      {
        packageId: 'z.sortslate',
        name: 'Late',
        folder: 'Late',
        enabled: true,
        incompatibleWith: ['a.sortsearly'],
      },
    ],
    active: ['a.sortsearly', 'z.sortslate'],
  });
  const incompatible = result.filter((entry) => entry.kind === 'incompatible');
  assert.equal(incompatible.length, 1);
  assert.equal(incompatible[0].severity, 'error');
});
