#!/usr/bin/env node
/**
 * The release audit.
 *
 * Run this before every release, before anything is committed or tagged. It
 * answers four questions and refuses to be quiet about any of them:
 *
 *   1. Do all the version fields agree?
 *   2. Is anything committed that should not be (build output, installers,
 *      local config, screenshots of a private profile)?
 *   3. Is there a secret in a tracked file?
 *   4. Is anything uncommitted or untracked that would be forgotten?
 *
 * It changes nothing. Exit code 1 means at least one check failed.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const failures = [];
const warnings = [];
const notes = [];

function fail(message) {
  failures.push(message);
}
function warn(message) {
  warnings.push(message);
}
function note(message) {
  notes.push(message);
}

function git(args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

function trackedFiles() {
  return git(['ls-files']).split('\n').filter(Boolean);
}

/* ------------------------------------------------------------- versions */

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = String(pkg.version ?? '');
const lock = JSON.parse(
  fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')
);

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  fail(`package.json version is not a plain x.y.z: ${JSON.stringify(version)}`);
}
if (lock.version !== version) {
  fail(`package-lock.json says ${lock.version}, package.json says ${version}`);
}
if (lock.packages?.['']?.version !== version) {
  fail(
    `package-lock.json packages[""].version says ${lock.packages?.['']?.version}, package.json says ${version}`
  );
}
note(`version ${version}`);

// Any file that hardcodes a version string is listed so it can be checked by
// hand: the app reads package.json, but docs and notes often repeat it.
const files = trackedFiles();
const textFiles = files.filter((file) => {
  if (!/\.(ts|tsx|js|mjs|json|md|html|yml|yaml|css)$/.test(file)) return false;
  if (file === 'package-lock.json') return false;
  try {
    return fs.statSync(path.join(root, file)).size < 1_000_000;
  } catch {
    return false;
  }
});

const versionHits = [];
for (const file of textFiles) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  if (text.includes(version)) versionHits.push(file);
}
if (versionHits.length > 0) {
  note(`files that mention ${version}: ${versionHits.join(', ')}`);
}

/* ------------------------------------------------------------- contents */

const forbidden = [
  [/^dist\//, 'build output (dist/)'],
  [/^dist-electron\//, 'build output (dist-electron/)'],
  [/^release\//, 'packaged installers (release/)'],
  [/^node_modules\//, 'dependencies'],
  [/^coverage\//, 'test coverage output'],
  [/^data\/config\.json$/, 'a local config, which may hold a token and paths'],
  [/(^|\/)\.env(\..*)?$/, 'an environment file'],
  [/^NOTES\.txt$/, 'a local notes file'],
  [/\.(exe|msi|dmg|AppImage|flatpak|zip|7z|rar|log|pem|p12|pfx)$/i, 'a build or secret artifact'],
  [/\.(db|sqlite|sqlite3)$/i, 'a local database'],
];
for (const file of files) {
  for (const [pattern, reason] of forbidden) {
    if (pattern.test(file)) fail(`tracked file that should not be there: ${file} (${reason})`);
  }
}

const MAX_TRACKED_BYTES = 2_000_000;
for (const file of files) {
  if (file.startsWith('docs/screenshots/')) continue;
  try {
    const size = fs.statSync(path.join(root, file)).size;
    if (size > MAX_TRACKED_BYTES) {
      warn(`${file} is ${(size / 1_000_000).toFixed(1)} MB in the repository`);
    }
  } catch {
    // A tracked file missing from disk is reported by git status below.
  }
}

const required = [
  'README.md',
  'LICENSE',
  'package.json',
  'package-lock.json',
  '.gitignore',
  'build/icon.ico',
  'build/icon.png',
];
for (const file of required) {
  if (!files.includes(file)) fail(`required file is not tracked: ${file}`);
}

/* -------------------------------------------------------------- secrets */

const secretPatterns = [
  [/ghp_[A-Za-z0-9]{20,}/, 'a GitHub personal access token'],
  [/github_pat_[A-Za-z0-9_]{20,}/, 'a GitHub fine-grained token'],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/, 'a Slack token'],
  [/sk-[A-Za-z0-9]{20,}/, 'an API key'],
  [/AKIA[0-9A-Z]{16}/, 'an AWS access key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
];
for (const file of textFiles) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  for (const [pattern, label] of secretPatterns) {
    if (pattern.test(text)) fail(`${file} looks like it contains ${label}`);
  }
  if (file !== 'data/communityRules.json' && /"githubToken"\s*:\s*"[^"]+"/.test(text)) {
    fail(`${file} contains a stored GitHub token`);
  }
}

/* ------------------------------------------------------------------ git */

const status = git(['status', '--porcelain']);
const untracked = status
  .split('\n')
  .filter((line) => line.startsWith('??'))
  .map((line) => line.slice(3).trim());
const changed = status
  .split('\n')
  .filter((line) => line && !line.startsWith('??'));

if (changed.length > 0) {
  warn(`${changed.length} tracked file(s) have uncommitted changes`);
}
if (untracked.length > 0) {
  warn(
    `${untracked.length} untracked path(s) — decide each one before releasing: ${untracked
      .slice(0, 8)
      .join(', ')}${untracked.length > 8 ? ', …' : ''}`
  );
}

let branch = '';
try {
  branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
  if (branch !== 'main' && branch !== 'master') {
    warn(`HEAD is on "${branch}", not the default branch`);
  }
} catch {
  warn('could not read the current branch');
}

let tags = [];
try {
  tags = git(['tag', '--list']).split('\n').filter(Boolean);
} catch {
  tags = [];
}
const tag = `v${version}`;
if (tags.includes(tag)) {
  fail(`tag ${tag} already exists; bump the version before releasing`);
} else {
  note(`tag ${tag} is free`);
}

const latestTag = tags
  .filter((name) => /^v\d+\.\d+\.\d+$/.test(name))
  .sort((a, b) => {
    const pa = a.slice(1).split('.').map(Number);
    const pb = b.slice(1).split('.').map(Number);
    for (let i = 0; i < 3; i += 1) {
      if (pa[i] !== pb[i]) return pa[i] - pb[i];
    }
    return 0;
  })
  .pop();
if (latestTag && latestTag !== tag) {
  note(`latest tag in the repository: ${latestTag}`);
}

try {
  const remote = git(['remote', 'get-url', 'origin']);
  note(`origin: ${remote}`);
} catch {
  fail('no origin remote is configured');
}

/* --------------------------------------------------------------- report */

console.log(`Release audit for ${version}\n`);
for (const line of notes) console.log(`  · ${line}`);
if (warnings.length > 0) {
  console.log('');
  for (const line of warnings) console.log(`  ! ${line}`);
}
if (failures.length > 0) {
  console.log('');
  for (const line of failures) console.log(`  x ${line}`);
}
console.log('');
console.log(
  failures.length > 0
    ? `${failures.length} problem(s) to fix before releasing.`
    : warnings.length > 0
      ? 'No blocking problems. Review the warnings above.'
      : 'All checks passed.'
);
process.exit(failures.length > 0 ? 1 : 0);
