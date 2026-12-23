import fsp from 'node:fs/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getActiveGameDataDir } from './linuxRuntime';

/**
 * Reads RimWorld's own Player.log for the log viewer.
 *
 * This is deliberately read-only and separate from the troubleshooting checks:
 * troubleshooting inspects paths and configuration, the viewer just shows the
 * game's log lines.
 */

export interface GameLogResult {
  path: string;
  exists: boolean;
  sizeBytes: number;
  modifiedAt: string;
  lines: string[];
  /** True when only the end of a large log was read. */
  truncated: boolean;
  error?: string;
}

/** Default cap keeps a huge log from freezing the renderer. */
const MAX_BYTES = 1_500_000;

function playerLogBase(): string {
  const home = os.homedir();
  if (process.platform === 'win32') {
    return path.join(
      home,
      'AppData',
      'LocalLow',
      'Ludeon Studios',
      'RimWorld by Ludeon Studios'
    );
  }
  if (process.platform === 'darwin') {
    return path.join(
      home,
      'Library',
      'Logs',
      'Ludeon Studios',
      'RimWorld by Ludeon Studios'
    );
  }
  // Follows Proton/Wine: the Windows game keeps its log in the prefix.
  return getActiveGameDataDir('linux', home);
}

/** RimWorld 1.6+ writes `Logs/Player.log`; older builds wrote it next to Config. */
export function playerLogCandidates(): string[] {
  const base = playerLogBase();
  return [
    path.join(base, 'Logs', 'Player.log'),
    path.join(base, 'Player.log'),
    // The previous session's log, useful right after a crash.
    path.join(base, 'Logs', 'Player-prev.log'),
    path.join(base, 'Player-prev.log'),
  ];
}

export function findGameLogPath(): string {
  const candidates = playerLogCandidates();
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // try the next candidate
    }
  }
  return candidates[0];
}

export async function readGameLog(maxBytes = MAX_BYTES): Promise<GameLogResult> {
  const logPath = findGameLogPath();
  try {
    const stat = await fsp.stat(logPath);
    if (!stat.isFile()) throw new Error('Not a file');
    if (stat.size === 0) {
      return {
        path: logPath,
        exists: true,
        sizeBytes: 0,
        modifiedAt: stat.mtime.toISOString(),
        lines: [],
        truncated: false,
      };
    }

    const start = Math.max(0, stat.size - maxBytes);
    const length = stat.size - start;
    const handle = await fsp.open(logPath, 'r');
    let content: string;
    try {
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, start);
      content = buffer.toString('utf8');
    } finally {
      await handle.close();
    }

    if (start > 0) {
      // Drop the partial first line of a tail read.
      const newline = content.indexOf('\n');
      if (newline >= 0) content = content.slice(newline + 1);
    }

    const lines = content.split(/\r?\n/);
    while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();

    return {
      path: logPath,
      exists: true,
      sizeBytes: stat.size,
      modifiedAt: stat.mtime.toISOString(),
      lines,
      truncated: start > 0,
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return {
      path: logPath,
      exists: false,
      sizeBytes: 0,
      modifiedAt: '',
      lines: [],
      truncated: false,
      error:
        code === 'ENOENT'
          ? undefined
          : `Could not read the log: ${(err as Error).message}`,
    };
  }
}
