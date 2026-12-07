import assert from 'node:assert/strict';
import test from 'node:test';
import {
  keyVariants,
  matchCollabRepo,
  modMatchKeys,
  normalizeModKey,
  type CollabRepoCandidate,
} from '../src/utils/collabMatch';

function repo(project: 'FCP' | 'ESCP', name: string): CollabRepoCandidate {
  const org =
    project === 'FCP'
      ? 'FalloutCollaborationProject'
      : 'ElderScrollsCollaborationProject';
  return {
    project,
    repo: name,
    branch: 'main',
    cloneUrl: `https://github.com/${org}/${name}.git`,
  };
}

const repos: CollabRepoCandidate[] = [
  repo('FCP', 'FCP-Animals'),
  repo('FCP', 'FCP-Brotherhood-of-Steel'),
  repo('FCP', 'FCP-Enclave'),
  repo('FCP', 'FCP-Power-Armor'),
  repo('FCP', 'FCP-Children-of-Atom'),
  repo('ESCP', 'ESCP-Main'),
];

test('names are compared without punctuation or case', () => {
  assert.equal(normalizeModKey('FCP - Animals'), 'fcpanimals');
  assert.equal(normalizeModKey('FCP-Animals'), 'fcpanimals');
});

test('keys ignore a leading "the", the project prefix and a trailing plural', () => {
  assert.ok(keyVariants('FCP - The Enclave').includes('fcpenclave'));
  assert.ok(keyVariants('FCP - Power Armors').includes('fcppowerarmor'));
  assert.ok(keyVariants('FCP-Power-Armor').includes('fcppowerarmor'));
  assert.ok(keyVariants('FCP-Animals').includes('animals'));
});

test('matching keys put the display name first', () => {
  assert.equal(
    modMatchKeys({ name: 'FCP - Animals', packageId: 'fcp.animals' })[0],
    'fcpanimals'
  );
});

test('the mods from the reported pack match their repositories', () => {
  const cases: [string, string][] = [
    ['FCP - Animals', 'FCP-Animals'],
    ['FCP - Brotherhood of Steel', 'FCP-Brotherhood-of-Steel'],
    ['FCP - The Enclave', 'FCP-Enclave'],
    ['FCP - Power Armors', 'FCP-Power-Armor'],
    ['FCP - Children of Atom', 'FCP-Children-of-Atom'],
  ];
  for (const [name, expected] of cases) {
    assert.equal(matchCollabRepo({ name, packageId: '' }, repos)?.repo, expected, name);
  }

  const escp = matchCollabRepo({ name: 'ESCP - Main', packageId: '' }, repos);
  assert.equal(escp?.repo, 'ESCP-Main');
  assert.equal(escp?.project, 'ESCP');
});

test('a package id works when the display name does not', () => {
  assert.equal(
    matchCollabRepo({ name: 'Fallout Project - Enclave Module', packageId: 'fcp.enclave' }, repos)
      ?.repo,
    'FCP-Enclave'
  );
});

test('unrelated mods do not match', () => {
  assert.equal(
    matchCollabRepo({ name: 'Vanilla Animals Expanded', packageId: 'vanilla.animals' }, repos),
    null
  );
  // The package id is compared as a whole; its last segment alone would answer
  // this with FCP-Animals.
  assert.equal(
    matchCollabRepo({ name: 'Some Other Mod', packageId: 'other.animals' }, repos),
    null
  );
  assert.equal(
    matchCollabRepo(
      { name: 'Arsenal New Vegas - FCP & FIP Integration Patch', packageId: '' },
      repos
    ),
    null
  );
});

test('an empty repository list is not a crash', () => {
  assert.equal(
    matchCollabRepo({ name: 'FCP - Animals', packageId: 'fcp.animals' }, []),
    null
  );
});
