import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOOKMARKS_STORAGE_KEY,
  isBookmarked,
  loadBookmarks,
  saveBookmarks,
  toggleBookmark,
} from '../src/utils/bookmarks';

test('toggleBookmark adds a trimmed entry and removes it again', () => {
  const added = toggleBookmark([], {
    url: '  https://steamcommunity.com/sharedfiles/filedetails/?id=123  ',
    title: '  Cool Mod  ',
  });
  assert.equal(added.length, 1);
  assert.equal(added[0].title, 'Cool Mod');
  assert.equal(isBookmarked(added, 'https://steamcommunity.com/sharedfiles/filedetails/?id=123'), true);

  const removed = toggleBookmark(added, {
    url: 'https://steamcommunity.com/sharedfiles/filedetails/?id=123',
    title: 'Cool Mod',
  });
  assert.deepEqual(removed, []);
});

test('bookmark comparison ignores a trailing slash and case', () => {
  const list = toggleBookmark([], { url: 'https://Example.com/Mod/', title: 'Mod' });
  assert.equal(isBookmarked(list, 'https://example.com/mod'), true);
  assert.equal(toggleBookmark(list, { url: 'https://EXAMPLE.com/Mod', title: '' }).length, 0);
});

test('a page without a URL does not create a bookmark', () => {
  assert.deepEqual(toggleBookmark([], { url: '   ', title: 'Nothing' }), []);
  assert.equal(isBookmarked([], ''), false);
});

test('bookmarks round-trip through storage and malformed data is ignored', () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  } as unknown as Storage;

  const list = [{ url: 'https://example.com/', title: 'Example' }];
  saveBookmarks(list, storage);
  assert.deepEqual(loadBookmarks(storage), list);

  store.set(BOOKMARKS_STORAGE_KEY, JSON.stringify([{ url: 1 }, null, { url: 'ftp://x', title: 'y' }]));
  assert.deepEqual(loadBookmarks(storage), []);

  store.set(BOOKMARKS_STORAGE_KEY, 'not json');
  assert.deepEqual(loadBookmarks(storage), []);
});
