import { app, net } from 'electron';
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ModpackPreview } from '../src/types/electron';
import { parseModpack, modpackFileName, type Modpack } from './modpack';
import { exportInstanceModpack } from './modpackFiles';
import { readPackExtra } from './packExtras';
import { readSharedLink, saveSharedLink } from './sharedLinks';
import { rawUrlFor } from './shareUrls';

/**
 * Sharing a mod list through a paste host.
 *
 * A modpack is already a small JSON document, so sharing one is an upload of
 * text: no server of RIMU's own and no account. dpaste is used because it
 * accepts an anonymous POST and serves the same paste back as plain text
 * (`<url>.txt`), which is what an import has to read. Rentry was the first
 * choice, but its raw endpoint refuses anonymous readers, so a link made there
 * could never be imported.
 *
 * A limit keeps a link inside what the host accepts; anything larger would be
 * rejected after a pointless upload.
 */
const DPASTE_API = 'https://dpaste.com/api/v2/';
/** dpaste's own ceiling is 1 MB; a mod list is far below it. */
const MAX_SHARE_TEXT = 900_000;
const FETCH_TIMEOUT_MS = 20_000;
const MAX_SHARED_BYTES = 1_000_000;
/** A year is the longest a paste can live there. */
const SHARE_EXPIRY_DAYS = '365';
/**
 * Reuse a paste for this long, then make a new one. Left short of the year so a
 * link handed out today still works for a while after the paste would expire.
 */
const SHARE_REUSE_DAYS = 350;

export interface ShareModpackResult {
  ok: boolean;
  url?: string;
  /** True when an earlier paste for the same list was handed back. */
  reused?: boolean;
  /** The list differs from the one that paste holds, so the link is out of date. */
  changed?: boolean;
  error?: string;
}

/**
 * A paste is the list as it was when uploaded, and every export stamps a new
 * time into the document. Hashing the fields that describe the list, and not
 * those timestamps, is what lets an unchanged list keep its link.
 */
function listFingerprint(text: string): string {
  let pack: Modpack;
  try {
    pack = parseModpack(text);
  } catch {
    // Text this build cannot read is never reused: upload it fresh.
    return '';
  }
  const signature = JSON.stringify({
    id: pack.id,
    name: pack.name,
    version: pack.version,
    gameVersion: pack.gameVersion,
    description: pack.description,
    author: pack.author,
    mods: pack.mods,
    loadOrder: pack.loadOrder,
  });
  return crypto.createHash('sha256').update(signature).digest('hex');
}

/** A paste made this close to its year is replaced instead of handed out. */
function linkIsStale(at: string): boolean {
  const made = Date.parse(at);
  if (!Number.isFinite(made)) return true;
  return Date.now() - made > SHARE_REUSE_DAYS * 24 * 60 * 60 * 1000;
}

/** Uploads one text document and returns the page it landed on. */
async function uploadList(text: string): Promise<ShareModpackResult> {
  try {
    // Chromium's stack, not Node's: it uses the OS certificate store and the
    // system proxy, so a machine behind either can still share.
    const response = await net.fetch(DPASTE_API, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'text/plain',
        'User-Agent': `RIMU/${app.getVersion()} (mod list share)`,
      },
      body: new URLSearchParams({
        content: text,
        syntax: 'json',
        expiry_days: SHARE_EXPIRY_DAYS,
      }).toString(),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (response.status === 429) {
      return {
        ok: false,
        error: 'The paste host is rate limiting uploads. Wait a moment and try again.',
      };
    }
    const body = (await response.text()).trim();
    if (!response.ok) {
      return {
        ok: false,
        error: `The paste host refused the upload (HTTP ${response.status}).`,
      };
    }
    // The API answers with the new item's address, in the Location header and
    // in the body.
    const url =
      response.headers.get('location')?.trim() ||
      (/^https:\/\/\S+$/i.test(body) ? body : '');
    if (!url) {
      return { ok: false, error: 'The paste host did not return a link.' };
    }
    return { ok: true, url };
  } catch (err) {
    const failure = err as Error;
    const message =
      failure?.name === 'TimeoutError'
        ? 'the host did not answer in time.'
        : failure?.message || 'the request failed.';
    return { ok: false, error: `Could not reach the paste host: ${message}` };
  }
}

/**
 * Builds an instance's list as text, without uploading it anywhere.
 *
 * Used by the paste upload and by the gist submission, so both send exactly
 * the document the file export writes.
 */
export async function buildInstanceModpackText(
  instanceId: string
): Promise<{ ok: boolean; text?: string; error?: string }> {
  const id = String(instanceId ?? '').trim();
  if (!id) return { ok: false, error: 'No instance was chosen.' };

  const tempPath = path.join(
    os.tmpdir(),
    `rimu-share-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 8)}.rimu-modpack`
  );

  let text = '';
  try {
    // Whatever the author said about the list goes into the document itself,
    // so a link, a file and a submission all carry the same description and
    // picture.
    const extra = readPackExtra(id);
    const exported = await exportInstanceModpack(id, {
      targetPath: tempPath,
      description: extra.description || undefined,
      thumbnail: extra.thumbnail || undefined,
    });
    if (!exported.ok) {
      return {
        ok: false,
        error: exported.error ?? 'The mod list could not be built.',
      };
    }
    text = await fsp.readFile(tempPath, 'utf-8');
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  } finally {
    await fsp.unlink(tempPath).catch(() => {});
  }

  if (!text.trim()) {
    return { ok: false, error: 'The mod list came out empty.' };
  }
  return { ok: true, text };
}

/**
 * Writes an instance's mod list to a paste host and returns the link.
 *
 * An earlier paste for the same list is returned as it is, so opening the
 * dialog again does not leave another copy behind. When the list has changed
 * since that paste, the old link still comes back, flagged `changed`; making the
 * updated one is left to the person sharing it. `force` uploads now, which is
 * what "Upload again" does.
 */
export async function shareModpackLink(
  instanceId: string,
  options?: { force?: boolean }
): Promise<ShareModpackResult> {
  const built = await buildInstanceModpackText(instanceId);
  if (!built.ok || !built.text) {
    return { ok: false, error: built.error ?? 'The mod list could not be built.' };
  }
  const text = built.text;
  if (text.length > MAX_SHARE_TEXT) {
    return {
      ok: false,
      error: `This list is ${text.length.toLocaleString(
        'en-US'
      )} characters long, past what the paste host accepts. Save it as a file instead.`,
    };
  }

  const fingerprint = listFingerprint(text);
  if (!options?.force && fingerprint) {
    const known = readSharedLink(instanceId);
    if (known && !linkIsStale(known.at)) {
      return known.fingerprint === fingerprint
        ? { ok: true, url: known.url, reused: true }
        : { ok: true, url: known.url, reused: true, changed: true };
    }
  }

  const uploaded = await uploadList(text);
  if (uploaded.ok && uploaded.url && fingerprint) {
    saveSharedLink(String(instanceId ?? '').trim(), {
      url: uploaded.url,
      fingerprint,
      at: new Date().toISOString(),
    });
  }
  return uploaded;
}

/**
 * Reads only the description and picture out of a pack document.
 *
 * The registry index carries both once it has been rebuilt by a version that
 * copies them, but a pack accepted earlier still holds them in its own
 * document. Reading that document is what lets the shared list show a card for
 * every pack today instead of only for the ones added after the change.
 */
export async function fetchPackInfo(url: string): Promise<{
  ok: boolean;
  description?: string;
  thumbnail?: string;
}> {
  const target = rawUrlFor(url);
  if (!target) return { ok: false };
  try {
    const response = await net.fetch(target, {
      headers: {
        Accept: 'application/json, text/plain;q=0.9, */*;q=0.5',
        'User-Agent': `RIMU/${app.getVersion()} (mod list card)`,
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) return { ok: false };
    const text = await response.text();
    if (text.length > MAX_SHARED_BYTES) return { ok: false };
    const pack = parseModpack(text);
    return {
      ok: true,
      description: pack.description.slice(0, 200),
      ...(pack.thumbnail ? { thumbnail: pack.thumbnail } : {}),
    };
  } catch {
    return { ok: false };
  }
}

/**
 * Reads a shared mod list and puts it where the normal import flow can install
 * it: a preview path plus the parsed pack. Only https is accepted, and the
 * document still has to be a valid RIMU modpack.
 */
export async function fetchModpackLink(input: string): Promise<ModpackPreview> {
  const trimmed = String(input ?? '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Paste a link to a shared mod list first.' };
  }
  const target = rawUrlFor(trimmed);
  if (!target) {
    return {
      ok: false,
      error: 'That is not an https link. RIMU only opens shared lists over https.',
    };
  }

  let text: string;
  try {
    const response = await net.fetch(target, {
      headers: {
        Accept: 'text/plain, application/json;q=0.9, */*;q=0.5',
        'User-Agent': `RIMU/${app.getVersion()} (mod list import)`,
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      return { ok: false, error: `That link answered HTTP ${response.status}.` };
    }
    const declared = Number(response.headers.get('content-length') ?? 0);
    if (declared > MAX_SHARED_BYTES) {
      return { ok: false, error: 'That file is too large to be a mod list.' };
    }
    text = await response.text();
  } catch (err) {
    const failure = err as Error;
    const message =
      failure?.name === 'TimeoutError'
        ? 'the link did not answer in time.'
        : failure?.message || 'the request failed.';
    return { ok: false, error: `Could not open that link: ${message}` };
  }

  return saveModpackPreview(text);
}

/**
 * Validates downloaded text as a mod list and writes it next to the other
 * imports, so the normal "check this pack before installing" dialog can open it.
 * Shared by paste links and the hosted list.
 */
export async function saveModpackPreview(text: string): Promise<ModpackPreview> {
  if (text.length > MAX_SHARED_BYTES) {
    return { ok: false, error: 'That file is too large to be a mod list.' };
  }
  if (/^\s*<(!doctype|html)/i.test(text)) {
    return {
      ok: false,
      error:
        'That link opened a web page instead of the list. Use the link RIMU made, or the raw text address of the paste.',
    };
  }

  let pack: Modpack;
  try {
    pack = parseModpack(text);
  } catch (err) {
    return {
      ok: false,
      error: `${(err as Error).message} The link has to point at a RIMU mod list.`,
    };
  }

  const dir = path.join(app.getPath('userData'), 'shared-modpacks');
  const file = path.join(
    dir,
    `${Date.now().toString(36)}-${modpackFileName(pack.name, '')}`
  );
  try {
    await fsp.mkdir(dir, { recursive: true });
    // "wx" keeps an existing file: two imports of the same pack never collide.
    await fsp.writeFile(file, text, { encoding: 'utf-8', flag: 'wx' });
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
  return { ok: true, path: file, pack };
}
