import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

/**
 * What each instance was posted to the shared list as.
 *
 * A submission is a gist under the user's own account, and the issue that
 * follows carries its address. Keeping the gist's id beside the instance is
 * what lets "update" re-upload the current mod list into the same document
 * instead of asking the author for a new link they cannot make.
 *
 * The issue number is not stored: it only exists once the author submits the
 * form on GitHub, and it is found again by looking for the gist's address in
 * the issues this account opened.
 */

export interface Submission {
  /** `owner/repo` of the shared list it was posted to. */
  repo: string;
  gistId: string;
  /** File name inside the gist, which the update has to keep. */
  file: string;
  gistUrl: string;
  at: string;
}

type SubmissionMap = Record<string, Submission>;

function filePath(): string {
  return path.join(app.getPath('userData'), 'submissions.json');
}

function readAll(): SubmissionMap {
  try {
    const raw = fs.readFileSync(filePath(), 'utf-8');
    const parsed = JSON.parse(raw) as SubmissionMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(all: SubmissionMap): void {
  try {
    const target = filePath();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `${JSON.stringify(all, null, 2)}\n`, 'utf-8');
  } catch {
    // Losing the record only costs the Update button, never a pack.
  }
}

export function readSubmission(instanceId: string): Submission | null {
  const found = readAll()[String(instanceId ?? '').trim()];
  if (!found || typeof found !== 'object' || !found.gistId) return null;
  return found;
}

export function saveSubmission(instanceId: string, submission: Submission): void {
  const id = String(instanceId ?? '').trim();
  if (!id || !submission.gistId) return;
  writeAll({ ...readAll(), [id]: submission });
}

export function forgetSubmission(instanceId: string): void {
  const id = String(instanceId ?? '').trim();
  const all = readAll();
  if (!(id in all)) return;
  delete all[id];
  writeAll(all);
}
