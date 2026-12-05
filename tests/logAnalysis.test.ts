import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeLog,
  classifyLogLine,
  isErrorLine,
  isWarningLine,
  normalizeLogLine,
  summarize,
  type LogModRef,
} from '../src/utils/logAnalysis';

const mods: LogModRef[] = [
  { packageId: 'someone.somemod', folder: 'SomeMod', name: 'Some Mod' },
  { packageId: 'foo.bar', folder: 'FooMod', name: 'Foo Mod' },
];

/** Filler that must never be classified as a problem. */
function filler(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `Tick ${index + 1}: pawn moved`);
}

test('repeated XML error far apart collapses into one issue with a count', () => {
  const lines = [
    ...filler(30),
    'XML error: Could not load ThingDef named Bar',
    ...filler(40),
    'XML error: Could not load ThingDef named Bar',
    ...filler(40),
    'XML error: Could not load ThingDef named Bar',
    ...filler(5),
  ];

  const report = analyzeLog(lines, mods);

  assert.equal(report.errors.length, 1);
  assert.equal(report.warnings.length, 0);
  assert.equal(report.errors[0].count, 3);
  assert.equal(report.errors[0].kind, 'xml-error');
  assert.equal(report.errors[0].firstLine, 31);
  assert.equal(report.errors[0].lastLine, 1 + 30 + 40 + 1 + 40 + 1);
  assert.equal(report.counts.errorLines, 3);
  assert.equal(report.counts.issues, 1);
});

test('a stack trace attributes the exception to the mod on its path', () => {
  const lines = [
    'Exception ticking Colonist12: System.NullReferenceException: Object reference not set to an instance of an object',
    '  at SomeMod.Patches.PawnTickPatch.Postfix (Verse.Pawn __instance) [0x00012] in C:/RimWorld/Mods/SomeMod/Assemblies/SomeMod.dll:0',
    '  at (wrapper dynamic-method) Verse.Pawn.Verse.Pawn.Tick_Patch2(Verse.Pawn)',
    '  at Verse.TickList.Tick () [0x00111] in C:/buildslave/unity/build/Modules/Tick.cs:42',
    '(Filename: C:/buildslave/workspace/rimworld/Assets/Modules/Tick.cs Line: 42)',
  ];

  const report = analyzeLog(lines, mods);

  assert.equal(report.errors.length, 1);
  assert.equal(report.errors[0].kind, 'reflection');
  assert.equal(report.errors[0].mods[0]?.packageId, 'someone.somemod');
  assert.equal(report.counts.errorLines, 1);
});

test('a log of only info lines reports nothing', () => {
  const report = analyzeLog(filler(200), mods);

  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.warnings, []);
  assert.equal(report.counts.errorLines, 0);
  assert.equal(report.counts.warningLines, 0);
  assert.equal(report.counts.issues, 0);
});

test('identical messages with different quoted names and whitespace merge', () => {
  const lines = [
    '  Could not resolve cross-reference to "Thing_1"  ',
    'Could not resolve cross-reference to "Thing_2"',
    ...filler(40),
    'Could not resolve cross-reference to "Thing_3"',
  ];

  const report = analyzeLog(lines, mods);

  assert.equal(report.errors.length + report.warnings.length, 1);
  const issue = [...report.errors, ...report.warnings][0];
  assert.equal(issue.count, 3);
  assert.equal(issue.kind, 'missing-def');
  assert.equal(issue.message, 'Could not resolve cross-reference to "Thing_1"');
});

test('a texture failure is attributed through the packageId and classified', () => {
  const lines = [
    'Failed to load texture at FooMod/Textures/Things/Foo.png: file not found (foo.bar)',
  ];

  const report = analyzeLog(lines, mods);

  assert.equal(report.errors.length, 1);
  assert.equal(report.errors[0].kind, 'texture-audio');
  assert.equal(report.errors[0].mods[0]?.packageId, 'foo.bar');
});

test('warnings are separated from errors and short names are not attributed', () => {
  const lines = [
    'Warning: Unknown def Thing_9 referenced by Some Mod',
    'Exception in Harmony patch FooMod.Patch: NullReferenceException',
  ];
  const shortNames: LogModRef[] = [{ packageId: 'x.core', folder: 'Core', name: 'Core' }];

  const report = analyzeLog(lines, shortNames);

  assert.equal(report.warnings.length, 1);
  assert.equal(report.warnings[0].kind, 'missing-def');
  assert.equal(report.errors.length, 1);
  assert.equal(report.errors[0].kind, 'harmony');
  assert.equal(report.errors[0].mods.length, 0);
  assert.deepEqual(report.counts, { errorLines: 1, warningLines: 1, issues: 2 });
});

test('normalization strips noise but keeps the message readable', () => {
  assert.equal(
    normalizeLogLine(
      '[12:34:56] ERROR: Could not find "Bar" [Ref 1A2B] (Filename: C:/a/b.cs Line: 12) x3'
    ),
    'error: could not find "..." [ref]'
  );
  assert.equal(
    normalizeLogLine('   XML error:  bad   tag  '),
    'xml error: bad tag'
  );
});

test('line classification helpers stay narrow', () => {
  assert.equal(isErrorLine('Exception in patch'), true);
  assert.equal(isErrorLine('Loading 12 mods'), false);
  assert.equal(isWarningLine('Could not find def'), true);
  assert.equal(isWarningLine('Exception in patch'), false);
  assert.equal(classifyLogLine('Parse error in About.xml'), 'xml-error');
});

test('summarize names counts, top issues and mods', () => {
  const report = analyzeLog(
    [
      'Exception in FooMod assembly: NullReferenceException',
      'Exception in FooMod assembly: NullReferenceException',
      'Warning: missing texture FooMod/Textures/a.png',
    ],
    mods
  );

  const text = summarize(report);

  assert.match(text, /RIMU log summary/);
  assert.match(text, /2 error lines/);
  assert.match(text, /1 warning line/);
  assert.match(text, /\[reflection\] x2/);
  assert.match(text, /Foo Mod \(foo\.bar\)/);
});
