import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dependencyFirstOrder,
  parseCollectionChildIds,
} from '../electron/workshop';

test('reads the member mods of a Workshop collection page', () => {
  const html = `
    <div class="workshopItemTitle">My collection</div>
    <div class="collectionItem">
      <div class="collectionItemDetails">
        <div class="workshopItemTitle">Harmony</div>
        <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=2009463077&searchtext=">Harmony</a>
      </div>
    </div>
    <div class="collectionItem">
      <div class="collectionItemDetails">
        <div class="workshopItemTitle">HugsLib</div>
        <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=818773962">HugsLib</a>
      </div>
    </div>
    <div class="workshopItemAuthor"><a href="https://steamcommunity.com/sharedfiles/filedetails/?id=999999999">Other</a></div>
  `;
  assert.deepEqual(parseCollectionChildIds(html), ['2009463077', '818773962']);
});

test('does not report links outside collection members', () => {
  const html = `
    <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=123456789">Required item</a>
    <div class="requiredItemsContainer"><a href="https://steamcommunity.com/sharedfiles/filedetails/?id=987654321">Dep</a></div>
  `;
  assert.deepEqual(parseCollectionChildIds(html), []);
});

test('a page with no members returns an empty list', () => {
  assert.deepEqual(parseCollectionChildIds(''), []);
  assert.deepEqual(parseCollectionChildIds('<html><body>not a collection</body></html>'), []);
});

test('collection members come after the dependencies they need', () => {
  const required = new Map<string, string[]>([
    ['member-a', ['harmony', 'hugs']],
    ['member-b', ['hugs', 'member-a']],
    ['harmony', []],
    ['hugs', ['harmony']],
  ]);
  assert.deepEqual(dependencyFirstOrder(['member-a', 'member-b'], required), [
    'harmony',
    'hugs',
    'member-a',
    'member-b',
  ]);
});

test('a dependency shared by several members is queued once', () => {
  const required = new Map<string, string[]>([
    ['a', ['shared']],
    ['b', ['shared']],
    ['shared', []],
  ]);
  assert.deepEqual(dependencyFirstOrder(['a', 'b'], required), [
    'shared',
    'a',
    'b',
  ]);
});

test('a cycle cannot hang the resolver', () => {
  const required = new Map<string, string[]>([
    ['a', ['b']],
    ['b', ['a']],
  ]);
  assert.deepEqual(dependencyFirstOrder(['a'], required), ['b', 'a']);
});

test('unknown dependencies are still queued as leaves', () => {
  const required = new Map<string, string[]>([['a', ['mystery']]]);
  assert.deepEqual(dependencyFirstOrder(['a'], required), ['mystery', 'a']);
});
