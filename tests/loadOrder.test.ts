import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeLoadOrder,
  parseAboutOrderRules,
  replaceActiveModsInXml,
  type AboutOrderRules,
  type ExternalSortRules,
} from '../electron/loadOrder';

function mod(
  packageId: string,
  name: string,
  extra: Partial<AboutOrderRules> = {}
): AboutOrderRules {
  return {
    packageId,
    name,
    loadAfter: [],
    loadBefore: [],
    dependencies: [],
    ...extra,
  };
}

const EXTERNAL = new Map<string, ExternalSortRules>([
  [
    'top.mod',
    { loadAfter: [], loadBefore: [], loadFirst: true, loadLast: false },
  ],
  [
    'bottom.mod',
    { loadAfter: [], loadBefore: [], loadFirst: false, loadLast: true },
  ],
]);

test('About rules read base tags, versioned overrides and force tags', () => {
  const xml = `<ModMetaData>
    <packageId>Test.Mod</packageId>
    <name>Test Mod</name>
    <loadAfter><li>Base.A</li></loadAfter>
    <loadAfterByVersion><v1.6><li>Version.A</li></v1.6></loadAfterByVersion>
    <forceLoadAfter><li>Force.A</li></forceLoadAfter>
    <loadBefore><li>Later.B</li></loadBefore>
    <modDependencies>
      <li><packageId>Dep.C</packageId><displayName>Dep</displayName></li>
    </modDependencies>
  </ModMetaData>`;

  const rules = parseAboutOrderRules(xml, 'fallback', {
    gameVersion: '1.6.1234',
    preferVersioned: true,
  });
  assert.equal(rules.packageId, 'test.mod');
  assert.equal(rules.name, 'Test Mod');
  assert.deepEqual(rules.loadAfter, ['version.a', 'force.a']);
  assert.deepEqual(rules.loadBefore, ['later.b']);
  assert.deepEqual(rules.dependencies, ['dep.c']);

  const baseOnly = parseAboutOrderRules(xml, 'fallback', {
    gameVersion: '1.6.1234',
    preferVersioned: false,
  });
  assert.deepEqual(baseOnly.loadAfter, ['base.a', 'force.a']);
});

test('sorting matches RimSort tiers, topology and alphabetical levels', () => {
  const mods: AboutOrderRules[] = [
    mod('a.dep', 'A Dep'),
    mod('b.mod', 'B Mod', { loadAfter: ['a.dep'] }),
    mod('z.alpha', 'Alpha'),
    mod('top.mod', 'Top'),
    mod('bottom.mod', 'Bottom'),
    mod('brrainz.harmony', 'Harmony', { loadBefore: ['ludeon.rimworld'] }),
  ];

  const result = computeLoadOrder(
    [
      'ludeon.rimworld',
      'brrainz.harmony',
      'a.dep',
      'b.mod',
      'z.alpha',
      'top.mod',
      'bottom.mod',
    ],
    mods,
    { externalRules: EXTERNAL, gameVersion: '1.6.1234' }
  );

  assert.deepEqual(result.unplaced, []);
  assert.deepEqual(result.order, [
    'brrainz.harmony',
    'ludeon.rimworld',
    'top.mod',
    'a.dep',
    'z.alpha',
    'b.mod',
    'bottom.mod',
  ]);
});

test('active ids without local metadata are kept at the end', () => {
  const result = computeLoadOrder(
    ['imgone.unknown', 'z.alpha', 'top.mod'],
    [mod('z.alpha', 'Alpha'), mod('top.mod', 'Top')],
    { externalRules: EXTERNAL }
  );
  assert.deepEqual(result.unplaced, ['imgone.unknown']);
  assert.equal(result.order[result.order.length - 1], 'imgone.unknown');
  assert.equal(result.warnings.length, 1);
});

test('circular rules are reported instead of writing a partial order', () => {
  const mods = [
    mod('a.one', 'One', { loadAfter: ['b.two'] }),
    mod('b.two', 'Two', { loadAfter: ['a.one'] }),
  ];
  assert.throws(
    () => computeLoadOrder(['a.one', 'b.two'], mods, {}),
    /Circular load-order rules/
  );
});

test('writing the sorted list keeps the rest of ModsConfig.xml', () => {
  const xml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<ModsConfigData>',
    '  <version>1.6.1234 rev1</version>',
    '  <activeMods>',
    '    <li>ludeon.rimworld</li>',
    '    <li>z.alpha</li>',
    '  </activeMods>',
    '  <knownExpansions>',
    '    <li>ludeon.rimworld.royalty</li>',
    '  </knownExpansions>',
    '</ModsConfigData>',
    '',
  ].join('\r\n');

  const next = replaceActiveModsInXml(xml, ['z.alpha', 'ludeon.rimworld']);
  assert.ok(next.includes('<version>1.6.1234 rev1</version>'));
  assert.ok(
    next.includes(
      '<knownExpansions>\r\n    <li>ludeon.rimworld.royalty</li>\r\n  </knownExpansions>'
    )
  );
  const block = next.match(/<activeMods>([\s\S]*?)<\/activeMods>/)?.[1] ?? '';
  assert.ok(
    block.indexOf('z.alpha') < block.indexOf('ludeon.rimworld'),
    'sorted order is written as given'
  );
  assert.equal((next.match(/<li>z\.alpha<\/li>/g) ?? []).length, 1);
});
