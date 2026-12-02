#!/usr/bin/env node
/**
 * Guards the translation files against drift.
 *
 * Reports, in order of severity:
 *   - keys used by `t('…')` that no locale defines (error)
 *   - locales missing keys or defining keys English does not have (error)
 *   - placeholder sets that differ from English (error)
 *   - keys defined but never referenced (warning)
 *
 * Run with `npm run i18n:check`. Exits non-zero only on errors.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const localeDir = path.join(root, 'src', 'i18n', 'locales');
const srcDir = path.join(root, 'src');

const flatten = (value, prefix = '') =>
  Object.entries(value).flatMap(([key, child]) => {
    const next = prefix ? `${prefix}.${key}` : key;
    return child && typeof child === 'object'
      ? flatten(child, next)
      : [[next, child]];
  });

const placeholders = (text) =>
  [...String(text).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',');

const locales = {};
for (const file of fs.readdirSync(localeDir).filter((f) => f.endsWith('.json'))) {
  const id = file.replace('.json', '');
  locales[id] = new Map(
    flatten(JSON.parse(fs.readFileSync(path.join(localeDir, file), 'utf8')))
  );
}

const english = locales.en;
if (!english) {
  console.error('src/i18n/locales/en.json is missing');
  process.exit(1);
}

const errors = [];
const warnings = [];

for (const [id, dict] of Object.entries(locales)) {
  if (id === 'en') continue;
  for (const key of english.keys()) {
    if (!dict.has(key)) errors.push(`${id}: missing key "${key}"`);
  }
  for (const key of dict.keys()) {
    if (!english.has(key)) errors.push(`${id}: key "${key}" is not in en.json`);
  }
  for (const [key, value] of dict) {
    const enValue = english.get(key);
    if (enValue === undefined) continue;
    if (placeholders(value) !== placeholders(enValue)) {
      errors.push(
        `${id}: "${key}" placeholders [${placeholders(value)}] differ from en [${placeholders(enValue)}]`
      );
    }
  }
}

const files = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'locales') walk(p);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(p);
    }
  }
})(path.join(srcDir, 'i18n').endsWith('i18n') ? srcDir : srcDir);

const used = new Map();
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  const relative = path.relative(root, file).replace(/\\/g, '/');
  for (const match of source.matchAll(/\bt\(\s*['"]([\w.]+)['"]/g)) {
    if (!used.has(match[1])) used.set(match[1], relative);
  }
  // Keys may also be held in data tables and passed to t() later, e.g.
  // `labelKey: 'appearance.style.classic.label'`.
  for (const match of source.matchAll(/['"]([a-z][\w]*(?:\.[\w]+)+)['"]/g)) {
    if (english.has(match[1]) && !used.has(match[1])) used.set(match[1], relative);
  }
}

const defines = key =>
  english.has(key) ||
  ['one', 'other', 'two', 'few', 'many', 'zero'].some(suffix =>
    english.has(`${key}_${suffix}`)
  );

for (const [key, file] of used) {
  const base = key.replace(/_(zero|one|two|few|many|other)$/, '');
  if (!defines(key) && !defines(base)) {
    errors.push(`used but undefined: "${key}" (${file})`);
  }
}

for (const key of english.keys()) {
  const base = key.replace(/_(zero|one|two|few|many|other)$/, '');
  if (!used.has(key) && !used.has(base)) warnings.push(`unused key "${key}"`);
}

for (const warning of warnings) console.warn(`warn  ${warning}`);
for (const error of errors) console.error(`error ${error}`);

console.log(
  `\n${english.size} keys, ${Object.keys(locales).length} locales, ` +
    `${used.size} referenced, ${errors.length} errors, ${warnings.length} warnings`
);

process.exit(errors.length > 0 ? 1 : 0);
