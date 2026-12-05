/**
 * Steam's community site rate-limits bursts of page loads from one client, so
 * opening several Workshop tabs at once used to fire every navigation at the
 * same moment and could get throttled (HTTP 429).
 *
 * This gate lets a couple of loads run at a time with a small gap between
 * starts. Tabs still open instantly; only their page loads are paced.
 */
export interface SteamLoadGateOptions {
  maxConcurrent?: number;
  minGapMs?: number;
}

const DEFAULT_MAX_CONCURRENT = 2;
const DEFAULT_MIN_GAP_MS = 400;

export class SteamLoadGate {
  private active = 0;
  private queue: (() => void)[] = [];
  private lastStartAt = 0;
  private scheduled = false;
  private maxConcurrent: number;
  private minGapMs: number;

  constructor(options: SteamLoadGateOptions = {}) {
    this.maxConcurrent = Math.max(
      1,
      options.maxConcurrent ?? DEFAULT_MAX_CONCURRENT
    );
    this.minGapMs = Math.max(0, options.minGapMs ?? DEFAULT_MIN_GAP_MS);
  }

  /** Resolves when the caller may start its navigation. Pair with release(). */
  acquire(): Promise<void> {
    return new Promise<void>((resolve) => {
      this.queue.push(resolve);
      this.pump();
    });
  }

  /** Frees the slot taken by acquire(), letting the next queued load start. */
  release(): void {
    this.active = Math.max(0, this.active - 1);
    this.pump();
  }

  /**
   * Slows the pacing down (or restores it) for the rest of the session, e.g.
   * after Steam answered 429.
   */
  setMinGapMs(minGapMs: number): void {
    this.minGapMs = Math.max(0, minGapMs);
  }

  get pacingMs(): number {
    return this.minGapMs;
  }

  /** Loads waiting for a slot. Used by tests and for diagnostics. */
  get pending(): number {
    return this.queue.length;
  }

  private pump(): void {
    if (this.scheduled) return;
    if (this.active >= this.maxConcurrent || this.queue.length === 0) return;

    const wait = Math.max(0, this.minGapMs - (Date.now() - this.lastStartAt));
    this.scheduled = true;
    setTimeout(() => {
      this.scheduled = false;
      if (this.active >= this.maxConcurrent || this.queue.length === 0) return;
      const start = this.queue.shift();
      if (!start) return;
      this.active += 1;
      this.lastStartAt = Date.now();
      start();
      this.pump();
    }, wait);
  }
}

/** Shared by every browser tab, so the pacing applies across all of them. */
export const steamLoadGate = new SteamLoadGate();

/** Pacing used when Steam is answering normally. */
export const NORMAL_TAB_PACING_MS = 400;
/** Pacing used after Steam has reported rate limiting. */
export const THROTTLED_TAB_PACING_MS = 2000;
