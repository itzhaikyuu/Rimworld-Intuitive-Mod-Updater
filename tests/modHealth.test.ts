import test from 'node:test';
import assert from 'node:assert/strict';
import { brokenModReason } from '../electron/modHealth';
import { parseAboutXml } from '../electron/aboutParse';

test('flags a folder with no About/About.xml', () => {
  const reason = brokenModReason({
    hasAboutXml: false,
    declaresPackageId: false,
  });
  assert.match(reason, /About\/About\.xml/);
});

test('flags an About.xml without a packageId', () => {
  const reason = brokenModReason({
    hasAboutXml: true,
    declaresPackageId: false,
  });
  assert.match(reason, /packageId/);
});

test('a loadable mod has no reason', () => {
  assert.equal(
    brokenModReason({ hasAboutXml: true, declaresPackageId: true }),
    ''
  );
});

test('parseAboutXml reports whether packageId was declared', () => {
  const declared = parseAboutXml(
    '<ModMetaData><name>Mod</name><packageId>author.mod</packageId></ModMetaData>',
    'Mod'
  );
  assert.equal(declared.declaresPackageId, true);

  const missing = parseAboutXml('<ModMetaData><name>Mod</name></ModMetaData>', 'Mod');
  assert.equal(missing.declaresPackageId, false);
  // The fallback id is still produced, so the rest of RIMU keeps working.
  assert.equal(missing.packageId, 'local.mod');
});
