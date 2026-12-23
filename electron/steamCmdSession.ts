import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { RIMWORLD_APP_ID } from './steamcmdBatch';

/**
 * One SteamCMD process kept alive for the whole session.
 *
 * SteamCMD is a console program: it reads commands from stdin and answers them
 * one at a time. Starting a fresh process for every item costs a bootstrap pass
 * and a fresh anonymous login each time, and Steam rate-limits logins rather
 * than downloads. Here the process starts once with the install folder and the
 * login, then every download is a single line written into it.
 *
 * The class is free of Electron imports so the parsing and the state machine
 * can be unit tested.
 */

const STARTUP_TIMEOUT_MS = 120_000;
/** Quiet time after the first output; some builds never print the prompt. */
const STARTUP_QUIET_MS = 8_000;
const ITEM_TIMEOUT_MS = 45 * 60_000;
/** No output at all for this long means the process is wedged, not slow. */
const ITEM_IDLE_TIMEOUT_MS = 3 * 60_000;
/** Wait for the trailing lines Steam prints after "Success. Downloaded item". */
const SETTLE_MS = 500;
const QUIT_GRACE_MS = 3_000;

/**
 * The session shared by every download in this app run.
 *
 * Kept in one place so a download reuses the login the previous one paid for.
 * The entry is dropped as soon as its process dies, so a killed session is
 * never handed out again.
 */
let shared: { key: string; session: SteamCmdSession } | null = null;

export interface SessionDownloadResult {
  workshopId: string;
  sawSuccess: boolean;
  sawFailure: string;
  cancelled: boolean;
  timedOut: boolean;
  /** The process was gone before or while the item ran. */
  exited: boolean;
}

interface ActiveDownload {
  workshopId: string;
  onLine: (line: string) => void;
  shouldCancel?: () => boolean;
  sawSuccess: boolean;
  sawFailure: string;
  settleTimer: NodeJS.Timeout | null;
  itemTimer: NodeJS.Timeout;
  idleTimer: NodeJS.Timeout | null;
  resolve: (result: SessionDownloadResult) => void;
}

/**
 * Kills SteamCMD and anything it started.
 *
 * On Windows `child.kill()` only signals the process it was given, so a
 * SteamCMD child can keep writing into the staging folder after the parent is
 * gone; `taskkill /T` takes the whole tree.
 */
export function killProcessTree(child: ChildProcess): void {
  const pid = child.pid;
  if (!pid) {
    try {
      child.kill();
    } catch {
      // already gone
    }
    return;
  }
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      }).unref();
    } else {
      child.kill('SIGKILL');
    }
  } catch {
    try {
      child.kill();
    } catch {
      // nothing left to kill
    }
  }
}

/** True when a SteamCMD output line is the interactive prompt. */
export function isSteamCmdPrompt(line: string): boolean {
  const trimmed = line.trim().toLowerCase();
  return trimmed.endsWith('steam>');
}

/**
 * SteamCMD says another copy is still shutting down, or Steam itself is busy.
 * These clear up on their own, so the caller retries instead of failing.
 */
export function isSteamCmdBusyLine(line: string): boolean {
  const lower = line.toLowerCase();
  return (
    lower.includes('another instance') ||
    lower.includes('is already running') ||
    lower.includes('steam is busy') ||
    lower.includes('currently running') ||
    lower.includes('failed to load steamui')
  );
}

/** True when Steam says the item finished downloading. */
export function isDownloadSuccessLine(line: string, workshopId: string): boolean {
  const lower = line.toLowerCase();
  if (!lower.includes('success. downloaded item')) return false;
  // Steam names the item on the success line; when it does, it has to be this
  // one. Some builds print the line without any item ids.
  return line.includes(workshopId) || !/item\s+\d{4,12}/i.test(line);
}

/** True when Steam reports a hard failure for the item. */
export function isDownloadFailureLine(line: string, workshopId: string): boolean {
  const lower = line.toLowerCase();
  const failure =
    lower.includes('error! download item') ||
    lower.includes('failed (failure)') ||
    lower.includes('no connection') ||
    lower.includes('failed to download') ||
    isSteamCmdBusyLine(line);
  if (!failure) return false;
  return line.includes(workshopId) || !/item\s+294100\s+\d+/i.test(line);
}

/** The command that asks a running SteamCMD to fetch one item. */
export function buildSessionDownloadCommand(workshopId: string): string {
  return `workshop_download_item ${RIMWORLD_APP_ID} ${workshopId.trim()}\n`;
}

export class SteamCmdSession {
  readonly child: ChildProcess;
  private closed = false;
  private active: ActiveDownload | null = null;
  private buffer = '';
  private sawOutput = false;
  private promptSeen = false;
  private readyResolve: ((ok: boolean) => void) | null = null;
  private readyTimer: NodeJS.Timeout | null = null;
  private quietTimer: NodeJS.Timeout | null = null;

  private constructor(child: ChildProcess) {
    this.child = child;
    const handle = (chunk: Buffer) => this.handleChunk(chunk.toString('utf-8'));
    child.stdout?.on('data', handle);
    child.stderr?.on('data', handle);
    child.on('error', () => this.handleExit());
    child.on('close', () => this.handleExit());
  }

  /**
   * Starts a process and waits until it can take commands.
   *
   * Returns null when the binary cannot be spawned, exits during the bootstrap
   * pass, or says nothing at all, so the caller can fall back to one process
   * per item instead of hanging.
   */
  static async open(params: {
    exe: string;
    stagingDir: string;
  }): Promise<SteamCmdSession | null> {
    let child: ChildProcess;
    try {
      child = spawn(
        params.exe,
        ['+force_install_dir', params.stagingDir, '+login', 'anonymous'],
        {
          cwd: path.dirname(params.exe),
          windowsHide: true,
          shell: false,
          stdio: ['pipe', 'pipe', 'pipe'],
        }
      );
    } catch {
      return null;
    }

    const session = new SteamCmdSession(child);
    const ready = await session.waitForPrompt();
    if (!ready) {
      session.close();
      return null;
    }
    return session;
  }

  get isAlive(): boolean {
    return !this.closed && this.child.exitCode === null;
  }

  private waitForPrompt(): Promise<boolean> {
    return new Promise((resolve) => {
      this.readyResolve = (ok) => {
        if (!this.readyResolve) return;
        this.readyResolve = null;
        this.clearReadyTimers();
        resolve(ok);
      };
      this.readyTimer = setTimeout(() => this.readyResolve?.(false), STARTUP_TIMEOUT_MS);
      this.readyTimer.unref?.();
    });
  }

  private clearReadyTimers(): void {
    if (this.readyTimer) clearTimeout(this.readyTimer);
    if (this.quietTimer) clearTimeout(this.quietTimer);
    this.readyTimer = null;
    this.quietTimer = null;
  }

  private handleChunk(text: string): void {
    this.buffer += text;
    const parts = this.buffer.split(/\r?\n|\r/);
    // The last part may be a half-written line; keep it for the next chunk.
    this.buffer = parts.pop() ?? '';
    for (const part of parts) {
      const line = part.trim();
      if (!line) continue;
      this.sawOutput = true;
      if (isSteamCmdPrompt(line)) this.promptSeen = true;
      if (this.readyResolve) {
        if (this.promptSeen) {
          this.readyResolve(true);
        } else {
          if (this.quietTimer) clearTimeout(this.quietTimer);
          this.quietTimer = setTimeout(() => {
            if (this.sawOutput) this.readyResolve?.(true);
          }, STARTUP_QUIET_MS);
          this.quietTimer.unref?.();
        }
      }
      this.handleLine(line);
    }
  }

  private handleLine(line: string): void {
    const active = this.active;
    if (!active) return;

    try {
      active.onLine(line);
    } catch {
      // A progress listener must never break the download.
    }

    if (active.shouldCancel?.()) {
      this.finishActive({
        sawSuccess: active.sawSuccess,
        sawFailure: active.sawFailure,
        cancelled: true,
        timedOut: false,
        exited: false,
      });
      // SteamCMD cannot abort a single command, so the process goes with it.
      this.close();
      return;
    }

    if (this.active !== active) return;

    if (isDownloadFailureLine(line, active.workshopId) && !active.sawFailure) {
      active.sawFailure = line;
    }
    if (isDownloadSuccessLine(line, active.workshopId)) {
      active.sawSuccess = true;
    }

    if (active.sawSuccess || active.sawFailure) {
      if (active.settleTimer) return;
      active.settleTimer = setTimeout(() => {
        this.finishActive({
          sawSuccess: active.sawSuccess,
          sawFailure: active.sawFailure,
          cancelled: false,
          timedOut: false,
          exited: false,
        });
      }, SETTLE_MS);
      active.settleTimer.unref?.();
      return;
    }

    // Output means the process is working. Silence means it is stuck.
    this.armIdleTimer(active);
  }

  /** Restarts the "no output at all" watchdog for the running item. */
  private armIdleTimer(active: ActiveDownload): void {
    if (active.idleTimer) clearTimeout(active.idleTimer);
    active.idleTimer = setTimeout(() => {
      this.finishActive({
        sawSuccess: active.sawSuccess,
        sawFailure: active.sawFailure || 'SteamCMD stopped responding.',
        cancelled: false,
        timedOut: true,
        exited: false,
      });
      this.close();
    }, ITEM_IDLE_TIMEOUT_MS);
    active.idleTimer.unref?.();
  }

  private handleExit(): void {
    const wasClosed = this.closed;
    this.closed = true;
    this.readyResolve?.(false);
    const active = this.active;
    if (active) {
      this.finishActive({
        sawSuccess: active.sawSuccess,
        sawFailure: active.sawFailure,
        cancelled: false,
        timedOut: false,
        exited: true,
      });
    }
    // Make sure a session that died on its own is never reused.
    if (!wasClosed && shared?.session === this) shared = null;
  }

  private finishActive(result: {
    sawSuccess: boolean;
    sawFailure: string;
    cancelled: boolean;
    timedOut: boolean;
    exited: boolean;
  }): void {
    const active = this.active;
    if (!active) return;
    this.active = null;
    clearTimeout(active.itemTimer);
    if (active.idleTimer) clearTimeout(active.idleTimer);
    if (active.settleTimer) clearTimeout(active.settleTimer);
    active.resolve({ workshopId: active.workshopId, ...result });
  }

  /**
   * Downloads one item with the process that is already running.
   *
   * Resolves once Steam prints the end of the item, the item times out, the
   * user cancels, or the process dies.
   */
  download(
    workshopId: string,
    options: {
      onLine?: (line: string) => void;
      shouldCancel?: () => boolean;
    } = {}
  ): Promise<SessionDownloadResult> {
    const cleanId = workshopId.trim();
    const dead = (): SessionDownloadResult => ({
      workshopId: cleanId,
      sawSuccess: false,
      sawFailure: '',
      cancelled: false,
      timedOut: false,
      exited: true,
    });

    if (!this.isAlive || !this.child.stdin?.writable) return Promise.resolve(dead());
    if (this.active) {
      return Promise.resolve({
        ...dead(),
        exited: false,
        sawFailure: 'SteamCMD is already downloading another item.',
      });
    }

    return new Promise<SessionDownloadResult>((resolve) => {
      const active: ActiveDownload = {
        workshopId: cleanId,
        onLine: options.onLine ?? (() => {}),
        shouldCancel: options.shouldCancel,
        sawSuccess: false,
        sawFailure: '',
        settleTimer: null,
        itemTimer: setTimeout(() => {
          this.finishActive({
            sawSuccess: false,
            sawFailure: 'SteamCMD did not finish the item in time.',
            cancelled: false,
            timedOut: true,
            exited: false,
          });
          this.close();
        }, ITEM_TIMEOUT_MS),
        idleTimer: null,
        resolve,
      };
      active.itemTimer.unref?.();
      this.active = active;
      this.armIdleTimer(active);
      try {
        this.child.stdin!.write(buildSessionDownloadCommand(cleanId));
      } catch {
        this.finishActive({
          sawSuccess: false,
          sawFailure: 'SteamCMD stdin is not writable.',
          cancelled: false,
          timedOut: false,
          exited: true,
        });
      }
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.clearReadyTimers();
    const active = this.active;
    if (active) {
      this.finishActive({
        sawSuccess: active.sawSuccess,
        sawFailure: active.sawFailure,
        cancelled: false,
        timedOut: false,
        exited: true,
      });
    }
    try {
      this.child.stdin?.write('quit\n');
    } catch {
      // stdin already closed
    }
    const child = this.child;
    const timer = setTimeout(() => {
      if (child.exitCode === null) killProcessTree(child);
    }, QUIT_GRACE_MS);
    timer.unref?.();
  }
}

/** True when a live session is already open for this binary and staging folder. */
export function hasSteamCmdSession(exe: string, stagingDir: string): boolean {
  const key = `${exe}|${stagingDir}`;
  return Boolean(shared && shared.key === key && shared.session.isAlive);
}

/**
 * Returns a running session for this binary and staging folder, starting one
 * when needed. Returns null when SteamCMD cannot stay open, and the caller
 * falls back to one process per item.
 */
export async function acquireSteamCmdSession(
  exe: string,
  stagingDir: string
): Promise<SteamCmdSession | null> {
  const key = `${exe}|${stagingDir}`;
  if (shared && shared.key === key && shared.session.isAlive) return shared.session;
  releaseSteamCmdSession();
  const session = await SteamCmdSession.open({ exe, stagingDir });
  if (!session) return null;
  shared = { key, session };
  return session;
}

/** Closes the shared session, e.g. when RIMU quits. */
export function releaseSteamCmdSession(): void {
  if (!shared) return;
  const session = shared.session;
  shared = null;
  session.close();
}
