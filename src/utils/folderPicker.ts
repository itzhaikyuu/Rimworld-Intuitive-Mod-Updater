export interface NativeDialogResult {
  handled: boolean;
  path?: string;
}

/**
 * Attempts to invoke a native OS directory picker via Electron IPC.
 * Returns `{ handled: false }` in standard browser environments so
 * the caller can open the fallback directory browser modal instead.
 */
export async function tryNativeDirectoryPicker(): Promise<NativeDialogResult> {
  if (typeof window.electronAPI?.selectDirectory === 'function') {
    const selected = await window.electronAPI.selectDirectory();
    if (selected) {
      return { handled: true, path: selected };
    }
    return { handled: true };
  }

  return { handled: false };
}

export async function tryNativeSteamCmdFilePicker(): Promise<NativeDialogResult> {
  if (typeof window.electronAPI?.selectSteamCmdFile === 'function') {
    const selected = await window.electronAPI.selectSteamCmdFile();
    if (selected) {
      return { handled: true, path: selected };
    }
    return { handled: true };
  }

  return { handled: false };
}

export async function tryNativeModsConfigFilePicker(): Promise<NativeDialogResult> {
  if (typeof window.electronAPI?.selectModsConfigFile === 'function') {
    const selected = await window.electronAPI.selectModsConfigFile();
    if (selected) {
      return { handled: true, path: selected };
    }
    return { handled: true };
  }

  return { handled: false };
}

export async function pickDirectory(): Promise<string | null> {
  const res = await tryNativeDirectoryPicker();
  return res.handled && res.path ? res.path : null;
}

export async function pickModsConfigFile(): Promise<string | null> {
  const res = await tryNativeModsConfigFilePicker();
  return res.handled && res.path ? res.path : null;
}
