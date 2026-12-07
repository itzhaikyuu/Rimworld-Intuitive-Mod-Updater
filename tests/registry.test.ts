import assert from 'node:assert/strict';
import test from 'node:test';
import {
  gistRawLatestUrl,
  issueForGist,
  issueSubmitUrl,
  normalizeRepoSlug,
  reactionContent,
  registryIndexUrl,
  registryIssueApiUrl,
  registryIssueUrl,
  registryPackUrl,
} from '../electron/registryUrls';
import { parseRegistryIndex } from '../electron/registryIndex';

test('a repository slug is accepted in the forms people paste', () => {
  assert.equal(normalizeRepoSlug('someone/rimu-packs'), 'someone/rimu-packs');
  assert.equal(
    normalizeRepoSlug('https://github.com/someone/rimu-packs'),
    'someone/rimu-packs'
  );
  assert.equal(
    normalizeRepoSlug('https://github.com/someone/rimu-packs.git'),
    'someone/rimu-packs'
  );
  assert.equal(normalizeRepoSlug('  someone/rimu-packs/  '), 'someone/rimu-packs');
});

test('anything that is not owner/repo is refused', () => {
  assert.equal(normalizeRepoSlug(''), null);
  assert.equal(normalizeRepoSlug('someone'), null);
  assert.equal(normalizeRepoSlug('owner/repo/extra'), null);
  assert.equal(normalizeRepoSlug('https://gitlab.com/a/b'), null);
  assert.equal(normalizeRepoSlug('a/b c'), null);
});

test('pack files can only come from inside packs/', () => {
  assert.equal(
    registryPackUrl('me/packs', 'packs/alice/cool-pack-1a2b3c4d.json'),
    'https://raw.githubusercontent.com/me/packs/main/packs/alice/cool-pack-1a2b3c4d.json'
  );
  assert.equal(registryPackUrl('me/packs', 'index.json'), null);
  assert.equal(registryPackUrl('me/packs', '../secret.json'), null);
  assert.equal(registryPackUrl('me/packs', 'packs/../x.json'), null);
  assert.equal(registryPackUrl('me/packs', 'packs/alice/x.txt'), null);
});

test('the submission issue is found by the gist named in its body', () => {
  const gist = 'c39f68884a80ef012ec0f7cf5f62e5fe';
  const issues = [
    { number: 5, body: 'a different pack', html_url: 'https://github.com/me/r/issues/5' },
    {
      number: 6,
      body: `Modpack link:\nhttps://gist.githubusercontent.com/me/${gist}/raw/pack.json`,
      html_url: 'https://github.com/me/r/issues/6',
    },
  ];
  assert.deepEqual(issueForGist(issues, gist), {
    number: 6,
    url: 'https://github.com/me/r/issues/6',
  });
  assert.equal(issueForGist(issues, 'deadbeef'), null);
  assert.equal(issueForGist(issues, ''), null);
  // A gist id must not match as a prefix of another id.
  assert.equal(issueForGist(issues, gist.slice(0, 8)), null);
});

test('a gist link keeps pointing at its newest revision', () => {
  assert.equal(
    gistRawLatestUrl(
      'https://gist.githubusercontent.com/me/abc123def/raw/2c1a4f051ee62911f37fe6d638b635fbbb7f809c/pack.json'
    ),
    'https://gist.githubusercontent.com/me/abc123def/raw/pack.json'
  );
  // Anything that is not a pinned gist address is left alone.
  assert.equal(
    gistRawLatestUrl('https://dpaste.com/ABC123.txt'),
    'https://dpaste.com/ABC123.txt'
  );
  assert.equal(
    gistRawLatestUrl('https://gist.githubusercontent.com/me/abc123def/raw/pack.json'),
    'https://gist.githubusercontent.com/me/abc123def/raw/pack.json'
  );
});

test('the issue form explains how to change the pack afterwards', () => {
  const url = issueSubmitUrl('me/packs', {
    name: 'My Pack',
    link: 'https://gist.githubusercontent.com/me/abc123/raw/pack.json',
    editUrl: 'https://gist.github.com/me/abc123',
  });
  const body = new URL(url).searchParams.get('body') ?? '';
  assert.match(body, /https:\/\/gist\.github\.com\/me\/abc123/);
  assert.match(body, /comment `update`/);
  // The pack link still comes first, which is what the bot reads.
  assert.ok(
    body.indexOf('gistusercontent') < body.indexOf('gist.github.com/me')
  );
});

test('the issue form is prefilled with the link and the pack name', () => {
  const url = issueSubmitUrl('me/packs', {
    name: 'My Pack',
    link: 'https://dpaste.com/ABC123',
    gameLine: '1.7',
  });
  assert.match(url, /^https:\/\/github\.com\/me\/packs\/issues\/new\?/);
  assert.match(url, /template=submit-modpack\.md/);
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('title'), '[Modpack] My Pack');
  assert.match(
    parsed.searchParams.get('body') ?? '',
    /https:\/\/dpaste\.com\/ABC123/
  );
});

test('the index keeps usable entries and drops the rest', () => {
  const raw = JSON.stringify({
    schema: 'rimu.registry/1',
    packs: [
      {
        name: 'Good Pack',
        author: 'alice',
        mods: 12,
        file: 'packs/alice/good-pack-1a2b3c4d.json',
        gameVersion: '1.7',
      },
      { name: 'Bad Path', author: 'eve', mods: 3, file: 'packs/../evil.json' },
      { name: 'No Mods', author: 'eve', mods: 0, file: 'packs/eve/x.json' },
      { name: 'Good Pack Again', author: 'alice', mods: 1, file: 'packs/alice/good-pack-1a2b3c4d.json' },
    ],
  });
  const entries = parseRegistryIndex(raw, 'me/packs');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, 'Good Pack');
  assert.equal(entries[0].author, 'alice');
  assert.equal(entries[0].mods, 12);
  assert.match(entries[0].url, /raw\.githubusercontent\.com\/me\/packs\/main\//);
});

test('votes ride on the pack issue and are reactions', () => {
  assert.equal(
    registryIssueUrl('me/packs', 12),
    'https://github.com/me/packs/issues/12'
  );
  assert.equal(registryIssueUrl('me/packs', 0), null);
  assert.equal(
    registryIssueApiUrl('me/packs', 12),
    'https://api.github.com/repos/me/packs/issues/12/reactions'
  );
  assert.equal(registryIssueApiUrl('me/packs', -1), null);
  assert.equal(reactionContent(1), '+1');
  assert.equal(reactionContent(-1), '-1');
  assert.equal(reactionContent(0), '');
});

test('vote counts and issue numbers are read, and nonsense is dropped', () => {
  const raw = JSON.stringify({
    packs: [
      {
        name: 'Voted',
        author: 'alice',
        mods: 2,
        file: 'packs/alice/voted-1a2b3c4d.json',
        issue: 7,
        up: 12,
        down: 3,
      },
      {
        name: 'Bad Counts',
        author: 'bob',
        mods: 2,
        file: 'packs/bob/bad-1a2b3c4d.json',
        issue: -4,
        up: -9,
        down: 'many',
      },
    ],
  });
  const entries = parseRegistryIndex(raw, 'me/packs');
  assert.equal(entries[0].issue, 7);
  assert.equal(entries[0].up, 12);
  assert.equal(entries[0].down, 3);
  assert.equal(entries[1].issue, 0);
  assert.equal(entries[1].up, 0);
  assert.equal(entries[1].down, 0);
});

test('an index that is not a list is refused', () => {
  assert.throws(() => parseRegistryIndex('{}', 'me/packs'));
  assert.throws(() => parseRegistryIndex('not json', 'me/packs'));
});

test('the index and its files live on the repository that was configured', () => {
  assert.equal(
    registryIndexUrl('me/packs'),
    'https://raw.githubusercontent.com/me/packs/main/index.json'
  );
  assert.equal(
    registryIndexUrl('me/packs', 'master'),
    'https://raw.githubusercontent.com/me/packs/master/index.json'
  );
});
