import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAboutXml } from '../electron/aboutParse';

const achtungStyle = `<?xml version="1.0" encoding="utf-8"?>
<ModMetaData>
  <name>Achtung!</name>
  <author>Andreas Pardeike</author>
  <supportedVersions>
    <li>1.6</li>
    <li>1.7</li>
  </supportedVersions>
  <modDependencies>
    <li>
      <packageId>brrainz.harmony</packageId>
      <displayName>Harmony</displayName>
      <steamWorkshopUrl>steam://url/CommunityFilePage/2009463077</steamWorkshopUrl>
    </li>
    <li>
      <packageId>unlimitedhugs.hugslib</packageId>
      <displayName>HugsLib</displayName>
      <steamWorkshopUrl>steam://url/CommunityFilePage/818773962</steamWorkshopUrl>
    </li>
  </modDependencies>
  <loadAfter>
    <li>rwmt.multiplayer</li>
  </loadAfter>
  <packageId>brrainz.achtung</packageId>
  <modVersion>4.1.15</modVersion>
  <description>Command your colonists like a boss!</description>
</ModMetaData>`;

test('packageId is the mod root tag, not a dependency packageId', () => {
  const parsed = parseAboutXml(achtungStyle, 'Achtung!');
  assert.equal(parsed.packageId, 'brrainz.achtung');
  assert.equal(parsed.name, 'Achtung!');
  assert.equal(parsed.version, '4.1.15');
});

test('dependency packageIds are still collected', () => {
  const parsed = parseAboutXml(achtungStyle, 'Achtung!');
  assert.deepEqual(
    parsed.dependencies.map((dep) => dep.packageId),
    ['brrainz.harmony', 'unlimitedhugs.hugslib']
  );
  assert.equal(parsed.dependencies[0].displayName, 'Harmony');
  assert.deepEqual(parsed.supportedVersions, ['1.6', '1.7']);
});

test('by-version dependency blocks do not override the root packageId', () => {
  const xml = `<ModMetaData>
  <name>Royal Variant</name>
  <modDependenciesByVersion>
    <li>
      <packageId>ludeon.rimworld.royalty</packageId>
      <displayName>Royalty</displayName>
    </li>
  </modDependenciesByVersion>
  <packageId>someone.royalvariant</packageId>
</ModMetaData>`;
  const parsed = parseAboutXml(xml, 'Royal Variant');
  assert.equal(parsed.packageId, 'someone.royalvariant');
  assert.equal(parsed.dependencies[0].packageId, 'ludeon.rimworld.royalty');
});

test('commented-out tags are ignored', () => {
  const xml = `<ModMetaData>
  <!-- <packageId>wrong.legacy</packageId> -->
  <name>Commented</name>
  <packageId>right.current</packageId>
</ModMetaData>`;
  assert.equal(parseAboutXml(xml, 'Commented').packageId, 'right.current');
});

test('missing packageId falls back to the folder name', () => {
  const parsed = parseAboutXml('<ModMetaData><name>No Id</name></ModMetaData>', 'My Mod!');
  assert.equal(parsed.packageId, 'local.mymod');
});
