import type {
  AppConfig,
  ConfigUpdatePatch,
  DiskScannedMod,
  FcpCheckUpdatesResult,
  FcpReposResult,
  ProvisionInstanceInput,
  RimPyDetectionStatus,
  RimSortDetectionStatus,
  WorkshopDependencyResolution,
  WorkshopItemDetails,
} from '../types/mods';
import type {
  FsBrowseResponse,
  ResolvedModsFolderResponse,
} from '../types/electron';

export function extractWorkshopId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^\d{5,12}$/.test(trimmed)) {
    return trimmed;
  }
  const match = trimmed.match(
    /steamcommunity\.com\/(?:sharedfiles|workshop)\/filedetails\/?\?(?:[^#]*&)?id=(\d+)/i
  );
  if (match) {
    return match[1];
  }
  const generic = trimmed.match(/[?&]id=(\d{5,12})\b/);
  return generic ? generic[1] : null;
}

export const desktopApi = {
  isElectron(): boolean {
    return Boolean(window.electronAPI?.isElectron);
  },

  async getConfig(): Promise<AppConfig> {
    if (window.electronAPI) {
      return window.electronAPI.getConfig();
    }
    const res = await fetch('/api/config');
    if (!res.ok) throw new Error('Failed to load config');
    return res.json();
  },

  async saveConfig(patch: ConfigUpdatePatch) {
    if (window.electronAPI) {
      return window.electronAPI.saveConfig(patch);
    }
    const res = await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save configuration.');
    return data;
  },

  async selectDirectory(): Promise<string | null> {
    if (window.electronAPI) {
      return window.electronAPI.selectDirectory();
    }
    return null;
  },

  async selectSteamCmdFile(): Promise<string | null> {
    if (window.electronAPI) {
      return window.electronAPI.selectSteamCmdFile();
    }
    return null;
  },

  async resolveModsFolder(
    selectedPath: string
  ): Promise<ResolvedModsFolderResponse> {
    if (window.electronAPI) {
      return window.electronAPI.resolveModsFolder(selectedPath);
    }
    const res = await fetch('/api/mods-folder/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selectedPath }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Invalid directory selected.');
    return data;
  },

  async openFolder(target?: string) {
    if (window.electronAPI) {
      return window.electronAPI.openFolder(target);
    }
    const res = await fetch('/api/mods-folder/open', { method: 'POST' });
    return res.json();
  },

  async browseFs(dir?: string): Promise<FsBrowseResponse> {
    if (window.electronAPI) {
      return window.electronAPI.browseFs(dir);
    }
    const res = await fetch(
      `/api/fs/browse?dir=${encodeURIComponent(dir ?? '')}`
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to inspect directory.');
    return data;
  },

  async scanMods(): Promise<{ modsFolderPath: string; mods: DiskScannedMod[] }> {
    if (window.electronAPI) {
      return window.electronAPI.scanMods();
    }
    const res = await fetch('/api/mods/scan');
    if (!res.ok) throw new Error('Failed to scan mods folder');
    return res.json();
  },

  async deleteModFolder(folder: string): Promise<{ ok: boolean; removed: string }> {
    if (window.electronAPI) {
      return window.electronAPI.deleteModFolder(folder);
    }
    const res = await fetch(`/api/mods/${encodeURIComponent(folder)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Failed to remove mod');
    return res.json();
  },

  async fetchWorkshopDetails(workshopId: string): Promise<WorkshopItemDetails> {
    if (window.electronAPI) {
      return window.electronAPI.fetchWorkshopDetails(workshopId);
    }
    return {
      workshopId,
      title: `Workshop Mod ${workshopId}`,
      author: 'Steam Workshop',
      fileSizeLabel: 'SteamCMD',
      sizeMb: 1.0,
      requiredWorkshopIds: [],
      url: `https://steamcommunity.com/sharedfiles/filedetails/?id=${workshopId}`,
    };
  },

  async resolveWorkshopDependencies(
    workshopId: string
  ): Promise<WorkshopDependencyResolution> {
    if (window.electronAPI) {
      return window.electronAPI.resolveWorkshopDependencies(workshopId);
    }
    const details = await desktopApi.fetchWorkshopDetails(workshopId);
    return {
      rootItem: details,
      orderedDependencyIds: [],
      detailsById: { [workshopId]: details },
    };
  },

  async getFcpRepos(): Promise<FcpReposResult> {
    if (window.electronAPI) {
      return window.electronAPI.getFcpRepos();
    }
    const res = await fetch('/api/fcp/repos');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load FCP repositories.');
    return data;
  },

  async checkFcpUpdates(repos?: string[]): Promise<FcpCheckUpdatesResult> {
    if (window.electronAPI) {
      return window.electronAPI.checkFcpUpdates(repos);
    }
    const res = await fetch('/api/fcp/check-updates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repos }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Update check failed');
    return data;
  },

  async getEscpRepos(): Promise<FcpReposResult> {
    if (window.electronAPI) {
      return window.electronAPI.getEscpRepos();
    }
    throw new Error('ESCP requires Electron desktop mode.');
  },

  async checkEscpUpdates(repos?: string[]): Promise<FcpCheckUpdatesResult> {
    if (window.electronAPI) {
      return window.electronAPI.checkEscpUpdates(repos);
    }
    throw new Error('ESCP requires Electron desktop mode.');
  },

  async listInstances() {
    if (window.electronAPI) {
      return window.electronAPI.listInstances();
    }
    return {
      instancesFolder: '',
      instanceMode: false,
      activeInstanceId: '',
      instances: [],
      activeInstance: null,
    };
  },

  async createInstance(input: {
    name: string;
    modsFolderPath?: string;
    modsConfigPath?: string;
    description?: string;
    setActive?: boolean;
  }) {
    if (!window.electronAPI) {
      throw new Error('Instances require Electron desktop mode.');
    }
    return window.electronAPI.createInstance(input);
  },

  async updateInstance(input: {
    id: string;
    name?: string;
    modsFolderPath?: string;
    modsConfigPath?: string;
    description?: string;
  }) {
    if (!window.electronAPI) {
      throw new Error('Instances require Electron desktop mode.');
    }
    return window.electronAPI.updateInstance(input);
  },

  async deleteInstance(id: string) {
    if (!window.electronAPI) {
      throw new Error('Instances require Electron desktop mode.');
    }
    return window.electronAPI.deleteInstance(id);
  },

  async setActiveInstance(id: string) {
    if (!window.electronAPI) {
      throw new Error('Instances require Electron desktop mode.');
    }
    return window.electronAPI.setActiveInstance(id);
  },

  async detectRimSort(): Promise<RimSortDetectionStatus> {
    if (!window.electronAPI) {
      return {
        present: false,
        initialized: false,
        dataDir: '',
        settingsJsonPath: '',
        instancesDir: '',
        executablePath: null,
        isRunning: false,
      };
    }
    return window.electronAPI.detectRimSort();
  },

  async closeRimSort(): Promise<{ closed: boolean; error?: string }> {
    if (!window.electronAPI?.closeRimSort) {
      return { closed: false, error: 'Desktop mode required.' };
    }
    return window.electronAPI.closeRimSort();
  },

  async launchRimSort(
    executablePath?: string | null
  ): Promise<{ launched: boolean; error?: string }> {
    if (!window.electronAPI?.launchRimSort) {
      return { launched: false, error: 'Desktop mode required.' };
    }
    return window.electronAPI.launchRimSort(executablePath);
  },

  async provisionInstance(input: ProvisionInstanceInput) {
    if (!window.electronAPI) {
      throw new Error('Instance provisioning requires Electron desktop mode.');
    }
    return window.electronAPI.provisionInstance(input);
  },

  async syncInstanceToRimSort(id: string) {
    if (!window.electronAPI) {
      throw new Error('RimSort sync requires Electron desktop mode.');
    }
    return window.electronAPI.syncInstanceToRimSort(id);
  },

  async checkWorkshopUpdates(workshopIds: string[]) {
    if (!window.electronAPI) {
      return {};
    }
    return window.electronAPI.checkWorkshopUpdates(workshopIds);
  },

  async detectRimPy(): Promise<RimPyDetectionStatus> {
    if (!window.electronAPI) {
      return {
        present: false,
        initialized: false,
        dataDir: '',
        configIniPath: '',
        executablePath: null,
        isRunning: false,
      };
    }
    return window.electronAPI.detectRimPy();
  },

  async syncInstanceToRimPy(id: string) {
    if (!window.electronAPI) {
      throw new Error('RimPy sync requires Electron desktop mode.');
    }
    return window.electronAPI.syncInstanceToRimPy(id);
  },

  async checkAppUpdate() {
    if (!window.electronAPI) {
      return {
        updateAvailable: false,
        currentVersion: '1.0.0',
        latestVersion: '1.0.0',
        releaseName: '',
        downloadUrl: null,
        releaseUrl: '',
      };
    }
    return window.electronAPI.checkAppUpdate();
  },

  async installAppUpdate(downloadUrl: string) {
    if (!window.electronAPI) {
      throw new Error('Auto-update requires Electron desktop mode.');
    }
    return window.electronAPI.installAppUpdate(downloadUrl);
  },

  async migrateSingleInstall(input?: {
    name?: string;
    existingInstanceId?: string;
    backend?: 'auto' | 'rimsort' | 'rimpy' | 'standalone';
  }) {
    if (!window.electronAPI) {
      throw new Error('Migration requires Electron desktop mode.');
    }
    return window.electronAPI.migrateSingleInstall(input);
  },

  onMigrateProgress(cb: (ev: { percent: number; label: string }) => void) {
    if (!window.electronAPI?.onMigrateProgress) {
      return () => {};
    }
    return window.electronAPI.onMigrateProgress(cb);
  },
};
