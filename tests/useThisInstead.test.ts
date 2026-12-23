import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bundledReplacementRules,
  findReplacementSuggestions,
  normalizeReplacementRules,
  supportsGameLine,
  type ReplacementCandidateMod,
  type ReplacementRule,
} from '../electron/useThisInstead';

function mod(
  folder: string,
  extra: Partial<ReplacementCandidateMod> = {}
): ReplacementCandidateMod {
  return {
    folder,
    name: folder,
    packageId: `test.${folder.toLowerCase()}`,
    enabled: true,
    ...extra,
  };
}

function rule(extra: Partial<ReplacementRule> = {}): ReplacementRule {
  return {
    oldWorkshopId: '1000000001',
    oldName: 'Old Mod',
    oldAuthor: 'Old Author',
    oldPackageId: 'old.mod',
    newWorkshopId: '2000000002',
    newName: 'Old Mod (Continued)',
    newAuthor: 'New Author',
    newPackageId: 'new.mod',
    oldVersions: ['1.4', '1.5'],
    newVersions: ['1.6', '1.7'],
    ...extra,
  };
}

test('a Workshop mod is matched by its Workshop id', () => {
  const result = findReplacementSuggestions({
    mods: [mod('123', { workshopId: '1000000001', name: 'Old Mod' })],
    rules: [rule()],
    gameLine: '1.6.4109 rev435',
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].replacementName, 'Old Mod (Continued)');
  assert.equal(result[0].replacementWorkshopId, '2000000002');
  assert.equal(result[0].alreadyInstalled, false);
});

test('a numeric folder counts as the Workshop id when PublishedFileId is missing', () => {
  const result = findReplacementSuggestions({
    mods: [mod('1000000001', { packageId: 'whatever' })],
    rules: [rule()],
    gameLine: '1.6',
  });
  assert.equal(result.length, 1);
});

test('a version the replacement does not support is not suggested', () => {
  const result = findReplacementSuggestions({
    mods: [mod('123', { workshopId: '1000000001' })],
    rules: [rule()],
    gameLine: '1.5.4109 rev435',
  });
  assert.deepEqual(result, []);
});

test('a replacement already installed is flagged, not hidden', () => {
  const result = findReplacementSuggestions({
    mods: [
      mod('123', { workshopId: '1000000001', name: 'Old Mod' }),
      mod('456', {
        workshopId: '2000000002',
        packageId: 'new.mod',
        name: 'Old Mod (Continued)',
      }),
    ],
    rules: [rule()],
    gameLine: '1.6',
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].alreadyInstalled, true);
});

test('a local mod falls back to its packageId', () => {
  const result = findReplacementSuggestions({
    mods: [mod('Old Mod Local', { packageId: 'old.mod' })],
    rules: [rule()],
    gameLine: '1.6',
  });
  assert.equal(result.length, 1);
});

test('a shared packageId alone never matches a local mod', () => {
  const result = findReplacementSuggestions({
    mods: [mod('Therapy', { packageId: 'orion.therapy' })],
    rules: [
      rule({
        oldWorkshopId: '1076950211',
        oldPackageId: 'orion.therapy',
        newWorkshopId: '3509488682',
        newPackageId: 'orion.therapy',
        newName: 'Therapy (Continued)',
      }),
    ],
    gameLine: '1.6',
  });
  assert.deepEqual(result, []);
});

test('the replacement is never suggested as its own replacement', () => {
  const rules = [
    rule(),
    rule({
      oldWorkshopId: '2000000002',
      oldName: 'Old Mod (Continued)',
      oldPackageId: 'new.mod',
      newWorkshopId: '3000000003',
      newName: 'Old Mod (Revived)',
      newPackageId: 'revived.mod',
    }),
  ];
  const result = findReplacementSuggestions({
    mods: [mod('456', { workshopId: '2000000002', packageId: 'new.mod' })],
    rules,
    gameLine: '1.6',
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].replacementName, 'Old Mod (Revived)');
});

test('the same replacement is listed once per installed mod', () => {
  const duplicated = rule();
  const result = findReplacementSuggestions({
    mods: [mod('123', { workshopId: '1000000001' })],
    rules: [duplicated, { ...duplicated }],
    gameLine: '1.6',
  });
  assert.equal(result.length, 1);
});

test('active mods sort before switched-off mods', () => {
  const rules = [
    rule(),
    rule({
      oldWorkshopId: '1000000009',
      oldPackageId: 'another.mod',
      newWorkshopId: '2000000009',
      newName: 'Another Replacement',
    }),
  ];
  const result = findReplacementSuggestions({
    mods: [
      mod('a', { workshopId: '1000000001', enabled: false, name: 'A' }),
      mod('b', { workshopId: '1000000009', enabled: true, name: 'B' }),
    ],
    rules,
    gameLine: '1.6',
  });
  assert.deepEqual(
    result.map((entry) => entry.installedName),
    ['B', 'A']
  );
});

test('supportsGameLine tolerates missing or shorthand versions', () => {
  assert.equal(supportsGameLine([], '1.6.1'), true);
  assert.equal(supportsGameLine(['1.6', '1.7'], ''), true);
  assert.equal(supportsGameLine(['1.6'], '1.6.4109 rev435'), true);
  assert.equal(supportsGameLine(['1.6'], '1.5.4109 rev435'), false);
});

test('malformed rules are dropped instead of producing dead suggestions', () => {
  const rules = normalizeReplacementRules({
    rules: [
      null,
      { newName: '', newWorkshopId: '123456789' },
      { newName: 'No Reach', oldWorkshopId: '111111111' },
      { newName: 'Bad Id', newWorkshopId: 'not-a-number' },
      { newName: 'Good', oldWorkshopId: '111111111', newWorkshopId: '222222222' },
      { newName: 'Good', oldWorkshopId: '111111111', newWorkshopId: '222222222' },
    ],
  });
  assert.equal(rules.length, 1);
  assert.equal(rules[0].newName, 'Good');
});

test('the bundled replacement list loads and has usable entries', () => {
  const rules = bundledReplacementRules();
  assert.ok(rules.length > 1000, `expected a full list, got ${rules.length}`);
  for (const entry of rules) {
    assert.ok(entry.newName.length > 0);
    assert.ok(entry.newWorkshopId.length > 0);
  }
});
