export interface LaunchOption {
  id: string;
  label: string;
  /** Short explanation shown on hover. */
  summary: string;
  args: string[];
  recommended?: boolean;
  conflicts?: string[];
  needsResolution?: boolean;
}

export interface LaunchResolution {
  width: number;
  height: number;
}

export const DEFAULT_LAUNCH_RESOLUTION: LaunchResolution = {
  width: 1920,
  height: 1080,
};

export const LAUNCH_OPTIONS: LaunchOption[] = [
  {
    id: 'popupwindow',
    label: 'Borderless window',
    summary:
      'Starts in a borderless window instead of exclusive fullscreen. Fixes most alt-tab black screens and makes switching monitors painless.',
    args: ['-popupwindow'],
    recommended: true,
    conflicts: ['fullscreen'],
  },
  {
    id: 'd3d11',
    label: 'Force DirectX 11',
    summary:
      'Forces the DirectX 11 renderer. Try this first if the game shows a black screen or crashes on startup with a newer GPU or driver.',
    args: ['-force-d3d11'],
    conflicts: ['d3d12', 'vulkan', 'glcore'],
  },
  {
    id: 'd3d12',
    label: 'Force DirectX 12',
    summary:
      'Forces DirectX 12. Only use on a GPU that supports it; it can be faster but is less proven than DX11.',
    args: ['-force-d3d12'],
    conflicts: ['d3d11', 'vulkan', 'glcore'],
  },
  {
    id: 'vulkan',
    label: 'Force Vulkan',
    summary:
      'Forces the Vulkan renderer. Usually the most stable choice on Linux and can help on some AMD setups.',
    args: ['-force-vulkan'],
    conflicts: ['d3d11', 'd3d12', 'glcore'],
  },
  {
    id: 'glcore',
    label: 'Force OpenGL',
    summary:
      'Forces the OpenGL renderer. Last-resort fallback for driver problems and usually slower than DX11 or Vulkan.',
    args: ['-force-glcore'],
    conflicts: ['d3d11', 'd3d12', 'vulkan'],
  },
  {
    id: 'windowed',
    label: 'Start windowed',
    summary:
      'Starts in windowed mode at the desktop resolution. Pair with borderless window for the usual multi-monitor setup.',
    args: ['-screen-fullscreen', '0'],
    conflicts: ['fullscreen'],
  },
  {
    id: 'fullscreen',
    label: 'Start fullscreen',
    summary:
      'Starts in exclusive fullscreen even if the game was last closed in a window.',
    args: ['-screen-fullscreen', '1'],
    conflicts: ['windowed', 'popupwindow'],
  },
  {
    id: 'resolution',
    label: 'Custom resolution',
    summary:
      'Overrides the startup resolution with the width and height below. In-game video settings take over once the game has loaded.',
    args: ['-screen-width', '{width}', '-screen-height', '{height}'],
    needsResolution: true,
  },
];

const RESOLUTION_MIN = 640;
const RESOLUTION_MAX = 7680;

function clampDimension(value: number): number {
  if (!Number.isFinite(value)) return RESOLUTION_MIN;
  return Math.min(RESOLUTION_MAX, Math.max(RESOLUTION_MIN, Math.round(value)));
}

/** Turns the selected option ids into the argv RimWorld receives. */
export function buildLaunchArgs(
  selected: string[],
  resolution: LaunchResolution = DEFAULT_LAUNCH_RESOLUTION
): string[] {
  const selectedIds = new Set(selected);
  const args: string[] = [];
  for (const option of LAUNCH_OPTIONS) {
    if (!selectedIds.has(option.id)) continue;
    for (const arg of option.args) {
      if (arg === '{width}') args.push(String(clampDimension(resolution.width)));
      else if (arg === '{height}')
        args.push(String(clampDimension(resolution.height)));
      else args.push(arg);
    }
  }
  return args;
}

/** Keeps mutually exclusive options apart (last choice wins). */
export function toggleLaunchOption(
  selected: string[],
  optionId: string
): string[] {
  const option = LAUNCH_OPTIONS.find((item) => item.id === optionId);
  if (!option) return selected;
  if (selected.includes(optionId)) {
    return selected.filter((id) => id !== optionId);
  }
  const blocked = new Set(option.conflicts ?? []);
  return [...selected.filter((id) => !blocked.has(id)), optionId];
}

const LAUNCH_ARG_FLAGS = new Set([
  '-popupwindow',
  '-force-d3d11',
  '-force-d3d12',
  '-force-vulkan',
  '-force-glcore',
  '-screen-fullscreen',
  '-screen-width',
  '-screen-height',
]);

/** Main-process guard: only flags and numeric values RIMU generates are allowed. */
export function isAllowedLaunchArg(arg: string): boolean {
  const normalized = arg.trim().toLowerCase();
  if (LAUNCH_ARG_FLAGS.has(normalized)) return true;
  return /^\d{1,5}$/.test(normalized);
}
