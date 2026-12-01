import test from 'node:test';
import assert from 'node:assert/strict';
import { extractWorkshopIdFromUrl } from '../electron/workshop';

test('extracts Workshop IDs from URLs and raw IDs', () => {
  assert.equal(extractWorkshopIdFromUrl('2009463077'), '2009463077');
  assert.equal(
    extractWorkshopIdFromUrl(
      'https://steamcommunity.com/sharedfiles/filedetails/?id=2009463077'
    ),
    '2009463077'
  );
  assert.equal(
    extractWorkshopIdFromUrl(
      'https://steamcommunity.com/workshop/filedetails/?id=2009463077&searchtext=core'
    ),
    '2009463077'
  );
  assert.equal(
    extractWorkshopIdFromUrl('https://example.com/page?foo=1&id=1234567'),
    '1234567'
  );
  assert.equal(extractWorkshopIdFromUrl('  2009463077  '), '2009463077');
});

test('rejects non-Workshop URLs and malformed IDs', () => {
  assert.equal(extractWorkshopIdFromUrl(''), null);
  assert.equal(extractWorkshopIdFromUrl('https://example.com/'), null);
  assert.equal(extractWorkshopIdFromUrl('https://steamcommunity.com/sharedfiles/filedetails/?id=abc'), null);
  assert.equal(extractWorkshopIdFromUrl('https://steamcommunity.com/sharedfiles/filedetails/?id=12'), null);
  assert.equal(
    extractWorkshopIdFromUrl('https://steamcommunity.com/sharedfiles/filedetails/?id=1234567890123'),
    null
  );
});
