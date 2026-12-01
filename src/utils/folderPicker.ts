export interface NativeDialogResult {
  handled: boolean;
  path?: string;
}

/**
 * Attempts to invoke a native OS directory picker via Electron IPC.
 * Returns `{ handled: false }` in standard browser environments so
 * the caller can open the fallback directory browser modal instead.
 */
export async function tryNativeDirectoryPicker(
  defaultPath?: string
): Promise<NativeDialogResult> {
  if (typeof window.electronAPI?.selectDirectory === 'function') {
    const selected = await window.electronAPI.selectDirectory(defaultPath);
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

export async function tryNativeModsConfigFilePicker(
  defaultPath?: string
): Promise<NativeDialogResult> {
  if (typeof window.electronAPI?.selectModsConfigFile === 'function') {
    const selected = await window.electronAPI.selectModsConfigFile(defaultPath);
    if (selected) {
      return { handled: true, path: selected };
    }
    return { handled: true };
  }

  return { handled: false };
}

export async function pickDirectory(
  defaultPath?: string
): Promise<string | null> {
  const res = await tryNativeDirectoryPicker(defaultPath);
  return res.handled && res.path ? res.path : null;
}

export async function pickModsConfigFile(
  defaultPath?: string
): Promise<string | null> {
  const res = await tryNativeModsConfigFilePicker(defaultPath);
  return res.handled && res.path ? res.path : null;
}

export async function tryNativeRimWorldExePicker(): Promise<NativeDialogResult> {
  if (typeof window.electronAPI?.selectRimWorldExe === 'function') {
    const selected = await window.electronAPI.selectRimWorldExe();
    if (selected) {
      return { handled: true, path: selected };
    }
    return { handled: true };
  }

  return { handled: false };
}
