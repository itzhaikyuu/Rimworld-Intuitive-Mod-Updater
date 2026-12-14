import type { QueueItem } from '../types/mods';

/**
 * Download queue state machine.
 *
 * Extracted from `App.tsx` so the sequential-queue rules can be unit tested
 * without rendering React.
 */

export interface QueueState {
  items: QueueItem[];
  activeDownloadId: string | null;
}

export type QueueAction =
  | { type: 'ENQUEUE'; items: QueueItem[]; paused: boolean }
  | { type: 'START_NEXT'; paused: boolean }
  | { type: 'START_ITEM'; id: string; now?: number }
  /**
   * Marks the rest of a batched SteamCMD run as downloading. The active item
   * stays the batch's first entry, so completion still promotes the next job.
   */
  | { type: 'START_BATCH'; ids: string[]; now?: number }
  | {
      type: 'UPDATE_PROGRESS';
      downloadedBytes?: number;
      totalBytes?: number;
      id: string;
      progress: number;
      statusText?: string;
    }
  | {
      type: 'COMPLETE_ITEM';
      id: string;
      modName?: string;
      paused: boolean;
    }
  | {
      type: 'FAIL_ITEM';
      id: string;
      errorMessage: string;
      paused: boolean;
    }
  | { type: 'RETRY_ITEM'; id: string; paused: boolean }
  | { type: 'RETRY_ALL_ERRORS'; paused: boolean }
  | { type: 'REMOVE_ITEM'; id: string }
  | { type: 'CLEAR_COMPLETED' }
  | { type: 'SET_TARGET_FOLDER'; path: string };

export const initialQueueState: QueueState = {
  items: [],
  activeDownloadId: null,
};

export function promoteNextQueued(
  items: QueueItem[],
  currentActiveId: string | null,
  paused: boolean
): QueueState {
  if (paused || currentActiveId !== null) {
    return { items, activeDownloadId: currentActiveId };
  }
  const nextQueued = items.find((item) => item.status === 'Queued');
  if (!nextQueued) {
    return { items, activeDownloadId: null };
  }
  return {
    activeDownloadId: nextQueued.id,
    items: items.map((item) =>
      item.id === nextQueued.id
        ? {
            ...item,
            status: 'Downloading',
            progress: 5,
            speedMbps: 'Starting SteamCMD...',
            errorMessage: undefined,
            // The remaining-time estimate measures from here.
            startedAtMs: item.startedAtMs ?? Date.now(),
          }
        : item
    ),
  };
}

export function queueReducer(
  state: QueueState,
  action: QueueAction
): QueueState {
  switch (action.type) {
    case 'ENQUEUE': {
      if (action.items.length === 0) return state;
      const appended = action.items.map((raw) => ({
        ...raw,
        status: 'Queued' as const,
        progress: 0,
        speedMbps: undefined,
      }));
      return promoteNextQueued(
        [...state.items, ...appended],
        state.activeDownloadId,
        action.paused
      );
    }

    case 'START_NEXT': {
      return promoteNextQueued(state.items, state.activeDownloadId, action.paused);
    }

    case 'START_ITEM': {
      if (state.activeDownloadId !== null) return state;
      const target = state.items.find(
        (i) => i.id === action.id && i.status === 'Queued'
      );
      if (!target) return state;
      return {
        activeDownloadId: target.id,
        items: state.items.map((item) =>
          item.id === target.id
            ? {
                ...item,
                status: 'Downloading',
                progress: 5,
                speedMbps: 'Starting SteamCMD...',
                errorMessage: undefined,
                // The remaining-time estimate measures from here.
                startedAtMs: item.startedAtMs ?? action.now ?? Date.now(),
              }
            : item
        ),
      };
    }

    case 'START_BATCH': {
      const queuedIds = new Set(
        action.ids.filter((id) =>
          state.items.some((item) => item.id === id && item.status === 'Queued')
        )
      );
      if (queuedIds.size === 0) return state;
      return {
        activeDownloadId: state.activeDownloadId,
        items: state.items.map((item) =>
          queuedIds.has(item.id)
            ? {
                ...item,
                status: 'Downloading' as const,
                progress: 5,
                speedMbps: 'Starting SteamCMD...',
                errorMessage: undefined,
                // The remaining-time estimate measures from here.
                startedAtMs: item.startedAtMs ?? action.now ?? Date.now(),
              }
            : item
        ),
      };
    }

    case 'UPDATE_PROGRESS': {
      return {
        ...state,
        items: state.items.map((item) =>
          item.id === action.id && item.status === 'Downloading'
            ? {
                ...item,
                progress: Math.max(item.progress, action.progress),
                speedMbps: action.statusText ?? item.speedMbps,
                downloadedBytes:
                  action.downloadedBytes ?? item.downloadedBytes,
                totalBytes: action.totalBytes ?? item.totalBytes,
              }
            : item
        ),
      };
    }

    case 'COMPLETE_ITEM': {
      const completed = state.items.map((item) =>
        item.id === action.id
          ? {
              ...item,
              name: action.modName || item.name,
              progress: 100,
              status: 'Extracted' as const,
              speedMbps: undefined,
              errorMessage: undefined,
            }
          : item
      );
      const nextActive =
        state.activeDownloadId === action.id ? null : state.activeDownloadId;
      return promoteNextQueued(completed, nextActive, action.paused);
    }

    case 'FAIL_ITEM': {
      const failed = state.items.map((item) =>
        item.id === action.id
          ? {
              ...item,
              status: 'Error' as const,
              speedMbps: undefined,
              errorMessage: action.errorMessage,
            }
          : item
      );
      const nextActive =
        state.activeDownloadId === action.id ? null : state.activeDownloadId;
      return promoteNextQueued(failed, nextActive, action.paused);
    }

    case 'RETRY_ITEM': {
      const updated = state.items.map((item) =>
        item.id === action.id
          ? {
              ...item,
              status: 'Queued' as const,
              progress: 0,
              speedMbps: undefined,
              errorMessage: undefined,
            }
          : item
      );
      return promoteNextQueued(updated, state.activeDownloadId, action.paused);
    }

    case 'RETRY_ALL_ERRORS': {
      const updated = state.items.map((item) =>
        item.status === 'Error'
          ? {
              ...item,
              status: 'Queued' as const,
              progress: 0,
              speedMbps: undefined,
              errorMessage: undefined,
            }
          : item
      );
      return promoteNextQueued(updated, state.activeDownloadId, action.paused);
    }

    case 'REMOVE_ITEM': {
      // Removing an item must never start the rest of the queue: the user asked
      // for that one download to go away, not for the next one to begin.
      return {
        items: state.items.filter((item) => item.id !== action.id),
        activeDownloadId:
          state.activeDownloadId === action.id ? null : state.activeDownloadId,
      };
    }

    case 'CLEAR_COMPLETED': {
      return {
        ...state,
        items: state.items.filter((item) => item.status !== 'Extracted'),
      };
    }

    case 'SET_TARGET_FOLDER': {
      return {
        ...state,
        items: state.items.map((item) =>
          item.status === 'Queued'
            ? { ...item, targetFolder: action.path }
            : item
        ),
      };
    }
  }
}
