import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildTranslationCoverage,
  gameLanguageForAppLanguage,
  languageLabel,
  normalizeLanguageFolder,
  scanModLanguageFolders,
  type TranslationModInput,
} from '../electron/translationFinder';

function mod(
  folder: string,
  extra: Partial<TranslationModInput> = {}
): TranslationModInput {
  return {
    folder,
    name: folder,
    packageId: `test.${folder.toLowerCase()}`,
    enabled: true,
    languages: [],
    ...extra,
  };
}

test('language folders are normalized against the known RimWorld list', () => {
  assert.equal(normalizeLanguageFolder('russian'), 'Russian');
  assert.equal(normalizeLanguageFolder('  CHINESESIMPLIFIED '), 'ChineseSimplified');
  assert.equal(normalizeLanguageFolder('Klingon'), 'Klingon');
  assert.equal(normalizeLanguageFolder(''), '');
});

test('language labels are human readable', () => {
  assert.equal(languageLabel('ChineseSimplified'), 'Chinese (Simplified)');
  assert.equal(languageLabel('russian'), 'Russian');
  assert.equal(languageLabel('Klingon'), 'Klingon');
});

test('the app language picks a starting game language', () => {
  assert.equal(gameLanguageForAppLanguage('de'), 'German');
  assert.equal(gameLanguageForAppLanguage('ja'), 'Japanese');
  assert.equal(gameLanguageForAppLanguage(undefined), 'English');
});

test('coverage counts mods that ship the chosen language', () => {
  const coverage = buildTranslationCoverage(
    [
      mod('Has', { languages: ['English', 'Russian'] }),
      mod('Missing', { languages: ['English'] }),
      mod('Silent', { languages: [] }),
    ],
    'russian'
  );
  assert.equal(coverage.total, 3);
  assert.equal(coverage.translated, 1);
  assert.deepEqual(
    coverage.rows.map((row) => [row.name, row.hasLanguage]),
    [
      ['Missing', false],
      ['Silent', false],
      ['Has', true],
    ]
  );
});

test('switched-off mods sort after active ones and Core/DLC are left out', () => {
  const coverage = buildTranslationCoverage(
    [
      mod('Off', { enabled: false }),
      mod('Core', { isCore: true }),
      mod('Royalty', { isDlc: true }),
      mod('On', { enabled: true }),
    ],
    'English'
  );
  assert.equal(coverage.total, 2);
  assert.deepEqual(
    coverage.rows.map((row) => row.name),
    ['On', 'Off']
  );
});

test('scanModLanguageFolders reads real language folders from disk', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rimu-lang-'));
  try {
    const modDir = path.join(root, 'SomeMod');
    fs.mkdirSync(path.join(modDir, 'Languages', 'Russian', 'Keyed'), { recursive: true });
    fs.writeFileSync(
      path.join(modDir, 'Languages', 'Russian', 'Keyed', 'SomeMod.xml'),
      '<LanguageData><Test>Привет</Test></LanguageData>'
    );
    // Empty folder: a translation template, not a translation.
    fs.mkdirSync(path.join(modDir, 'Languages', 'German', 'Keyed'), { recursive: true });
    // Non-language folder and a file at the root: ignored.
    fs.mkdirSync(path.join(modDir, 'Languages', 'Shared'), { recursive: true });
    fs.writeFileSync(path.join(modDir, 'Languages', 'README.txt'), 'notes');

    assert.deepEqual(await scanModLanguageFolders(modDir), ['Russian']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
