/**
 * Progress for long instance file operations (backup, restore, clone, mod copy).
 * The main process sends these to the renderer on one channel; each operation
 * uses its own `key` so the UI can show the right job.
 */
export interface TransferProgress {
  /** "backup:<instanceId>", "clone:<instanceId>", "restore", "copy:<instanceId>". */
  key: string;
  phase: 'preparing' | 'writing' | 'reading' | 'copying' | 'done';
  /** 0–99 while running, 100 when done, -1 when the size is unknown. */
  percent: number;
  detail: string;
}

export type ProgressReporter = (progress: TransferProgress) => void;
