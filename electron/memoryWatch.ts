import { app } from 'electron';

/**
 * Local-only memory monitor. Nothing here is persisted or sent anywhere: the
 * numbers are read from the OS, used to decide whether the app should shed
 * memory, and handed to the renderer for the notification.
 */
export interface MemoryPressureEvent {
  level: 'high' | 'cleared';
  totalMb: number;
  availableMb: number;
  /** Working set of all RIMU processes, for the notification only. */
  appMb: number;
}

const POLL_INTERVAL_MS = 20_000;
/** Ignore the startup spike while the browser window and webviews boot. */
const STARTUP_GRACE_MS = 8_000;
/** Trip when less than this much RAM is still available... */
const MIN_AVAILABLE_MB = 1200;
/** ...or when under this share of total memory is free. */
const PRESSURE_RATIO = 0.1;
/** Only report "cleared" once there is real headroom again. */
const CLEAR_RATIO = 0.22;
const CLEAR_MIN_AVAILABLE_MB = 2000;

function readSystemMemory(): { totalMb: number; availableMb: number } | null {
  try {
    // Electron's typings omit `available`, which Windows does report.
    const info = process.getSystemMemoryInfo() as {
      total?: number;
      free?: number;
      available?: number;
    };
    const total = Number(info.total) || 0;
    if (!total) return null;
    const available = Number.isFinite(info.available)
      ? Number(info.available)
      : Number(info.free) || 0;
    return {
      totalMb: Math.round(total / 1024),
      availableMb: Math.round(available / 1024),
    };
  } catch {
    return null;
  }
}

function readAppMemoryMb(): number {
  try {
    const totalKb = app
      .getAppMetrics()
      .reduce((sum, metric) => sum + (metric.memory?.workingSetSize ?? 0), 0);
    return Math.round(totalKb / 1024);
  } catch {
    return 0;
  }
}

/**
 * Starts polling system memory and calls `send` when the machine becomes
 * constrained (and again once it recovers). Returns a stop function.
 */
export function startMemoryWatch(
  send: (event: MemoryPressureEvent) => void
): () => void {
  let pressured = false;
  let lastTripAt = 0;

  const evaluate = () => {
    const memory = readSystemMemory();
    // Tiny totals (containers, some VMs) make the ratio meaningless.
    if (!memory || memory.totalMb < 1024) return;

    const ratio = memory.availableMb / memory.totalMb;
    const appMb = readAppMemoryMb();

    if (!pressured) {
      const constrained =
        memory.availableMb < MIN_AVAILABLE_MB || ratio < PRESSURE_RATIO;
      if (!constrained) return;
      pressured = true;
      lastTripAt = Date.now();
      send({
        level: 'high',
        totalMb: memory.totalMb,
        availableMb: memory.availableMb,
        appMb,
      });
      return;
    }

    // Hysteresis: do not announce recovery on a brief dip, and give the
    // renderer time to actually unload tabs before we report again.
    if (
      Date.now() - lastTripAt > 30_000 &&
      ratio > CLEAR_RATIO &&
      memory.availableMb > CLEAR_MIN_AVAILABLE_MB
    ) {
      pressured = false;
      send({
        level: 'cleared',
        totalMb: memory.totalMb,
        availableMb: memory.availableMb,
        appMb,
      });
    }
  };

  const graceTimer = setTimeout(evaluate, STARTUP_GRACE_MS);
  const timer = setInterval(evaluate, POLL_INTERVAL_MS);
  timer.unref?.();

  return () => {
    clearTimeout(graceTimer);
    clearInterval(timer);
  };
}
