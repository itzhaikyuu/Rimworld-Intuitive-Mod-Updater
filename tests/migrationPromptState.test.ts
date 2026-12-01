import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  MAX_PROMPT_ATTEMPTS,
  clearPromptState,
  readPromptAttempts,
  recordPromptAttempt,
} from '../electron/migrationPromptState';

async function statePath(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rimu-prompt-'));
  return path.join(root, 'rimu-migration-prompt.json');
}

test('treats a missing state file as no attempts', async () => {
  assert.equal(readPromptAttempts(await statePath()), 0);
});

test('treats damaged state as no attempts', async () => {
  const file = await statePath();
  await fs.writeFile(file, 'not json at all');
  assert.equal(readPromptAttempts(file), 0);

  await fs.writeFile(file, JSON.stringify({ attempts: -3 }));
  assert.equal(readPromptAttempts(file), 0);

  await fs.writeFile(file, JSON.stringify({ attempts: 'soon' }));
  assert.equal(readPromptAttempts(file), 0);
});

test('counts unanswered launches up to the limit', async () => {
  const file = await statePath();

  assert.equal(recordPromptAttempt(file), 1);
  assert.equal(readPromptAttempts(file), 1);

  const second = recordPromptAttempt(file);
  assert.equal(second, MAX_PROMPT_ATTEMPTS);
  assert.equal(readPromptAttempts(file), MAX_PROMPT_ATTEMPTS);
});

test('reuses an already-read count instead of reading twice', async () => {
  const file = await statePath();
  await fs.writeFile(file, JSON.stringify({ attempts: 1 }));

  assert.equal(recordPromptAttempt(file, 1), 2);
  assert.equal(readPromptAttempts(file), 2);
});

test('clears the state once the question is answered', async () => {
  const file = await statePath();
  recordPromptAttempt(file);

  clearPromptState(file);

  assert.equal(readPromptAttempts(file), 0);
  await assert.rejects(fs.access(file));
});
