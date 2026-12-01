import test from 'node:test';
import assert from 'node:assert/strict';
import { isRepoNotRecommended } from '../electron/collabFlags';

test('follows the live GitHub topic used by the Collaboration Project', () => {
  assert.equal(
    isRepoNotRecommended({ topics: ['fcp-not-recommended', 'rimworld-mod'] }),
    true
  );
  // Removing the topic clears the flag on the next refresh.
  assert.equal(isRepoNotRecommended({ topics: ['rimworld-mod'] }), false);
});

test('recognises generic flag topics', () => {
  assert.equal(isRepoNotRecommended({ topics: ['not-recommended'] }), true);
  assert.equal(isRepoNotRecommended({ topics: ['deprecated'] }), true);
  assert.equal(isRepoNotRecommended({ topics: ['fcp-deprecated'] }), true);
});

test('recognises archived repos and flagged descriptions', () => {
  assert.equal(isRepoNotRecommended({ archived: true }), true);
  assert.equal(isRepoNotRecommended({ description: 'Not recommended for use' }), true);
  assert.equal(isRepoNotRecommended({ description: 'This mod is deprecated' }), true);
  assert.equal(isRepoNotRecommended({ description: 'Archived version' }), true);
});

test('does not flag normal repos', () => {
  assert.equal(
    isRepoNotRecommended({
      description: 'FCP module for Fallout',
      archived: false,
      topics: ['rimworld-mod'],
    }),
    false
  );
  assert.equal(isRepoNotRecommended({}), false);
});
