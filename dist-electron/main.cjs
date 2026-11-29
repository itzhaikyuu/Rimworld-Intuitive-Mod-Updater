var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// electron/main.ts
var import_electron4 = require("electron");
var import_node_fs9 = __toESM(require("node:fs"), 1);
var import_node_path10 = __toESM(require("node:path"), 1);

// electron/appUpdater.ts
var import_electron = require("electron");
var import_node_child_process = require("node:child_process");
var import_promises = __toESM(require("node:fs/promises"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var GITHUB_LATEST_RELEASE_URL = "https://api.github.com/repos/itzhaikyuu/Rimworld-Intuative-Mod-Updater/releases/latest";
function normalizeSemver(raw) {
  const match = raw.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return [0, 0, 0];
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}
function isNewerVersion(latest, current) {
  const [lMaj, lMin, lPat] = normalizeSemver(latest);
  const [cMaj, cMin, cPat] = normalizeSemver(current);
  if (lMaj !== cMaj) return lMaj > cMaj;
  if (lMin !== cMin) return lMin > cMin;
  return lPat > cPat;
}
async function checkAppUpdate() {
  const currentVersion = import_electron.app.getVersion();
  const fallback = {
    updateAvailable: false,
    currentVersion,
    latestVersion: currentVersion,
    releaseName: "",
    downloadUrl: null,
    releaseUrl: "https://github.com/itzhaikyuu/Rimworld-Intuative-Mod-Updater/releases"
  };
  try {
    const res = await fetch(GITHUB_LATEST_RELEASE_URL, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "RIMU-App-Updater"
      },
      signal: AbortSignal.timeout(8e3)
    });
    if (!res.ok) return fallback;
    const json = await res.json();
    const latestVersion = (json.tag_name || json.name || "").trim();
    if (!latestVersion) return fallback;
    const assets = json.assets ?? [];
    const setupAsset = assets.find(
      (a) => a.name?.toLowerCase().includes("setup") && a.name?.toLowerCase().endsWith(".exe")
    ) ?? assets.find((a) => a.name?.toLowerCase().endsWith(".exe"));
    return {
      updateAvailable: isNewerVersion(latestVersion, currentVersion),
      currentVersion,
      latestVersion,
      releaseName: json.name || latestVersion,
      downloadUrl: setupAsset?.browser_download_url ?? null,
      releaseUrl: json.html_url || fallback.releaseUrl
    };
  } catch {
    return fallback;
  }
}
async function downloadAndInstallAppUpdate(downloadUrl) {
  try {
    const res = await fetch(downloadUrl, {
      headers: { "User-Agent": "RIMU-App-Updater" },
      signal: AbortSignal.timeout(12e4)
    });
    if (!res.ok) {
      return { ok: false, error: `Download failed (${res.status})` };
    }
    const arrayBuffer = await res.arrayBuffer();
    const installerPath = import_node_path.default.join(
      import_electron.app.getPath("temp"),
      "RIMU-Setup-Update.exe"
    );
    await import_promises.default.writeFile(installerPath, Buffer.from(arrayBuffer));
    const currentExe = process.execPath;
    if (process.platform === "win32") {
      const child = (0, import_node_child_process.spawn)(
        "cmd.exe",
        [
          "/c",
          `timeout /t 1 /nobreak >nul && "${installerPath}" /S && start "" "${currentExe}"`
        ],
        {
          detached: true,
          stdio: "ignore",
          windowsHide: true
        }
      );
      child.unref();
    } else {
      const child = (0, import_node_child_process.spawn)(installerPath, ["/S"], {
        detached: true,
        stdio: "ignore"
      });
      child.unref();
    }
    setTimeout(() => {
      import_electron.app.quit();
    }, 300);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// electron/config.ts
var import_electron2 = require("electron");
var import_node_fs = __toESM(require("node:fs"), 1);
var import_promises2 = __toESM(require("node:fs/promises"), 1);
var import_node_path2 = __toESM(require("node:path"), 1);
var VALID_THEMES = /* @__PURE__ */ new Set([
  "dark",
  "light",
  "fallout-pipboy",
  "fallout-vaulttec",
  "fallout-mojave",
  "skyrim-nord",
  "skyrim-daedric",
  "rimworld-rim",
  "rimworld-archotech"
]);
function getUserDataDir() {
  return import_electron2.app.getPath("userData");
}
function getConfigFilePath() {
  return import_node_path2.default.join(getUserDataDir(), "config.json");
}
function detectDefaultModsFolder() {
  const steamCandidates = [
    "C:\\Program Files (x86)\\Steam\\steamapps\\common\\RimWorld\\Mods",
    "C:\\Program Files\\Steam\\steamapps\\common\\RimWorld\\Mods",
    "D:\\SteamLibrary\\steamapps\\common\\RimWorld\\Mods",
    "E:\\SteamLibrary\\steamapps\\common\\RimWorld\\Mods",
    "F:\\SteamLibrary\\steamapps\\common\\RimWorld\\Mods"
  ];
  for (const candidate of steamCandidates) {
    if (import_node_fs.default.existsSync(candidate)) {
      return candidate;
    }
    const parentRimWorld = import_node_path2.default.dirname(candidate);
    if (import_node_fs.default.existsSync(import_node_path2.default.join(parentRimWorld, "RimWorldWin64.exe"))) {
      return candidate;
    }
  }
  return import_node_path2.default.join(getUserDataDir(), "RimWorld", "Mods");
}
function getDefaultInstancesFolder() {
  try {
    return import_node_path2.default.join(import_electron2.app.getPath("documents"), "RimWorld Mod Updater", "Instances");
  } catch {
    return import_node_path2.default.join(getUserDataDir(), "instances");
  }
}
function getDefaultConfig() {
  return {
    modsFolderPath: detectDefaultModsFolder(),
    modsConfigPath: "",
    steamCmdPath: "C:\\steamcmd\\steamcmd.exe",
    theme: "dark",
    githubToken: "",
    backupUpdatedMods: true,
    autoDownloadDependencies: true,
    instanceMode: false,
    activeInstanceId: "",
    instancesFolder: getDefaultInstancesFolder(),
    instanceBackend: "auto",
    autoProvisionInstances: true,
    hasCompletedSetup: false
  };
}
async function ensureDir(dirPath) {
  await import_promises2.default.mkdir(dirPath, { recursive: true });
}
async function writeConfig(cfg) {
  const userDataDir = getUserDataDir();
  await ensureDir(userDataDir);
  await import_promises2.default.writeFile(getConfigFilePath(), JSON.stringify(cfg, null, 2), "utf-8");
}
async function readConfig() {
  const defaults = getDefaultConfig();
  const configFile = getConfigFilePath();
  try {
    const raw = await import_promises2.default.readFile(configFile, "utf-8");
    const parsed = JSON.parse(raw);
    const merged = {
      modsFolderPath: typeof parsed.modsFolderPath === "string" && parsed.modsFolderPath.trim() ? parsed.modsFolderPath.trim() : defaults.modsFolderPath,
      modsConfigPath: typeof parsed.modsConfigPath === "string" ? parsed.modsConfigPath.trim() : "",
      steamCmdPath: typeof parsed.steamCmdPath === "string" && parsed.steamCmdPath.trim() ? parsed.steamCmdPath.trim() : defaults.steamCmdPath,
      theme: VALID_THEMES.has(parsed.theme) ? parsed.theme : "dark",
      githubToken: typeof parsed.githubToken === "string" ? parsed.githubToken : "",
      backupUpdatedMods: typeof parsed.backupUpdatedMods === "boolean" ? parsed.backupUpdatedMods : true,
      autoDownloadDependencies: typeof parsed.autoDownloadDependencies === "boolean" ? parsed.autoDownloadDependencies : true,
      instanceMode: typeof parsed.instanceMode === "boolean" ? parsed.instanceMode : false,
      activeInstanceId: typeof parsed.activeInstanceId === "string" ? parsed.activeInstanceId.trim() : "",
      instancesFolder: typeof parsed.instancesFolder === "string" && parsed.instancesFolder.trim() ? parsed.instancesFolder.trim() : defaults.instancesFolder,
      instanceBackend: parsed.instanceBackend === "rimsort" || parsed.instanceBackend === "rimpy" || parsed.instanceBackend === "standalone" || parsed.instanceBackend === "auto" ? parsed.instanceBackend : "auto",
      autoProvisionInstances: typeof parsed.autoProvisionInstances === "boolean" ? parsed.autoProvisionInstances : true,
      hasCompletedSetup: typeof parsed.hasCompletedSetup === "boolean" ? parsed.hasCompletedSetup : false,
      showCollabProjects: typeof parsed.showCollabProjects === "boolean" ? parsed.showCollabProjects : false,
      language: typeof parsed.language === "string" && ["en", "zh", "ru", "es", "de", "ja"].includes(parsed.language) ? parsed.language : "en"
    };
    await ensureDir(merged.modsFolderPath);
    return merged;
  } catch {
    await ensureDir(defaults.modsFolderPath);
    await writeConfig(defaults);
    return defaults;
  }
}
function sanitizePublicConfig(cfg) {
  const token = cfg.githubToken.trim();
  const hasToken = token.length > 0;
  const masked = hasToken ? token.length <= 8 ? "\u2022".repeat(8) : `${token.slice(0, 4)}${"\u2022".repeat(Math.max(8, token.length - 8))}${token.slice(-4)}` : "";
  return {
    modsFolderPath: cfg.modsFolderPath,
    modsConfigPath: cfg.modsConfigPath,
    steamCmdPath: cfg.steamCmdPath,
    theme: cfg.theme,
    backupUpdatedMods: cfg.backupUpdatedMods,
    autoDownloadDependencies: cfg.autoDownloadDependencies,
    hasGithubToken: hasToken,
    githubTokenMasked: masked,
    instanceMode: cfg.instanceMode,
    activeInstanceId: cfg.activeInstanceId,
    instancesFolder: cfg.instancesFolder,
    instanceBackend: cfg.instanceBackend,
    autoProvisionInstances: cfg.autoProvisionInstances,
    hasCompletedSetup: cfg.hasCompletedSetup,
    showCollabProjects: cfg.showCollabProjects,
    language: cfg.language ?? "en"
  };
}
async function resolveRimWorldModsFolder(rawInput) {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error("Folder path cannot be empty.");
  }
  const normalized = import_node_path2.default.resolve(trimmed);
  let exists = false;
  try {
    const stat = await import_promises2.default.stat(normalized);
    if (!stat.isDirectory()) {
      throw new Error("Selected path is not a directory.");
    }
    exists = true;
  } catch (err) {
    const nodeErr = err;
    if (nodeErr.code !== "ENOENT") {
      throw err;
    }
  }
  let autoResolvedFromExe = false;
  let targetPath = normalized;
  if (exists) {
    const exePath = import_node_path2.default.join(normalized, "RimWorldWin64.exe");
    if (import_node_fs.default.existsSync(exePath)) {
      autoResolvedFromExe = true;
      targetPath = import_node_path2.default.join(normalized, "Mods");
    }
  }
  let createdModsDir = false;
  if (!import_node_fs.default.existsSync(targetPath)) {
    await ensureDir(targetPath);
    createdModsDir = true;
  }
  return {
    resolvedPath: targetPath,
    autoResolvedFromExe,
    createdModsDir
  };
}

// electron/collabProject.ts
var import_node_child_process3 = require("node:child_process");
var import_node_fs5 = __toESM(require("node:fs"), 1);
var import_promises6 = __toESM(require("node:fs/promises"), 1);
var import_node_path6 = __toESM(require("node:path"), 1);
var import_node_util2 = require("node:util");

// electron/instances.ts
var import_node_fs3 = __toESM(require("node:fs"), 1);
var import_promises4 = __toESM(require("node:fs/promises"), 1);
var import_node_path4 = __toESM(require("node:path"), 1);

// electron/rimsort.ts
var import_node_child_process2 = require("node:child_process");
var import_node_fs2 = __toESM(require("node:fs"), 1);
var import_promises3 = __toESM(require("node:fs/promises"), 1);
var import_node_os = __toESM(require("node:os"), 1);
var import_node_path3 = __toESM(require("node:path"), 1);
var import_node_util = require("node:util");
var execFileAsync = (0, import_node_util.promisify)(import_node_child_process2.execFile);
function getRimSortDataDir(platform = process.platform) {
  if (platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || import_node_path3.default.join(import_node_os.default.homedir(), "AppData", "Local");
    return import_node_path3.default.join(localAppData, "RimSort");
  }
  if (platform === "darwin") {
    return import_node_path3.default.join(import_node_os.default.homedir(), "Library", "Application Support", "RimSort");
  }
  const xdgDataHome = process.env.XDG_DATA_HOME || import_node_path3.default.join(import_node_os.default.homedir(), ".local", "share");
  return import_node_path3.default.join(xdgDataHome, "RimSort");
}
function getStandardRimSortExecutableCandidates(platform = process.platform) {
  const candidates = [];
  const exeNames = platform === "win32" ? ["RimSort.exe"] : ["RimSort", "rimsort"];
  const pathEnv = process.env.PATH || "";
  if (pathEnv) {
    for (const dir of pathEnv.split(import_node_path3.default.delimiter)) {
      const trimmed = dir.trim();
      if (!trimmed) continue;
      for (const exeName of exeNames) {
        candidates.push(import_node_path3.default.join(trimmed, exeName));
      }
    }
  }
  if (platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || import_node_path3.default.join(import_node_os.default.homedir(), "AppData", "Local");
    const programFiles = process.env.ProgramFiles || "C:\\Program Files";
    const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    candidates.push(
      import_node_path3.default.join(localAppData, "Programs", "RimSort", "RimSort.exe"),
      import_node_path3.default.join(localAppData, "RimSort", "RimSort.exe"),
      import_node_path3.default.join(programFiles, "RimSort", "RimSort.exe"),
      import_node_path3.default.join(programFilesX86, "RimSort", "RimSort.exe"),
      "C:\\RimSort\\RimSort.exe",
      "D:\\RimSort\\RimSort.exe"
    );
  } else if (platform === "darwin") {
    candidates.push(
      "/Applications/RimSort.app/Contents/MacOS/RimSort",
      "/Applications/RimSort.app",
      import_node_path3.default.join(import_node_os.default.homedir(), "Applications", "RimSort.app", "Contents", "MacOS", "RimSort"),
      import_node_path3.default.join(import_node_os.default.homedir(), "Applications", "RimSort.app")
    );
  } else {
    candidates.push(
      "/usr/bin/rimsort",
      "/usr/local/bin/rimsort",
      import_node_path3.default.join(import_node_os.default.homedir(), ".local", "bin", "rimsort"),
      "/opt/RimSort/RimSort",
      import_node_path3.default.join(import_node_os.default.homedir(), "Applications", "RimSort.AppImage")
    );
  }
  return Array.from(new Set(candidates));
}
function findRimSortExecutable(platform = process.platform) {
  for (const candidate of getStandardRimSortExecutableCandidates(platform)) {
    try {
      if (import_node_fs2.default.existsSync(candidate)) {
        return candidate;
      }
    } catch {
    }
  }
  return null;
}
async function isRimSortRunning(platform = process.platform) {
  try {
    if (platform === "win32") {
      const { stdout: stdout2 } = await execFileAsync(
        "tasklist",
        ["/FI", "IMAGENAME eq RimSort.exe", "/FO", "CSV", "/NH"],
        { windowsHide: true, timeout: 4e3 }
      );
      return stdout2.toLowerCase().includes("rimsort.exe");
    }
    const { stdout } = await execFileAsync("pgrep", ["-i", "-x", "rimsort"], {
      timeout: 4e3
    });
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}
async function detectRimSort() {
  const dataDir = getRimSortDataDir();
  const settingsJsonPath = import_node_path3.default.join(dataDir, "settings.json");
  const instancesDir = import_node_path3.default.join(dataDir, "instances");
  let hasSettings = false;
  let hasInstancesDir = false;
  try {
    hasSettings = import_node_fs2.default.existsSync(settingsJsonPath) && import_node_fs2.default.statSync(settingsJsonPath).isFile();
  } catch {
    hasSettings = false;
  }
  try {
    hasInstancesDir = import_node_fs2.default.existsSync(instancesDir) && import_node_fs2.default.statSync(instancesDir).isDirectory();
  } catch {
    hasInstancesDir = false;
  }
  const initialized = hasSettings || hasInstancesDir;
  const executablePath = findRimSortExecutable();
  const present = initialized || Boolean(executablePath);
  const isRunning = present ? await isRimSortRunning() : false;
  return {
    present,
    initialized,
    dataDir,
    settingsJsonPath,
    instancesDir,
    executablePath,
    isRunning
  };
}
async function closeRimSort() {
  const platform = process.platform;
  try {
    if (platform === "win32") {
      await execFileAsync("taskkill", ["/IM", "RimSort.exe", "/F"], {
        windowsHide: true,
        timeout: 5e3
      });
    } else {
      await execFileAsync("pkill", ["-i", "-x", "rimsort"], {
        timeout: 5e3
      });
    }
    await new Promise((r) => setTimeout(r, 500));
    return { closed: !await isRimSortRunning() };
  } catch (err) {
    return {
      closed: !await isRimSortRunning(),
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
function launchRimSort(executablePath) {
  const exe = executablePath || findRimSortExecutable();
  if (!exe || !import_node_fs2.default.existsSync(exe)) {
    return { launched: false, error: "RimSort executable not found." };
  }
  try {
    const child = (0, import_node_child_process2.spawn)(exe, [], {
      detached: true,
      stdio: "ignore",
      windowsHide: false
    });
    child.unref();
    return { launched: true };
  } catch (err) {
    return {
      launched: false,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
function normalizeRunArgs(existingArgs, saveDataDir) {
  const list = Array.isArray(existingArgs) ? existingArgs.filter((v) => typeof v === "string") : typeof existingArgs === "string" && existingArgs.trim() ? existingArgs.trim().split(/\s+/) : [];
  const filtered = [];
  for (let i = 0; i < list.length; i += 1) {
    const arg = list[i].trim();
    if (!arg) continue;
    const lower = arg.toLowerCase();
    if (lower.startsWith("-savedatafolder=")) {
      continue;
    }
    if (lower === "-savedatafolder") {
      if (i + 1 < list.length && !list[i + 1].startsWith("-")) {
        i += 1;
      }
      continue;
    }
    filtered.push(arg);
  }
  filtered.push(`-savedatafolder=${saveDataDir}`);
  return filtered;
}
async function registerInstanceInRimSortSettings(params) {
  const dataDir = params.dataDir || getRimSortDataDir();
  const settingsJsonPath = import_node_path3.default.join(dataDir, "settings.json");
  const running = await isRimSortRunning();
  if (running) {
    return {
      updated: false,
      settingsJsonPath,
      skippedReason: "rimsort_running",
      warning: "RimSort is currently running. Skipped updating RimSort settings.json to prevent RimSort from overwriting changes on exit. Close RimSort and click Sync to RimSort."
    };
  }
  let settingsObj = {};
  if (import_node_fs2.default.existsSync(settingsJsonPath)) {
    try {
      const raw = await import_promises3.default.readFile(settingsJsonPath, "utf-8");
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return {
          updated: false,
          settingsJsonPath,
          skippedReason: "malformed_settings",
          warning: "RimSort settings.json has an unexpected root structure. Skipped modifying it to avoid data loss."
        };
      }
      settingsObj = parsed;
    } catch (err) {
      return {
        updated: false,
        settingsJsonPath,
        skippedReason: "malformed_settings",
        warning: `RimSort settings.json could not be parsed (${err.message}). Skipped modifying it.`
      };
    }
  }
  const existingInstances = settingsObj.instances && typeof settingsObj.instances === "object" && !Array.isArray(settingsObj.instances) ? settingsObj.instances : {};
  const templateSource = existingInstances.Default ?? Object.values(existingInstances).find(
    (entry2) => entry2 && typeof entry2 === "object"
  ) ?? {};
  const clonedTemplate = JSON.parse(
    JSON.stringify(templateSource)
  );
  const templateGameFolder = typeof clonedTemplate.game_folder === "string" ? clonedTemplate.game_folder : "";
  const templateWorkshopFolder = typeof clonedTemplate.workshop_folder === "string" ? clonedTemplate.workshop_folder : "";
  const entry = {
    ...clonedTemplate,
    name: params.instanceName,
    local_folder: params.modsDir,
    config_folder: params.configDir,
    game_folder: params.gameFolder || templateGameFolder,
    workshop_folder: params.workshopFolder || templateWorkshopFolder,
    run_args: normalizeRunArgs(clonedTemplate.run_args, params.saveDataDir)
  };
  const nextInstances = {
    ...existingInstances,
    [params.instanceName]: entry
  };
  const nextSettings = {
    ...settingsObj,
    instances: nextInstances
  };
  if (params.setActive !== false) {
    nextSettings.current_instance = params.instanceName;
    nextSettings.current_instance_path = params.instanceRoot;
  }
  try {
    await import_promises3.default.mkdir(dataDir, { recursive: true });
    await import_promises3.default.writeFile(
      settingsJsonPath,
      JSON.stringify(nextSettings, null, 2),
      "utf-8"
    );
    return {
      updated: true,
      settingsJsonPath
    };
  } catch (err) {
    return {
      updated: false,
      settingsJsonPath,
      skippedReason: "write_error",
      warning: `Failed to write RimSort settings.json: ${err.message}`
    };
  }
}
async function readRimSortInstancesSnapshot(dataDir = getRimSortDataDir()) {
  const settingsJsonPath = import_node_path3.default.join(dataDir, "settings.json");
  if (!import_node_fs2.default.existsSync(settingsJsonPath)) return null;
  try {
    const raw = await import_promises3.default.readFile(settingsJsonPath, "utf-8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const currentInstance = typeof parsed.current_instance === "string" ? parsed.current_instance.trim() : "";
    const instances = [];
    if (parsed.instances && typeof parsed.instances === "object") {
      for (const [key, val] of Object.entries(parsed.instances)) {
        if (!val || typeof val !== "object") continue;
        const name = typeof val.name === "string" && val.name.trim() ? val.name.trim() : key;
        const localFolder = typeof val.local_folder === "string" ? val.local_folder.trim() : "";
        const configFolder = typeof val.config_folder === "string" ? val.config_folder.trim() : "";
        if (name && localFolder) {
          instances.push({ name, localFolder, configFolder });
        }
      }
    }
    return { currentInstance, instances };
  } catch {
    return null;
  }
}
function watchRimSortSettings(onChanged, dataDir = getRimSortDataDir()) {
  if (!import_node_fs2.default.existsSync(dataDir)) {
    return () => {
    };
  }
  const settingsJsonPath = import_node_path3.default.join(dataDir, "settings.json");
  let lastMtimeMs = 0;
  try {
    if (import_node_fs2.default.existsSync(settingsJsonPath)) {
      lastMtimeMs = import_node_fs2.default.statSync(settingsJsonPath).mtimeMs;
    }
  } catch {
    lastMtimeMs = 0;
  }
  let debounceTimer = null;
  const triggerIfChanged = () => {
    try {
      if (!import_node_fs2.default.existsSync(settingsJsonPath)) return;
      const mtimeMs = import_node_fs2.default.statSync(settingsJsonPath).mtimeMs;
      if (mtimeMs === lastMtimeMs) return;
      lastMtimeMs = mtimeMs;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        onChanged();
      }, 300);
    } catch {
    }
  };
  let watcher = null;
  try {
    watcher = import_node_fs2.default.watch(dataDir, (_eventType, filename) => {
      if (filename && filename.toString().toLowerCase() !== "settings.json") {
        return;
      }
      triggerIfChanged();
    });
  } catch {
    watcher = null;
  }
  const pollTimer = setInterval(triggerIfChanged, 2e3);
  return () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    clearInterval(pollTimer);
    watcher?.close();
  };
}
async function removeInstanceFromRimSortSettings(instanceName, dataDir = getRimSortDataDir()) {
  const settingsJsonPath = import_node_path3.default.join(dataDir, "settings.json");
  if (!import_node_fs2.default.existsSync(settingsJsonPath)) {
    return { updated: false, settingsJsonPath };
  }
  if (await isRimSortRunning()) {
    return {
      updated: false,
      settingsJsonPath,
      skippedReason: "rimsort_running",
      warning: "RimSort is currently running. Skipped removing instance from RimSort settings.json."
    };
  }
  try {
    const raw = await import_promises3.default.readFile(settingsJsonPath, "utf-8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.instances || typeof parsed.instances !== "object") {
      return { updated: false, settingsJsonPath };
    }
    const instances = { ...parsed.instances };
    if (!(instanceName in instances)) {
      return { updated: false, settingsJsonPath };
    }
    delete instances[instanceName];
    const nextSettings = { ...parsed, instances };
    if (parsed.current_instance === instanceName) {
      const fallbackName = Object.keys(instances)[0] ?? "Default";
      nextSettings.current_instance = fallbackName;
      nextSettings.current_instance_path = "";
    }
    await import_promises3.default.writeFile(
      settingsJsonPath,
      JSON.stringify(nextSettings, null, 2),
      "utf-8"
    );
    return { updated: true, settingsJsonPath };
  } catch (err) {
    return {
      updated: false,
      settingsJsonPath,
      skippedReason: "write_error",
      warning: err.message
    };
  }
}

// electron/instances.ts
function getInstancesFilePath(instancesFolder) {
  return import_node_path4.default.join(instancesFolder, "instances.json");
}
function sanitizeFolderSegment(name) {
  const cleaned = name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return cleaned || `instance-${Date.now()}`;
}
async function loadInstancesFromFolder(instancesFolder) {
  await ensureDir(instancesFolder);
  const filePath = getInstancesFilePath(instancesFolder);
  if (!import_node_fs3.default.existsSync(filePath)) {
    return [];
  }
  try {
    const raw = await import_promises4.default.readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.instances)) return [];
    return parsed.instances.filter(
      (item) => Boolean(item) && typeof item.id === "string" && typeof item.name === "string" && typeof item.modsFolderPath === "string"
    );
  } catch {
    return [];
  }
}
async function saveInstancesToFolder(instancesFolder, instances) {
  await ensureDir(instancesFolder);
  const filePath = getInstancesFilePath(instancesFolder);
  const payload = { instances };
  await import_promises4.default.writeFile(filePath, JSON.stringify(payload, null, 2), "utf-8");
}
async function listInstances() {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const activeInstance = instances.find((i) => i.id === cfg.activeInstanceId) ?? instances[0] ?? null;
  if (activeInstance && activeInstance.id !== cfg.activeInstanceId) {
    await writeConfig({ ...cfg, activeInstanceId: activeInstance.id });
  }
  return {
    instancesFolder: cfg.instancesFolder,
    instanceMode: cfg.instanceMode,
    activeInstanceId: activeInstance?.id ?? "",
    instances,
    activeInstance
  };
}
async function createInstance(input) {
  const name = input.name.trim();
  if (!name) {
    throw new Error("Instance name cannot be empty.");
  }
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const safeSlug = sanitizeFolderSegment(name);
  const id = `${safeSlug.toLowerCase()}-${Date.now().toString(36)}`;
  let modsFolderPath = input.modsFolderPath?.trim() || "";
  if (!modsFolderPath) {
    modsFolderPath = import_node_path4.default.join(cfg.instancesFolder, safeSlug, "Mods");
  } else {
    const resolved = await resolveRimWorldModsFolder(modsFolderPath);
    modsFolderPath = resolved.resolvedPath;
  }
  await ensureDir(modsFolderPath);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const newInstance = {
    id,
    name,
    modsFolderPath,
    modsConfigPath: input.modsConfigPath?.trim() || "",
    description: input.description?.trim() || "",
    createdAt: now,
    updatedAt: now
  };
  const nextInstances = [...instances, newInstance];
  await saveInstancesToFolder(cfg.instancesFolder, nextInstances);
  const shouldActivate = input.setActive === true || !cfg.activeInstanceId || instances.length === 0;
  const nextActiveId = shouldActivate ? newInstance.id : cfg.activeInstanceId;
  if (nextActiveId !== cfg.activeInstanceId) {
    await writeConfig({ ...cfg, activeInstanceId: nextActiveId });
  }
  return {
    instance: newInstance,
    instances: nextInstances,
    activeInstanceId: nextActiveId
  };
}
async function updateInstance(input) {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const idx = instances.findIndex((i) => i.id === input.id);
  if (idx === -1) {
    throw new Error("Instance not found.");
  }
  const existing = instances[idx];
  const nextName = typeof input.name === "string" && input.name.trim() ? input.name.trim() : existing.name;
  let nextModsFolder = existing.modsFolderPath;
  if (typeof input.modsFolderPath === "string" && input.modsFolderPath.trim()) {
    const resolved = await resolveRimWorldModsFolder(input.modsFolderPath);
    nextModsFolder = resolved.resolvedPath;
    await ensureDir(nextModsFolder);
  }
  const updated = {
    ...existing,
    name: nextName,
    modsFolderPath: nextModsFolder,
    modsConfigPath: typeof input.modsConfigPath === "string" ? input.modsConfigPath.trim() : existing.modsConfigPath,
    description: typeof input.description === "string" ? input.description.trim() : existing.description,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  const nextInstances = [...instances];
  nextInstances[idx] = updated;
  await saveInstancesToFolder(cfg.instancesFolder, nextInstances);
  return { instance: updated, instances: nextInstances };
}
async function deleteInstance(id) {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const target = instances.find((i) => i.id === id);
  const nextInstances = instances.filter((i) => i.id !== id);
  await saveInstancesToFolder(cfg.instancesFolder, nextInstances);
  if (target) {
    await removeInstanceFromRimSortSettings(target.name).catch(() => {
    });
    try {
      const modsDir = import_node_path4.default.resolve(target.modsFolderPath);
      const instanceRoot = import_node_path4.default.dirname(modsDir);
      const isIsolatedInstance = import_node_path4.default.basename(modsDir).toLowerCase() === "mods" && import_node_path4.default.basename(import_node_path4.default.dirname(instanceRoot)).toLowerCase() === "instances" && modsDir.toLowerCase() !== import_node_path4.default.resolve(cfg.modsFolderPath).toLowerCase();
      if (isIsolatedInstance && import_node_fs3.default.existsSync(instanceRoot)) {
        await import_promises4.default.rm(instanceRoot, { recursive: true, force: true });
      }
    } catch {
    }
  }
  let nextActiveId = cfg.activeInstanceId;
  if (cfg.activeInstanceId === id) {
    nextActiveId = nextInstances[0]?.id ?? "";
    await writeConfig({ ...cfg, activeInstanceId: nextActiveId });
  }
  return {
    instances: nextInstances,
    activeInstanceId: nextActiveId
  };
}
async function setActiveInstance(id) {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const target = instances.find((i) => i.id === id) ?? null;
  if (!target) {
    throw new Error("Selected instance does not exist.");
  }
  await writeConfig({ ...cfg, activeInstanceId: target.id });
  return {
    activeInstance: target,
    activeInstanceId: target.id
  };
}
async function resolveEffectivePaths(cfgOverride) {
  const cfg = cfgOverride ?? await readConfig();
  if (cfg.instanceMode) {
    const instances = await loadInstancesFromFolder(cfg.instancesFolder);
    const active = instances.find((i) => i.id === cfg.activeInstanceId) ?? instances[0] ?? null;
    if (active) {
      await ensureDir(active.modsFolderPath);
      return {
        modsFolderPath: active.modsFolderPath,
        modsConfigPath: active.modsConfigPath || cfg.modsConfigPath,
        activeInstance: active
      };
    }
  }
  await ensureDir(cfg.modsFolderPath);
  return {
    modsFolderPath: cfg.modsFolderPath,
    modsConfigPath: cfg.modsConfigPath,
    activeInstance: null
  };
}

// electron/mods.ts
var import_node_fs4 = __toESM(require("node:fs"), 1);
var import_promises5 = __toESM(require("node:fs/promises"), 1);
var import_node_os2 = __toESM(require("node:os"), 1);
var import_node_path5 = __toESM(require("node:path"), 1);
function getDefaultRimWorldModsConfigPath() {
  const userProfile = process.env.USERPROFILE || import_node_os2.default.homedir();
  return import_node_path5.default.join(
    userProfile,
    "AppData",
    "LocalLow",
    "Ludeon Studios",
    "RimWorld by Ludeon Studios",
    "Config",
    "ModsConfig.xml"
  );
}
function resolveModsConfigPath(configuredPath) {
  const trimmed = configuredPath?.trim();
  if (trimmed) {
    try {
      if (import_node_fs4.default.existsSync(trimmed) && import_node_fs4.default.statSync(trimmed).isFile()) {
        return trimmed;
      }
    } catch {
    }
  }
  return getDefaultRimWorldModsConfigPath();
}
async function readActiveModPackageIds(configuredPath) {
  const modsConfigPath = resolveModsConfigPath(configuredPath);
  if (!import_node_fs4.default.existsSync(modsConfigPath)) {
    return { found: false, path: modsConfigPath, activePackageIds: /* @__PURE__ */ new Set() };
  }
  try {
    const xml = await import_promises5.default.readFile(modsConfigPath, "utf-8");
    const activeBlockMatch = xml.match(
      /<activeMods>([\s\S]*?)<\/activeMods>/i
    );
    const activePackageIds = /* @__PURE__ */ new Set();
    if (activeBlockMatch) {
      const liMatches = activeBlockMatch[1].matchAll(/<li>([\s\S]*?)<\/li>/gi);
      for (const m of liMatches) {
        const pkg = m[1].trim().toLowerCase();
        if (pkg) {
          activePackageIds.add(pkg);
        }
      }
    }
    return { found: true, path: modsConfigPath, activePackageIds };
  } catch {
    return { found: false, path: modsConfigPath, activePackageIds: /* @__PURE__ */ new Set() };
  }
}
function isConfinedChild(baseDir, childName) {
  if (!childName || childName.includes("/") || childName.includes("\\")) {
    return null;
  }
  const normalizedBase = import_node_path5.default.resolve(baseDir);
  const resolved = import_node_path5.default.resolve(normalizedBase, childName);
  if (!resolved.startsWith(normalizedBase + import_node_path5.default.sep)) {
    return null;
  }
  return resolved;
}
function extractXmlTag(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? match[1].trim() : "";
}
function extractSupportedVersions(xml) {
  const blockMatch = xml.match(/<supportedVersions>([\s\S]*?)<\/supportedVersions>/i);
  if (!blockMatch) return ["1.5"];
  const items = Array.from(blockMatch[1].matchAll(/<li>(.*?)<\/li>/gi)).map(
    (m) => m[1].trim()
  );
  return items.length > 0 ? items : ["1.5"];
}
function parseDependencyBlocks(xmlBlock) {
  const deps = [];
  const liMatches = xmlBlock.matchAll(/<li>([\s\S]*?)<\/li>/gi);
  for (const match of liMatches) {
    const inner = match[1];
    const packageId = extractXmlTag(inner, "packageId");
    const displayName = extractXmlTag(inner, "displayName") || packageId;
    const steamWorkshopUrl = extractXmlTag(inner, "steamWorkshopUrl") || void 0;
    const downloadUrl = extractXmlTag(inner, "downloadUrl") || void 0;
    const urlForId = steamWorkshopUrl || downloadUrl || "";
    const idMatch = urlForId.match(/[?&]id=(\d+)/);
    if (packageId || displayName) {
      deps.push({
        packageId: packageId || displayName,
        displayName: displayName || packageId,
        steamWorkshopUrl: steamWorkshopUrl || downloadUrl,
        workshopId: idMatch ? idMatch[1] : void 0
      });
    }
  }
  return deps;
}
function parseAboutXml(xml, fallbackName) {
  const name = extractXmlTag(xml, "name") || fallbackName;
  const author = extractXmlTag(xml, "author") || "Unknown Author";
  const packageId = extractXmlTag(xml, "packageId") || `local.${fallbackName.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  const version = extractXmlTag(xml, "modVersion") || "1.0.0";
  const supportedVersions = extractSupportedVersions(xml);
  const description = extractXmlTag(xml, "description") || "";
  const depMap = /* @__PURE__ */ new Map();
  const modDepsMatch = xml.match(/<modDependencies>([\s\S]*?)<\/modDependencies>/i);
  if (modDepsMatch) {
    for (const dep of parseDependencyBlocks(modDepsMatch[1])) {
      depMap.set(dep.packageId.toLowerCase(), dep);
    }
  }
  const byVerMatch = xml.match(
    /<modDependenciesByVersion>([\s\S]*?)<\/modDependenciesByVersion>/i
  );
  if (byVerMatch) {
    for (const dep of parseDependencyBlocks(byVerMatch[1])) {
      const key = dep.packageId.toLowerCase();
      if (!depMap.has(key)) {
        depMap.set(key, dep);
      }
    }
  }
  return {
    name,
    author,
    packageId,
    version,
    supportedVersions,
    description,
    dependencies: Array.from(depMap.values())
  };
}
async function readModAboutXml(modDir, fallbackName) {
  const aboutPath = import_node_path5.default.join(modDir, "About", "About.xml");
  if (!import_node_fs4.default.existsSync(aboutPath)) {
    return null;
  }
  const xml = await import_promises5.default.readFile(aboutPath, "utf-8");
  return parseAboutXml(xml, fallbackName);
}
async function scanModsFolder(modsFolderPath, configuredModsConfigPath) {
  await ensureDir(modsFolderPath);
  const [{ activePackageIds }, entries] = await Promise.all([
    readActiveModPackageIds(configuredModsConfigPath),
    import_promises5.default.readdir(modsFolderPath, { withFileTypes: true })
  ]);
  const modEntries = entries.filter(
    (entry) => entry.isDirectory() && !entry.name.startsWith(".")
  );
  const scanned = await Promise.all(
    modEntries.map(async (entry) => {
      const modDir = import_node_path5.default.join(modsFolderPath, entry.name);
      let name = entry.name;
      let author = "Unknown Author";
      let packageId = `local.${entry.name.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
      let version = "1.0.0";
      let supportedVersions = ["1.5"];
      let description = `Local mod folder inside ${modsFolderPath}`;
      let dependencies = [];
      const [parsed, st] = await Promise.all([
        readModAboutXml(modDir, entry.name),
        import_promises5.default.stat(modDir)
      ]);
      if (parsed) {
        name = parsed.name;
        author = parsed.author;
        packageId = parsed.packageId;
        version = parsed.version;
        supportedVersions = parsed.supportedVersions;
        description = parsed.description || description;
        dependencies = parsed.dependencies.map(
          (d) => d.workshopId ? `${d.displayName} (${d.packageId} \xB7 ${d.workshopId})` : `${d.displayName} (${d.packageId})`
        );
      }
      const enabled = activePackageIds.has(packageId.trim().toLowerCase());
      return {
        folder: entry.name,
        name,
        author,
        packageId,
        version,
        supportedVersions,
        description,
        sizeLabel: "\u2014",
        sizeMb: 0,
        updated: st.mtime.toISOString().slice(0, 16).replace("T", " "),
        isFcp: entry.name.startsWith("FCP-"),
        hasGit: import_node_fs4.default.existsSync(import_node_path5.default.join(modDir, ".git")),
        enabled,
        dependencies
      };
    })
  );
  return scanned;
}
async function deleteModFolder(modsFolderPath, folder) {
  const trimmed = folder.trim();
  if (!/^[A-Za-z0-9._-]+$/.test(trimmed)) {
    throw new Error("Invalid mod folder name.");
  }
  const target = isConfinedChild(modsFolderPath, trimmed);
  if (!target) {
    throw new Error("Invalid mod folder path.");
  }
  await import_promises5.default.rm(target, { recursive: true, force: true });
  return trimmed;
}
async function browseDirectory(modsFolderPath, requestedDir) {
  const requested = requestedDir && requestedDir.trim() ? import_node_path5.default.resolve(requestedDir) : modsFolderPath;
  const entries = await import_promises5.default.readdir(requested, { withFileTypes: true });
  const directories = entries.filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => ({
    name: e.name,
    path: import_node_path5.default.join(requested, e.name)
  })).sort((a, b) => a.name.localeCompare(b.name));
  const hasRimWorldExe = entries.some(
    (e) => e.isFile() && e.name.toLowerCase() === "rimworldwin64.exe"
  );
  const parent = import_node_path5.default.dirname(requested);
  return {
    currentDir: requested,
    parentDir: parent !== requested ? parent : null,
    hasRimWorldExe,
    directories,
    quickPaths: [
      { label: "Detected RimWorld Mods", path: detectDefaultModsFolder() },
      { label: "Active Mods Folder", path: modsFolderPath },
      { label: "Home Directory", path: import_node_os2.default.homedir() }
    ]
  };
}
async function installStagingModToModsFolder(params) {
  const { stagingModDir, modsFolderPath, modId, backupUpdatedMods } = params;
  const destDir = isConfinedChild(modsFolderPath, modId);
  if (!destDir) {
    throw new Error(`Invalid destination mod ID: ${modId}`);
  }
  await ensureDir(modsFolderPath);
  let backedUpPath;
  if (import_node_fs4.default.existsSync(destDir)) {
    if (backupUpdatedMods) {
      const backupRoot = import_node_path5.default.join(getUserDataDir(), "backups");
      await ensureDir(backupRoot);
      const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
      backedUpPath = import_node_path5.default.join(backupRoot, `${modId}-${stamp}`);
      await import_promises5.default.cp(destDir, backedUpPath, { recursive: true, force: true });
    }
    await import_promises5.default.rm(destDir, { recursive: true, force: true });
  }
  await import_promises5.default.cp(stagingModDir, destDir, { recursive: true, force: true });
  return { destDir, backedUpPath };
}

// electron/collabProject.ts
var execFileAsync2 = (0, import_node_util2.promisify)(import_node_child_process3.execFile);
var FCP_PROJECT_SPEC = {
  id: "fcp",
  githubOrg: "FalloutCollaborationProject",
  repoPrefix: "FCP-",
  displayName: "FCP",
  defaultDescription: "Fallout Collaboration Project module.",
  localDescription: "Local Fallout Collaboration Project folder detected on disk.",
  backupDirName: ".fcp-non-git-backups",
  excludedRepos: /* @__PURE__ */ new Set(["FCP-Mod-Updater", "Collaboration-Project-Updater"])
};
var ESCP_PROJECT_SPEC = {
  id: "escp",
  githubOrg: "ElderScrollsCollaborationProject",
  repoPrefix: "ESCP-",
  displayName: "ESCP",
  defaultDescription: "Elder Scrolls Collaboration Project module.",
  localDescription: "Local Elder Scrolls Collaboration Project folder detected on disk.",
  backupDirName: ".escp-non-git-backups",
  excludedRepos: /* @__PURE__ */ new Set([])
};
function resolveGitExecutable() {
  const winCandidates = [
    "C:\\Program Files\\Git\\cmd\\git.exe",
    "C:\\Program Files\\Git\\bin\\git.exe",
    "C:\\Program Files (x86)\\Git\\cmd\\git.exe"
  ];
  for (const candidate of winCandidates) {
    if (import_node_fs5.default.existsSync(candidate)) {
      return candidate;
    }
  }
  return "git";
}
function isValidCollabRepoName(spec, repo) {
  return repo.startsWith(spec.repoPrefix) && /^[A-Za-z0-9._-]+$/.test(repo) && !spec.excludedRepos.has(repo) && !repo.includes("..");
}
async function runGit(cwd, args) {
  return execFileAsync2(resolveGitExecutable(), args, {
    cwd,
    timeout: 3e4,
    maxBuffer: 1024 * 1024 * 8,
    windowsHide: true,
    shell: false,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0"
    }
  });
}
async function getGitRepoInfo(repoDir) {
  const gitDir = import_node_path6.default.join(repoDir, ".git");
  if (!import_node_fs5.default.existsSync(gitDir)) {
    return { isGit: false };
  }
  try {
    const [{ stdout: branchOut }, { stdout: hashOut }, { stdout: remoteOut }] = await Promise.all([
      runGit(repoDir, ["rev-parse", "--abbrev-ref", "HEAD"]),
      runGit(repoDir, ["rev-parse", "--short", "HEAD"]),
      runGit(repoDir, ["config", "--get", "remote.origin.url"]).catch(() => ({
        stdout: ""
      }))
    ]);
    return {
      isGit: true,
      branch: branchOut.trim() || "main",
      shortHash: hashOut.trim() || "unknown",
      remoteUrl: remoteOut.trim()
    };
  } catch {
    return { isGit: false };
  }
}
async function getCollabRepos(spec) {
  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  await ensureDir(modsFolderPath);
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "RimWorld-Mod-Updater"
  };
  if (cfg.githubToken.trim()) {
    headers.Authorization = `Bearer ${cfg.githubToken.trim()}`;
  }
  let githubRepos = [];
  let rateLimit = {
    limit: cfg.githubToken.trim() ? "5000" : "60",
    remaining: "\u2014",
    authenticated: Boolean(cfg.githubToken.trim())
  };
  let githubError = null;
  try {
    const ghRes = await fetch(
      `https://api.github.com/orgs/${spec.githubOrg}/repos?per_page=100`,
      { headers, signal: AbortSignal.timeout(15e3) }
    );
    rateLimit = {
      limit: ghRes.headers.get("x-ratelimit-limit") || rateLimit.limit,
      remaining: ghRes.headers.get("x-ratelimit-remaining") || "\u2014",
      authenticated: Boolean(cfg.githubToken.trim())
    };
    if (!ghRes.ok) {
      const errBody = await ghRes.text();
      githubError = `GitHub API ${ghRes.status}: ${errBody.slice(0, 160)}`;
    } else {
      const allRepos = await ghRes.json();
      githubRepos = allRepos.filter(
        (r) => (r.name.startsWith(spec.repoPrefix) || spec.id === "fcp" && r.name.toLowerCase().includes("unity")) && !spec.excludedRepos.has(r.name)
      ).sort((a, b) => a.name.localeCompare(b.name));
    }
  } catch (err) {
    githubError = err.message;
  }
  const diskEntries = await import_promises6.default.readdir(modsFolderPath, {
    withFileTypes: true
  });
  const localDirs = diskEntries.filter(
    (e) => e.isDirectory() && e.name.startsWith(spec.repoPrefix) && !spec.excludedRepos.has(e.name)
  ).map((e) => e.name);
  const localDetailsMap = /* @__PURE__ */ new Map();
  for (const dirName of localDirs) {
    const fullDir = import_node_path6.default.join(modsFolderPath, dirName);
    const gitInfo = await getGitRepoInfo(fullDir);
    localDetailsMap.set(dirName, {
      ...gitInfo,
      localPath: fullDir
    });
  }
  const installedMods = [];
  const availableMods = [];
  const matchedNames = /* @__PURE__ */ new Set();
  for (const repo of githubRepos) {
    const descLower = (repo.description || "").toLowerCase();
    const repoMeta = repo;
    const topics = Array.isArray(repoMeta.topics) ? repoMeta.topics : [];
    const notRecommended = Boolean(repoMeta.archived) || descLower.includes("not recommended") || descLower.includes("deprecated") || descLower.includes("archived") || topics.includes("not-recommended") || topics.includes("deprecated") || repo.name === "FCP-Peoples-Republic-of-China" || repo.name === "FCP-United-States";
    const local = localDetailsMap.get(repo.name);
    if (local) {
      matchedNames.add(repo.name);
      installedMods.push({
        name: repo.name,
        description: repo.description || spec.defaultDescription,
        htmlUrl: repo.html_url,
        defaultBranch: repo.default_branch || "main",
        updatedAt: repo.updated_at,
        stars: repo.stargazers_count,
        sizeKb: repo.size,
        isGit: local.isGit,
        branch: local.branch || repo.default_branch || "main",
        shortHash: local.shortHash || null,
        localPath: local.localPath,
        inGithubOrg: true,
        notRecommended
      });
    } else {
      availableMods.push({
        name: repo.name,
        description: repo.description || spec.defaultDescription,
        htmlUrl: repo.html_url,
        defaultBranch: repo.default_branch || "main",
        updatedAt: repo.updated_at,
        stars: repo.stargazers_count,
        sizeKb: repo.size,
        notRecommended
      });
    }
  }
  for (const dirName of localDirs) {
    if (matchedNames.has(dirName)) continue;
    const local = localDetailsMap.get(dirName);
    installedMods.push({
      name: dirName,
      description: spec.localDescription,
      htmlUrl: `https://github.com/${spec.githubOrg}/${dirName}`,
      defaultBranch: local.branch || "main",
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      stars: 0,
      sizeKb: 0,
      isGit: local.isGit,
      branch: local.branch || "main",
      shortHash: local.shortHash || null,
      localPath: local.localPath,
      inGithubOrg: false
    });
  }
  return {
    modsFolderPath,
    installedMods,
    availableMods,
    rateLimit,
    githubError
  };
}
async function checkCollabUpdates(spec, repos) {
  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  await ensureDir(modsFolderPath);
  const entries = await import_promises6.default.readdir(modsFolderPath, {
    withFileTypes: true
  });
  const targetNames = Array.isArray(repos) && repos.length > 0 ? repos.filter((r) => isValidCollabRepoName(spec, r)) : entries.filter(
    (e) => e.isDirectory() && isValidCollabRepoName(spec, e.name)
  ).map((e) => e.name);
  const results = {};
  for (const repoName of targetNames) {
    const repoDir = isConfinedChild(modsFolderPath, repoName);
    if (!repoDir || !import_node_fs5.default.existsSync(repoDir)) continue;
    const info = await getGitRepoInfo(repoDir);
    if (!info.isGit) {
      results[repoName] = { isGit: false, behind: 0, ahead: 0 };
      continue;
    }
    const branch = info.branch;
    if (!/^[A-Za-z0-9._/-]+$/.test(branch) || branch.startsWith("-")) {
      results[repoName] = {
        isGit: true,
        branch,
        shortHash: info.shortHash,
        behind: 0,
        ahead: 0,
        error: "Invalid branch name"
      };
      continue;
    }
    try {
      await runGit(repoDir, ["fetch", "origin"]);
      const { stdout: countOut } = await runGit(repoDir, [
        "rev-list",
        "--left-right",
        "--count",
        `origin/${branch}...HEAD`
      ]);
      const parts = countOut.trim().split(/\s+/);
      const behind = Number.parseInt(parts[0] || "0", 10) || 0;
      const ahead = Number.parseInt(parts[1] || "0", 10) || 0;
      results[repoName] = {
        isGit: true,
        branch,
        shortHash: info.shortHash,
        behind,
        ahead
      };
    } catch (err) {
      results[repoName] = {
        isGit: true,
        branch,
        shortHash: info.shortHash,
        behind: 0,
        ahead: 0,
        error: err.message
      };
    }
  }
  return { results };
}
async function runCollabGitAction(spec, action, repo, emit) {
  const sendLog = (line) => emit({ type: "log", line });
  const sendDone = (ok, message) => emit({ type: "done", ok, message });
  const gitBin = resolveGitExecutable();
  const spawnAndStream = (commandArgs, cwd) => {
    return new Promise((resolve) => {
      sendLog(`$ git ${commandArgs.join(" ")}`);
      const child = (0, import_node_child_process3.spawn)(gitBin, commandArgs, {
        cwd,
        windowsHide: true,
        shell: false,
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: "0"
        }
      });
      const handleChunk = (chunk) => {
        const text = chunk.toString("utf-8");
        for (const rawLine of text.split(/\r?\n|\r/)) {
          if (rawLine.trim()) {
            sendLog(rawLine);
          }
        }
      };
      child.stdout?.on("data", handleChunk);
      child.stderr?.on("data", handleChunk);
      child.on("error", (err) => {
        sendLog(`Error: ${err.message}`);
        resolve(1);
      });
      child.on("close", (code) => {
        resolve(code ?? 1);
      });
    });
  };
  try {
    const cfg = await readConfig();
    const { modsFolderPath } = await resolveEffectivePaths(cfg);
    await ensureDir(modsFolderPath);
    const repoName = repo ?? "";
    if (action === "install") {
      if (!isValidCollabRepoName(spec, repoName)) {
        sendLog(`Rejected invalid repository name: ${repoName}`);
        sendDone(false, "Invalid repository name");
        return;
      }
      const target = isConfinedChild(modsFolderPath, repoName);
      if (!target) {
        sendDone(false, "Invalid target path");
        return;
      }
      if (import_node_fs5.default.existsSync(target)) {
        sendLog(`Folder ${repoName} already exists inside ${modsFolderPath}.`);
        sendDone(false, "Folder already exists");
        return;
      }
      const repoUrl = `https://github.com/${spec.githubOrg}/${repoName}.git`;
      const code = await spawnAndStream(
        ["clone", "--progress", "--recurse-submodules", repoUrl],
        modsFolderPath
      );
      sendDone(
        code === 0,
        code === 0 ? `Successfully cloned ${repoName}` : `git clone exited with code ${code}`
      );
      return;
    }
    if (action === "migrate") {
      if (!isValidCollabRepoName(spec, repoName)) {
        sendDone(false, "Invalid repository name");
        return;
      }
      const target = isConfinedChild(modsFolderPath, repoName);
      if (!target) {
        sendDone(false, "Invalid target path");
        return;
      }
      if (import_node_fs5.default.existsSync(target)) {
        const backupRoot = import_node_path6.default.join(modsFolderPath, spec.backupDirName);
        await ensureDir(backupRoot);
        const backupDest = import_node_path6.default.join(backupRoot, `${repoName}-${Date.now()}`);
        sendLog(`Backing up existing Non-Git folder to ${backupDest}...`);
        await import_promises6.default.rename(target, backupDest);
      }
      const repoUrl = `https://github.com/${spec.githubOrg}/${repoName}.git`;
      const code = await spawnAndStream(
        ["clone", "--progress", "--recurse-submodules", repoUrl],
        modsFolderPath
      );
      sendDone(
        code === 0,
        code === 0 ? `Migrated ${repoName} to Git repository` : `Migration failed with exit code ${code}`
      );
      return;
    }
    if (action === "update") {
      if (!isValidCollabRepoName(spec, repoName)) {
        sendDone(false, "Invalid repository name");
        return;
      }
      const target = isConfinedChild(modsFolderPath, repoName);
      if (!target || !import_node_fs5.default.existsSync(import_node_path6.default.join(target, ".git"))) {
        sendLog(`No .git folder found for ${repoName}.`);
        sendDone(false, "Not a Git repository");
        return;
      }
      const code = await spawnAndStream(["pull", "--progress"], target);
      sendDone(
        code === 0,
        code === 0 ? `Updated ${repoName}` : `git pull exited with code ${code}`
      );
      return;
    }
    if (action === "update-all") {
      const entries = await import_promises6.default.readdir(modsFolderPath, {
        withFileTypes: true
      });
      const gitRepos = entries.filter(
        (e) => e.isDirectory() && isValidCollabRepoName(spec, e.name) && import_node_fs5.default.existsSync(import_node_path6.default.join(modsFolderPath, e.name, ".git"))
      ).map((e) => e.name);
      if (gitRepos.length === 0) {
        sendLog(`No Git-backed ${spec.repoPrefix}* repositories found to update.`);
        sendDone(true, "Nothing to update");
        return;
      }
      let failures = 0;
      for (const name of gitRepos) {
        sendLog(`--- Updating ${name} ---`);
        const target = import_node_path6.default.join(modsFolderPath, name);
        const code = await spawnAndStream(["pull", "--progress"], target);
        if (code !== 0) failures += 1;
      }
      sendDone(
        failures === 0,
        failures === 0 ? `Updated ${gitRepos.length} ${spec.displayName} repository(s)` : `Completed with ${failures} error(s)`
      );
      return;
    }
    sendDone(false, "Unknown git action");
  } catch (err) {
    const msg = err.message;
    sendLog(`Fatal error: ${msg}`);
    sendDone(false, msg);
  }
}

// electron/fcp.ts
function getFcpRepos() {
  return getCollabRepos(FCP_PROJECT_SPEC);
}
function checkFcpUpdates(repos) {
  return checkCollabUpdates(FCP_PROJECT_SPEC, repos);
}
function runFcpGitAction(action, repo, emit) {
  return runCollabGitAction(FCP_PROJECT_SPEC, action, repo, emit);
}
function getEscpRepos() {
  return getCollabRepos(ESCP_PROJECT_SPEC);
}
function checkEscpUpdates(repos) {
  return checkCollabUpdates(ESCP_PROJECT_SPEC, repos);
}
function runEscpGitAction(action, repo, emit) {
  return runCollabGitAction(ESCP_PROJECT_SPEC, action, repo, emit);
}

// electron/instanceProvisioner.ts
var import_node_fs7 = __toESM(require("node:fs"), 1);
var import_promises8 = __toESM(require("node:fs/promises"), 1);
var import_node_os4 = __toESM(require("node:os"), 1);
var import_node_path8 = __toESM(require("node:path"), 1);

// electron/rimpy.ts
var import_node_child_process4 = require("node:child_process");
var import_node_fs6 = __toESM(require("node:fs"), 1);
var import_promises7 = __toESM(require("node:fs/promises"), 1);
var import_node_os3 = __toESM(require("node:os"), 1);
var import_node_path7 = __toESM(require("node:path"), 1);
var import_node_util3 = require("node:util");
var execFileAsync3 = (0, import_node_util3.promisify)(import_node_child_process4.execFile);
function getRimPyDataDir(platform = process.platform) {
  if (platform === "win32") {
    const userProfile = process.env.USERPROFILE || import_node_os3.default.homedir();
    return import_node_path7.default.join(userProfile, "AppData", "LocalLow", "RimPy Mod Manager");
  }
  if (platform === "darwin") {
    return import_node_path7.default.join(
      import_node_os3.default.homedir(),
      "Library",
      "Application Support",
      "RimPy Mod Manager"
    );
  }
  return import_node_path7.default.join(import_node_os3.default.homedir(), ".config", "RimPy Mod Manager");
}
function getStandardRimPyExecutableCandidates(platform = process.platform) {
  const candidates = [];
  const exeNames = platform === "win32" ? ["RimPy.exe"] : ["RimPy", "rimpy"];
  const pathEnv = process.env.PATH || "";
  if (pathEnv) {
    for (const dir of pathEnv.split(import_node_path7.default.delimiter)) {
      const trimmed = dir.trim();
      if (!trimmed) continue;
      for (const exeName of exeNames) {
        candidates.push(import_node_path7.default.join(trimmed, exeName));
      }
    }
  }
  if (platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || import_node_path7.default.join(import_node_os3.default.homedir(), "AppData", "Local");
    const programFiles = process.env.ProgramFiles || "C:\\Program Files";
    const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    candidates.push(
      import_node_path7.default.join(localAppData, "RimPy", "RimPy.exe"),
      import_node_path7.default.join(localAppData, "Programs", "RimPy", "RimPy.exe"),
      import_node_path7.default.join(programFiles, "RimPy", "RimPy.exe"),
      import_node_path7.default.join(programFilesX86, "RimPy", "RimPy.exe"),
      "C:\\RimPy\\RimPy.exe",
      "D:\\RimPy\\RimPy.exe"
    );
  } else if (platform === "darwin") {
    candidates.push(
      "/Applications/RimPy.app/Contents/MacOS/RimPy",
      "/Applications/RimPy.app",
      import_node_path7.default.join(import_node_os3.default.homedir(), "Applications", "RimPy.app")
    );
  } else {
    candidates.push(
      "/usr/bin/rimpy",
      "/usr/local/bin/rimpy",
      import_node_path7.default.join(import_node_os3.default.homedir(), ".local", "bin", "rimpy"),
      "/opt/RimPy/RimPy"
    );
  }
  return Array.from(new Set(candidates));
}
function findRimPyExecutable(platform = process.platform) {
  for (const candidate of getStandardRimPyExecutableCandidates(platform)) {
    try {
      if (import_node_fs6.default.existsSync(candidate)) {
        return candidate;
      }
    } catch {
    }
  }
  return null;
}
async function isRimPyRunning(platform = process.platform) {
  try {
    if (platform === "win32") {
      const { stdout: stdout2 } = await execFileAsync3(
        "tasklist",
        ["/FI", "IMAGENAME eq RimPy.exe", "/FO", "CSV", "/NH"],
        { windowsHide: true, timeout: 4e3 }
      );
      return stdout2.toLowerCase().includes("rimpy.exe");
    }
    const { stdout } = await execFileAsync3("pgrep", ["-i", "-x", "rimpy"], {
      timeout: 4e3
    });
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}
async function detectRimPy() {
  const dataDir = getRimPyDataDir();
  const configIniPath = import_node_path7.default.join(dataDir, "config.ini");
  let initialized = false;
  try {
    initialized = import_node_fs6.default.existsSync(configIniPath) && import_node_fs6.default.statSync(configIniPath).isFile();
  } catch {
    initialized = false;
  }
  const executablePath = findRimPyExecutable();
  const present = initialized || Boolean(executablePath);
  const isRunning = present ? await isRimPyRunning() : false;
  return {
    present,
    initialized,
    dataDir,
    configIniPath,
    executablePath,
    isRunning
  };
}
async function updateRimPyConfigIni(params) {
  const dataDir = params.dataDir || getRimPyDataDir();
  const configIniPath = import_node_path7.default.join(dataDir, "config.ini");
  const running = await isRimPyRunning();
  if (running) {
    return {
      updated: false,
      configIniPath,
      skippedReason: "rimpy_running",
      warning: "RimPy is currently running. Skipped updating RimPy config.ini so RimPy does not overwrite changes on exit."
    };
  }
  let lines = [];
  if (import_node_fs6.default.existsSync(configIniPath)) {
    const raw = await import_promises7.default.readFile(configIniPath, "utf-8");
    lines = raw.split(/\r?\n/);
  }
  let inFolders = false;
  let foundFoldersSection = false;
  let updatedLocal = false;
  let updatedConfig = false;
  let hasGame = false;
  const outLines = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      if (inFolders) {
        if (!updatedLocal) outLines.push(`local = ${params.modsDir}`);
        if (!updatedConfig) outLines.push(`config = ${params.configDir}`);
        if (!hasGame && params.gameFolder) {
          outLines.push(`game = ${params.gameFolder}`);
        }
        updatedLocal = true;
        updatedConfig = true;
      }
      inFolders = trimmed.toLowerCase() === "[folders]";
      if (inFolders) foundFoldersSection = true;
      outLines.push(line);
      continue;
    }
    if (inFolders) {
      if (/^local\s*=/i.test(trimmed)) {
        outLines.push(`local = ${params.modsDir}`);
        updatedLocal = true;
        continue;
      }
      if (/^config\s*=/i.test(trimmed)) {
        outLines.push(`config = ${params.configDir}`);
        updatedConfig = true;
        continue;
      }
      if (/^game\s*=/i.test(trimmed)) {
        hasGame = true;
      }
    }
    outLines.push(line);
  }
  if (inFolders) {
    if (!updatedLocal) outLines.push(`local = ${params.modsDir}`);
    if (!updatedConfig) outLines.push(`config = ${params.configDir}`);
    if (!hasGame && params.gameFolder) {
      outLines.push(`game = ${params.gameFolder}`);
    }
  } else if (!foundFoldersSection) {
    if (outLines.length > 0 && outLines[outLines.length - 1] !== "") {
      outLines.push("");
    }
    outLines.push("[Folders]");
    if (params.gameFolder) outLines.push(`game = ${params.gameFolder}`);
    outLines.push(`config = ${params.configDir}`);
    outLines.push(`local = ${params.modsDir}`);
  }
  try {
    await import_promises7.default.mkdir(dataDir, { recursive: true });
    await import_promises7.default.writeFile(configIniPath, outLines.join("\n"), "utf-8");
    return { updated: true, configIniPath };
  } catch (err) {
    return {
      updated: false,
      configIniPath,
      skippedReason: "write_error",
      warning: `Failed to write RimPy config.ini: ${err.message}`
    };
  }
}

// electron/instanceProvisioner.ts
var DEFAULT_RIMWORLD_VERSION = "1.5.4297";
var KNOWN_EXPANSION_IDS = /* @__PURE__ */ new Set([
  "ludeon.rimworld.royalty",
  "ludeon.rimworld.ideology",
  "ludeon.rimworld.biotech",
  "ludeon.rimworld.anomaly"
]);
function escapeXml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function getStandardRimWorldGameCandidates() {
  if (process.platform === "win32") {
    return [
      "C:\\Program Files (x86)\\Steam\\steamapps\\common\\RimWorld",
      "C:\\Program Files\\Steam\\steamapps\\common\\RimWorld",
      "D:\\SteamLibrary\\steamapps\\common\\RimWorld",
      "E:\\SteamLibrary\\steamapps\\common\\RimWorld",
      "F:\\SteamLibrary\\steamapps\\common\\RimWorld"
    ];
  }
  if (process.platform === "darwin") {
    return [
      import_node_path8.default.join(
        import_node_os4.default.homedir(),
        "Library",
        "Application Support",
        "Steam",
        "steamapps",
        "common",
        "RimWorld",
        "RimWorldMac.app"
      ),
      "/Applications/RimWorldMac.app"
    ];
  }
  return [
    import_node_path8.default.join(
      import_node_os4.default.homedir(),
      ".local",
      "share",
      "Steam",
      "steamapps",
      "common",
      "RimWorld"
    ),
    import_node_path8.default.join(import_node_os4.default.homedir(), ".steam", "steam", "steamapps", "common", "RimWorld")
  ];
}
function readRimSortTemplatePaths(settingsJsonPath) {
  try {
    if (!import_node_fs7.default.existsSync(settingsJsonPath)) {
      return { gameFolder: "", workshopFolder: "" };
    }
    const raw = import_node_fs7.default.readFileSync(settingsJsonPath, "utf-8");
    const parsed = JSON.parse(raw);
    const instances = parsed?.instances;
    if (!instances || typeof instances !== "object") {
      return { gameFolder: "", workshopFolder: "" };
    }
    const template = instances.Default ?? Object.values(instances)[0];
    return {
      gameFolder: typeof template?.game_folder === "string" ? template.game_folder.trim() : "",
      workshopFolder: typeof template?.workshop_folder === "string" ? template.workshop_folder.trim() : ""
    };
  } catch {
    return { gameFolder: "", workshopFolder: "" };
  }
}
async function detectRimWorldPaths(hints) {
  const rimSortPaths = hints?.rimSortSettingsPath ? readRimSortTemplatePaths(hints.rimSortSettingsPath) : { gameFolder: "", workshopFolder: "" };
  const gameCandidates = [];
  if (rimSortPaths.gameFolder) {
    gameCandidates.push(rimSortPaths.gameFolder);
  }
  if (hints?.modsFolderPath) {
    const parent = import_node_path8.default.dirname(import_node_path8.default.resolve(hints.modsFolderPath));
    gameCandidates.push(parent);
  }
  gameCandidates.push(...getStandardRimWorldGameCandidates());
  let gameFolder = "";
  let version = DEFAULT_RIMWORLD_VERSION;
  for (const candidate of gameCandidates) {
    if (!candidate) continue;
    try {
      const versionFile = import_node_path8.default.join(candidate, "Version.txt");
      if (import_node_fs7.default.existsSync(versionFile) && import_node_fs7.default.statSync(versionFile).isFile()) {
        gameFolder = candidate;
        const rawVer = (await import_promises8.default.readFile(versionFile, "utf-8")).trim();
        if (rawVer) {
          version = rawVer.split(/\r?\n/)[0].trim() || DEFAULT_RIMWORLD_VERSION;
        }
        break;
      }
      const winExe = import_node_path8.default.join(candidate, "RimWorldWin64.exe");
      if (import_node_fs7.default.existsSync(winExe)) {
        gameFolder = candidate;
        break;
      }
    } catch {
    }
  }
  let workshopFolder = rimSortPaths.workshopFolder;
  if (!workshopFolder && gameFolder) {
    const steamappsDir = import_node_path8.default.resolve(gameFolder, "..", "..");
    const candidateWorkshop = import_node_path8.default.join(steamappsDir, "workshop", "content", "294100");
    if (import_node_fs7.default.existsSync(candidateWorkshop)) {
      workshopFolder = candidateWorkshop;
    }
  }
  return {
    gameFolder,
    workshopFolder,
    version
  };
}
function buildModsConfigXml(params) {
  const version = params.version.trim() || DEFAULT_RIMWORLD_VERSION;
  const seen = /* @__PURE__ */ new Set(["ludeon.rimworld"]);
  const activeMods = ["ludeon.rimworld"];
  for (const rawId of params.packageIds) {
    const normalized = rawId.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    activeMods.push(normalized);
  }
  const expansionSet = /* @__PURE__ */ new Set();
  for (const modId of activeMods) {
    if (KNOWN_EXPANSION_IDS.has(modId)) {
      expansionSet.add(modId);
    }
  }
  for (const rawExp of params.knownExpansions ?? []) {
    const normalized = rawExp.trim().toLowerCase();
    if (normalized) {
      expansionSet.add(normalized);
    }
  }
  const activeModsLines = activeMods.map((id) => `    <li>${escapeXml(id)}</li>`).join("\n");
  const expansionLines = Array.from(expansionSet).map((id) => `    <li>${escapeXml(id)}</li>`).join("\n");
  const knownExpansionsBlock = expansionLines ? `  <knownExpansions>
${expansionLines}
  </knownExpansions>` : "  <knownExpansions />";
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    "<ModsConfigData>",
    `  <version>${escapeXml(version)}</version>`,
    "  <activeMods>",
    activeModsLines,
    "  </activeMods>",
    knownExpansionsBlock,
    "</ModsConfigData>",
    ""
  ].join("\n");
}
async function collectPackageIdsFromModsFolder(modsDir) {
  if (!import_node_fs7.default.existsSync(modsDir)) return [];
  const entries = await import_promises8.default.readdir(modsDir, { withFileTypes: true });
  const packageIds = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith(".")) continue;
    const modDir = import_node_path8.default.join(modsDir, entry.name);
    const about = await readModAboutXml(modDir, entry.name);
    if (about?.packageId) {
      packageIds.push(about.packageId.trim().toLowerCase());
    }
  }
  return packageIds;
}
async function copyModsBetweenFolders(sourceDir, targetModsDir) {
  if (!import_node_fs7.default.existsSync(sourceDir)) return;
  const resolvedSrc = import_node_path8.default.resolve(sourceDir);
  const resolvedDest = import_node_path8.default.resolve(targetModsDir);
  if (resolvedSrc.toLowerCase() === resolvedDest.toLowerCase()) return;
  const entries = await import_promises8.default.readdir(resolvedSrc, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith(".")) continue;
    const srcMod = import_node_path8.default.join(resolvedSrc, entry.name);
    const destMod = import_node_path8.default.join(resolvedDest, entry.name);
    if (!import_node_fs7.default.existsSync(import_node_path8.default.join(srcMod, "About", "About.xml"))) continue;
    await import_promises8.default.cp(srcMod, destMod, {
      recursive: true,
      force: true,
      dereference: true
    });
  }
}
async function provisionInstance(input) {
  const name = input.name.trim();
  if (!name) {
    throw new Error("Instance name cannot be empty.");
  }
  const cfg = await readConfig();
  const rimsortDetection = await detectRimSort();
  const requestedBackend = input.backend ?? cfg.instanceBackend ?? "auto";
  const backend = requestedBackend === "standalone" ? "standalone" : requestedBackend === "rimpy" ? "rimpy" : requestedBackend === "rimsort" || rimsortDetection.present ? "rimsort" : "standalone";
  const standaloneRoot = cfg.instancesFolder?.trim() || import_node_path8.default.join(getUserDataDir(), "instances");
  const instancesBaseDir = backend === "rimsort" ? rimsortDetection.instancesDir : standaloneRoot;
  const safeFolder = sanitizeFolderSegment(name);
  const instanceRoot = import_node_path8.default.join(instancesBaseDir, safeFolder);
  const modsDir = import_node_path8.default.join(instanceRoot, "Mods");
  const saveDataDir = import_node_path8.default.join(instanceRoot, "SaveData");
  const configDir = import_node_path8.default.join(saveDataDir, "Config");
  const savesDir = import_node_path8.default.join(saveDataDir, "Saves");
  const modsConfigPath = import_node_path8.default.join(configDir, "ModsConfig.xml");
  await ensureDir(modsDir);
  await ensureDir(configDir);
  await ensureDir(savesDir);
  if (input.copySourceMods && input.sourceModsFolder) {
    await copyModsBetweenFolders(input.sourceModsFolder, modsDir);
  }
  const scannedPackageIds = await collectPackageIdsFromModsFolder(modsDir);
  const combinedPackageIds = [
    ...input.packageIds ?? [],
    ...scannedPackageIds
  ];
  const rimWorldPaths = await detectRimWorldPaths({
    modsFolderPath: cfg.modsFolderPath,
    rimSortSettingsPath: rimsortDetection.settingsJsonPath
  });
  const modsConfigXml = buildModsConfigXml({
    version: rimWorldPaths.version,
    packageIds: combinedPackageIds
  });
  await import_promises8.default.writeFile(modsConfigPath, modsConfigXml, "utf-8");
  let rimsortRegistration;
  let warning;
  if (backend === "rimsort") {
    rimsortRegistration = await registerInstanceInRimSortSettings({
      instanceName: name,
      instanceRoot,
      modsDir,
      configDir,
      saveDataDir,
      gameFolder: rimWorldPaths.gameFolder,
      workshopFolder: rimWorldPaths.workshopFolder,
      setActive: input.setActive,
      dataDir: rimsortDetection.dataDir
    });
    if (rimsortRegistration.warning) {
      warning = rimsortRegistration.warning;
    }
  } else if (backend === "rimpy") {
    const rimpySync = await updateRimPyConfigIni({
      modsDir,
      configDir,
      gameFolder: rimWorldPaths.gameFolder
    });
    if (rimpySync.warning) {
      warning = rimpySync.warning;
    }
  }
  const existingInstances = await loadInstancesFromFolder(cfg.instancesFolder);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const existingMatch = existingInstances.find(
    (inst) => inst.name.toLowerCase() === name.toLowerCase() || import_node_path8.default.resolve(inst.modsFolderPath).toLowerCase() === import_node_path8.default.resolve(modsDir).toLowerCase()
  );
  let targetInstance;
  let nextInstances;
  if (existingMatch) {
    targetInstance = {
      ...existingMatch,
      name,
      modsFolderPath: modsDir,
      modsConfigPath,
      description: input.description?.trim() ?? existingMatch.description,
      updatedAt: now
    };
    nextInstances = existingInstances.map(
      (inst) => inst.id === existingMatch.id ? targetInstance : inst
    );
  } else {
    const id = `${safeFolder.toLowerCase()}-${Date.now().toString(36)}`;
    targetInstance = {
      id,
      name,
      modsFolderPath: modsDir,
      modsConfigPath,
      description: input.description?.trim() || (backend === "rimsort" ? "Auto-provisioned RimSort instance" : "Auto-provisioned standalone instance"),
      createdAt: now,
      updatedAt: now
    };
    nextInstances = [...existingInstances, targetInstance];
  }
  await saveInstancesToFolder(cfg.instancesFolder, nextInstances);
  const shouldActivate = input.setActive !== false || !cfg.activeInstanceId || existingInstances.length === 0;
  const nextActiveId = shouldActivate ? targetInstance.id : cfg.activeInstanceId;
  const nextInstanceMode = input.activateInstanceMode === true ? true : cfg.instanceMode;
  if (nextActiveId !== cfg.activeInstanceId || nextInstanceMode !== cfg.instanceMode) {
    await writeConfig({
      ...cfg,
      activeInstanceId: nextActiveId,
      instanceMode: nextInstanceMode
    });
  }
  const uniqueModCount = (/* @__PURE__ */ new Set(
    ["ludeon.rimworld", ...combinedPackageIds.map((id) => id.trim().toLowerCase()).filter(Boolean)]
  )).size;
  return {
    instance: targetInstance,
    instances: nextInstances,
    activeInstanceId: nextActiveId,
    backend,
    instanceRoot,
    modsDir,
    configDir,
    savesDir,
    modsConfigPath,
    rimWorldVersion: rimWorldPaths.version,
    activeModCount: uniqueModCount,
    rimsortDetection,
    rimsortRegistration,
    warning
  };
}
async function syncInstanceToRimSort(instanceId) {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const inst = instances.find((i) => i.id === instanceId);
  if (!inst) {
    throw new Error("Instance not found.");
  }
  const rimsortDetection = await detectRimSort();
  const modsDir = import_node_path8.default.resolve(inst.modsFolderPath);
  const instanceRoot = import_node_path8.default.dirname(modsDir);
  const saveDataDir = import_node_path8.default.join(instanceRoot, "SaveData");
  const configDir = inst.modsConfigPath ? import_node_path8.default.dirname(import_node_path8.default.resolve(inst.modsConfigPath)) : import_node_path8.default.join(saveDataDir, "Config");
  const rimWorldPaths = await detectRimWorldPaths({
    modsFolderPath: cfg.modsFolderPath,
    rimSortSettingsPath: rimsortDetection.settingsJsonPath
  });
  return registerInstanceInRimSortSettings({
    instanceName: inst.name,
    instanceRoot,
    modsDir,
    configDir,
    saveDataDir,
    gameFolder: rimWorldPaths.gameFolder,
    workshopFolder: rimWorldPaths.workshopFolder,
    setActive: inst.id === cfg.activeInstanceId,
    dataDir: rimsortDetection.dataDir
  });
}
async function syncInstanceToRimPy(instanceId) {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const inst = instances.find((i) => i.id === instanceId);
  if (!inst) {
    throw new Error("Instance not found.");
  }
  const modsDir = import_node_path8.default.resolve(inst.modsFolderPath);
  const instanceRoot = import_node_path8.default.dirname(modsDir);
  const configDir = inst.modsConfigPath ? import_node_path8.default.dirname(import_node_path8.default.resolve(inst.modsConfigPath)) : import_node_path8.default.join(instanceRoot, "SaveData", "Config");
  const rimWorldPaths = await detectRimWorldPaths({
    modsFolderPath: cfg.modsFolderPath
  });
  return updateRimPyConfigIni({
    modsDir,
    configDir,
    gameFolder: rimWorldPaths.gameFolder
  });
}
function getDefaultRimWorldSaveDataDir(platform = process.platform) {
  if (platform === "win32") {
    const userProfile = process.env.USERPROFILE || import_node_os4.default.homedir();
    return import_node_path8.default.join(
      userProfile,
      "AppData",
      "LocalLow",
      "Ludeon Studios",
      "RimWorld by Ludeon Studios"
    );
  }
  if (platform === "darwin") {
    return import_node_path8.default.join(import_node_os4.default.homedir(), "Library", "Application Support", "RimWorld");
  }
  return import_node_path8.default.join(
    import_node_os4.default.homedir(),
    ".config",
    "unity3d",
    "Ludeon Studios",
    "RimWorld by Ludeon Studios"
  );
}
async function copyDirectoryContents(srcDir, destDir) {
  if (!import_node_fs7.default.existsSync(srcDir)) return 0;
  const resolvedSrc = import_node_path8.default.resolve(srcDir);
  const resolvedDest = import_node_path8.default.resolve(destDir);
  if (resolvedSrc.toLowerCase() === resolvedDest.toLowerCase()) return 0;
  await ensureDir(resolvedDest);
  const entries = await import_promises8.default.readdir(resolvedSrc, { withFileTypes: true });
  let count = 0;
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const srcPath = import_node_path8.default.join(resolvedSrc, entry.name);
    const destPath = import_node_path8.default.join(resolvedDest, entry.name);
    await import_promises8.default.cp(srcPath, destPath, { recursive: true, force: true });
    count += 1;
  }
  return count;
}
async function migrateSingleInstallToInstance(input = {}, onProgress) {
  const cfg = await readConfig();
  let instanceName = input.name?.trim() || "Migrated RimWorld";
  if (input.existingInstanceId) {
    const existingList = await loadInstancesFromFolder(cfg.instancesFolder);
    const match = existingList.find((i) => i.id === input.existingInstanceId);
    if (match) {
      instanceName = match.name;
    }
  }
  const defaultSaveDataDir = getDefaultRimWorldSaveDataDir();
  const sourceConfigDir = cfg.modsConfigPath ? import_node_path8.default.dirname(import_node_path8.default.resolve(cfg.modsConfigPath)) : import_node_path8.default.join(defaultSaveDataDir, "Config");
  const sourceSavesDir = import_node_path8.default.join(defaultSaveDataDir, "Saves");
  onProgress?.({ percent: 15, label: `Preparing instance "${instanceName}"...` });
  const provisioned = await provisionInstance({
    name: instanceName,
    description: "Migrated from single-install RimWorld setup",
    sourceModsFolder: cfg.modsFolderPath,
    copySourceMods: false,
    backend: input.backend ?? cfg.instanceBackend,
    setActive: true,
    activateInstanceMode: true
  });
  onProgress?.({ percent: 35, label: "Copying Mods folder..." });
  await copyModsBetweenFolders(cfg.modsFolderPath, provisioned.modsDir);
  const migratedModsCount = (await collectPackageIdsFromModsFolder(provisioned.modsDir)).length;
  onProgress?.({ percent: 68, label: "Copying Config & mod settings..." });
  const migratedConfigCount = await copyDirectoryContents(
    sourceConfigDir,
    provisioned.configDir
  );
  onProgress?.({ percent: 85, label: "Copying Saves..." });
  const migratedSavesCount = await copyDirectoryContents(
    sourceSavesDir,
    provisioned.savesDir
  );
  onProgress?.({ percent: 95, label: "Finalizing ModsConfig.xml..." });
  if (!import_node_fs7.default.existsSync(provisioned.modsConfigPath)) {
    const packageIds = await collectPackageIdsFromModsFolder(provisioned.modsDir);
    const xml = buildModsConfigXml({
      version: provisioned.rimWorldVersion,
      packageIds
    });
    await import_promises8.default.writeFile(provisioned.modsConfigPath, xml, "utf-8");
  }
  onProgress?.({ percent: 100, label: "Migration complete!" });
  return {
    ...provisioned,
    migratedModsCount,
    migratedConfigCount,
    migratedSavesCount
  };
}
async function importAndSyncFromRimSort() {
  const cfg = await readConfig();
  if (cfg.instanceBackend === "standalone" || cfg.instanceBackend === "rimpy") {
    const existing2 = await loadInstancesFromFolder(cfg.instancesFolder);
    return {
      changed: false,
      instances: existing2,
      activeInstanceId: cfg.activeInstanceId
    };
  }
  const snapshot = await readRimSortInstancesSnapshot();
  const existing = await loadInstancesFromFolder(cfg.instancesFolder);
  if (!snapshot) {
    return {
      changed: false,
      instances: existing,
      activeInstanceId: cfg.activeInstanceId
    };
  }
  let changed = false;
  const nextInstances = [...existing];
  const now = (/* @__PURE__ */ new Date()).toISOString();
  for (const rsInst of snapshot.instances) {
    const modsFolderPath = import_node_path8.default.resolve(rsInst.localFolder);
    const modsConfigPath = rsInst.configFolder ? import_node_path8.default.join(import_node_path8.default.resolve(rsInst.configFolder), "ModsConfig.xml") : "";
    const matchIdx = nextInstances.findIndex(
      (i) => i.name.toLowerCase() === rsInst.name.toLowerCase() || import_node_path8.default.resolve(i.modsFolderPath).toLowerCase() === modsFolderPath.toLowerCase()
    );
    if (matchIdx === -1) {
      const safeSlug = sanitizeFolderSegment(rsInst.name);
      nextInstances.push({
        id: `${safeSlug.toLowerCase()}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name: rsInst.name,
        modsFolderPath,
        modsConfigPath,
        description: "Imported from RimSort",
        createdAt: now,
        updatedAt: now
      });
      changed = true;
    }
  }
  if (changed) {
    await saveInstancesToFolder(cfg.instancesFolder, nextInstances);
  }
  let nextActiveId = cfg.activeInstanceId;
  if (snapshot.currentInstance) {
    const activeMatch = nextInstances.find(
      (i) => i.name.toLowerCase() === snapshot.currentInstance.toLowerCase()
    );
    if (activeMatch && activeMatch.id !== cfg.activeInstanceId) {
      nextActiveId = activeMatch.id;
      changed = true;
      await writeConfig({
        ...cfg,
        activeInstanceId: nextActiveId,
        instanceMode: true
      });
    }
  }
  return {
    changed,
    instances: nextInstances,
    activeInstanceId: nextActiveId
  };
}

// electron/steamcmd.ts
var import_electron3 = require("electron");
var import_node_child_process5 = require("node:child_process");
var import_node_fs8 = __toESM(require("node:fs"), 1);
var import_promises9 = __toESM(require("node:fs/promises"), 1);
var import_node_path9 = __toESM(require("node:path"), 1);
var import_node_util4 = require("node:util");
var execFileAsync4 = (0, import_node_util4.promisify)(import_node_child_process5.execFile);
var STEAMCMD_ZIP_URL = "https://client-update.steamstatic.com/installer/steamcmd.zip";
function getSteamCmdCandidatePaths(savedPath) {
  const candidates = [];
  const pushUnique = (p) => {
    const trimmed = p.trim();
    if (trimmed && !candidates.includes(trimmed)) {
      candidates.push(trimmed);
    }
  };
  if (savedPath) pushUnique(savedPath);
  pushUnique("C:\\steamcmd\\steamcmd.exe");
  pushUnique("C:\\Program Files (x86)\\SteamCMD\\steamcmd.exe");
  pushUnique("C:\\Program Files\\SteamCMD\\steamcmd.exe");
  if (import_node_fs8.default.existsSync("D:\\")) {
    pushUnique("D:\\steamcmd\\steamcmd.exe");
  }
  if (process.env.LOCALAPPDATA) {
    pushUnique(import_node_path9.default.join(process.env.LOCALAPPDATA, "SteamCMD", "steamcmd.exe"));
  }
  pushUnique(import_node_path9.default.join(import_electron3.app.getPath("userData"), "steamcmd", "steamcmd.exe"));
  return candidates;
}
async function detectExistingSteamCmd(savedPath) {
  const candidates = getSteamCmdCandidatePaths(savedPath);
  for (const candidate of candidates) {
    try {
      const st = await import_promises9.default.stat(candidate);
      if (st.isFile()) {
        return { foundPath: candidate, checkedPaths: candidates };
      }
    } catch {
    }
  }
  return { foundPath: null, checkedPaths: candidates };
}
async function isDirWritable(dirPath) {
  try {
    await ensureDir(dirPath);
    const probe = import_node_path9.default.join(dirPath, `.write-test-${Date.now()}`);
    await import_promises9.default.writeFile(probe, "ok", "utf-8");
    await import_promises9.default.rm(probe, { force: true });
    return true;
  } catch {
    return false;
  }
}
async function resolveSteamCmdInstallTarget() {
  const defaultDir = "C:\\steamcmd";
  if (await isDirWritable(defaultDir)) {
    return {
      dir: defaultDir,
      exe: import_node_path9.default.join(defaultDir, "steamcmd.exe"),
      usedFallback: false
    };
  }
  const fallbackDir = import_node_path9.default.join(import_electron3.app.getPath("userData"), "steamcmd");
  await ensureDir(fallbackDir);
  return {
    dir: fallbackDir,
    exe: import_node_path9.default.join(fallbackDir, "steamcmd.exe"),
    usedFallback: true
  };
}
async function runSilentSteamCmdVerification(exePath) {
  try {
    await execFileAsync4(exePath, ["+quit"], {
      cwd: import_node_path9.default.dirname(exePath),
      timeout: 25e3,
      windowsHide: true,
      shell: false
    });
  } catch {
  }
}
async function extractSteamCmdZip(zipPath, destDir) {
  await ensureDir(destDir);
  await execFileAsync4(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "Expand-Archive -LiteralPath $env:STEAMCMD_ZIP -DestinationPath $env:STEAMCMD_DIR -Force"
    ],
    {
      windowsHide: true,
      shell: false,
      timeout: 6e4,
      env: {
        ...process.env,
        STEAMCMD_ZIP: zipPath,
        STEAMCMD_DIR: destDir
      }
    }
  );
}
async function runSteamCmdAutoSetup(emit) {
  try {
    const cfg = await readConfig();
    emit({
      type: "status",
      phase: "checking",
      label: "Checking SteamCMD installation..."
    });
    emit({
      type: "log",
      line: "Scanning saved path and common Windows SteamCMD locations..."
    });
    const { foundPath, checkedPaths } = await detectExistingSteamCmd(
      cfg.steamCmdPath
    );
    for (const p of checkedPaths) {
      emit({
        type: "log",
        line: `Checked: ${p}${p === foundPath ? " [FOUND]" : " [not found]"}`
      });
    }
    if (foundPath) {
      if (foundPath !== cfg.steamCmdPath) {
        await writeConfig({ ...cfg, steamCmdPath: foundPath });
        emit({ type: "log", line: `Saved SteamCMD path to config: ${foundPath}` });
      }
      emit({
        type: "log",
        line: "Verifying SteamCMD silently (windowsHide: true, shell: false)..."
      });
      await runSilentSteamCmdVerification(foundPath);
      emit({
        type: "status",
        phase: "ready",
        label: "Ready",
        steamCmdPath: foundPath
      });
      emit({ type: "log", line: `SteamCMD Ready at ${foundPath}` });
      emit({
        type: "done",
        ok: true,
        status: "Ready",
        steamCmdPath: foundPath,
        installed: false
      });
      return foundPath;
    }
    const target = await resolveSteamCmdInstallTarget();
    if (target.usedFallback) {
      emit({
        type: "log",
        line: `C:\\steamcmd not writable; using user-writable fallback ${target.dir}`
      });
    }
    const zipPath = import_node_path9.default.join(target.dir, "steamcmd.zip");
    emit({
      type: "status",
      phase: "downloading",
      label: "Downloading SteamCMD..."
    });
    emit({
      type: "log",
      line: `SteamCMD not found. Downloading ${STEAMCMD_ZIP_URL}...`
    });
    const dlRes = await fetch(STEAMCMD_ZIP_URL);
    if (!dlRes.ok || !dlRes.body) {
      throw new Error(`Failed to download SteamCMD (${dlRes.status})`);
    }
    const totalBytes = Number(dlRes.headers.get("content-length") || 0);
    const reader = dlRes.body.getReader();
    const chunks = [];
    let received = 0;
    let lastReportedPct = -25;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        if (totalBytes > 0) {
          const pct = Math.floor(received / totalBytes * 100);
          if (pct - lastReportedPct >= 25) {
            lastReportedPct = pct;
            emit({
              type: "log",
              line: `Downloading SteamCMD... ${pct}% (${(received / (1024 * 1024)).toFixed(2)} MB)`
            });
          }
        }
      }
    }
    const zipBuffer = Buffer.concat(chunks);
    await import_promises9.default.writeFile(zipPath, zipBuffer);
    emit({
      type: "log",
      line: `Downloaded steamcmd.zip (${(zipBuffer.byteLength / (1024 * 1024)).toFixed(2)} MB)`
    });
    emit({ type: "status", phase: "extracting", label: "Extracting..." });
    emit({
      type: "log",
      line: `Extracting steamcmd.zip into ${target.dir}...`
    });
    await extractSteamCmdZip(zipPath, target.dir);
    await import_promises9.default.rm(zipPath, { force: true });
    if (!import_node_fs8.default.existsSync(target.exe)) {
      throw new Error(`Extraction completed, but ${target.exe} was not found.`);
    }
    await writeConfig({ ...cfg, steamCmdPath: target.exe });
    emit({ type: "log", line: `Saved ${target.exe} to local config.` });
    emit({
      type: "log",
      line: "Running silent SteamCMD verification (windowsHide: true, shell: false)..."
    });
    await runSilentSteamCmdVerification(target.exe);
    emit({
      type: "status",
      phase: "ready",
      label: "Ready",
      steamCmdPath: target.exe
    });
    emit({ type: "log", line: `SteamCMD Ready at ${target.exe}` });
    emit({
      type: "done",
      ok: true,
      status: "Ready",
      steamCmdPath: target.exe,
      installed: true
    });
    return target.exe;
  } catch (err) {
    const msg = err.message;
    emit({
      type: "status",
      phase: "error",
      label: `SteamCMD setup error: ${msg}`
    });
    emit({ type: "log", line: `Error: ${msg}` });
    emit({
      type: "done",
      ok: false,
      status: "Error",
      steamCmdPath: "",
      installed: false,
      error: msg
    });
    return null;
  }
}
async function downloadWorkshopModWithSteamCmd(params) {
  const { queueItemId, workshopId, onProgress } = params;
  const cleanId = workshopId.trim();
  if (!/^\d{5,12}$/.test(cleanId)) {
    return {
      ok: false,
      workshopId: cleanId,
      error: `Invalid Workshop numeric ID: ${cleanId}`
    };
  }
  const cfg = await readConfig();
  const effectivePaths = await resolveEffectivePaths(cfg);
  const modsFolderPath = params.targetFolder?.trim() || effectivePaths.modsFolderPath;
  const backupUpdatedMods = typeof params.backupUpdatedMods === "boolean" ? params.backupUpdatedMods : cfg.backupUpdatedMods;
  let steamCmdExe = cfg.steamCmdPath;
  if (!steamCmdExe || !import_node_fs8.default.existsSync(steamCmdExe)) {
    const detected = await detectExistingSteamCmd(steamCmdExe);
    if (detected.foundPath) {
      steamCmdExe = detected.foundPath;
      await writeConfig({ ...cfg, steamCmdPath: steamCmdExe });
    } else {
      return {
        ok: false,
        workshopId: cleanId,
        error: "steamcmd.exe was not found. Open Settings and click Auto-Detect or browse to steamcmd.exe."
      };
    }
  }
  const stagingDir = import_node_path9.default.join(import_electron3.app.getPath("userData"), "steamcmd-staging");
  await ensureDir(stagingDir);
  const expectedContentDir = import_node_path9.default.join(
    stagingDir,
    "steamapps",
    "workshop",
    "content",
    "294100",
    cleanId
  );
  await import_promises9.default.rm(expectedContentDir, { recursive: true, force: true });
  const args = [
    "+force_install_dir",
    stagingDir,
    "+login",
    "anonymous",
    "+workshop_download_item",
    "294100",
    cleanId,
    "validate",
    "+quit"
  ];
  onProgress({
    queueItemId,
    workshopId: cleanId,
    progress: 10,
    statusText: "Starting SteamCMD...",
    logLine: `Running SteamCMD silently for Workshop ID ${cleanId}...`,
    level: "info"
  });
  const execResult = await new Promise((resolve) => {
    const outputLines = [];
    let currentProgress = 15;
    const child = (0, import_node_child_process5.spawn)(steamCmdExe, args, {
      cwd: import_node_path9.default.dirname(steamCmdExe),
      windowsHide: true,
      shell: false
    });
    const handleChunk = (chunk) => {
      const text = chunk.toString("utf-8");
      for (const rawLine of text.split(/\r?\n|\r/)) {
        const line = rawLine.trim();
        if (!line) continue;
        outputLines.push(line);
        const lower = line.toLowerCase();
        if (lower.includes("logging in")) {
          currentProgress = Math.max(currentProgress, 30);
        } else if (lower.includes("downloading item")) {
          currentProgress = Math.max(currentProgress, 50);
        } else if (lower.includes("success. downloaded item")) {
          currentProgress = Math.max(currentProgress, 85);
        }
        const pctMatch = line.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
        if (pctMatch) {
          const parsedPct = Math.round(Number(pctMatch[1]));
          if (parsedPct > 0 && parsedPct <= 100) {
            currentProgress = Math.max(
              currentProgress,
              Math.min(85, Math.round(35 + parsedPct * 0.5))
            );
          }
        }
        onProgress({
          queueItemId,
          workshopId: cleanId,
          progress: currentProgress,
          statusText: "Downloading via SteamCMD...",
          logLine: line,
          level: lower.includes("error") || lower.includes("failed") ? "warn" : "info"
        });
      }
    };
    child.stdout?.on("data", handleChunk);
    child.stderr?.on("data", handleChunk);
    child.on("error", (err) => {
      resolve({
        code: 1,
        errorMessage: err.message,
        outputLines
      });
    });
    child.on("close", (code) => {
      resolve({ code, outputLines });
    });
  });
  if (execResult.errorMessage) {
    return {
      ok: false,
      workshopId: cleanId,
      error: `Failed to spawn SteamCMD: ${execResult.errorMessage}`
    };
  }
  if (!import_node_fs8.default.existsSync(expectedContentDir)) {
    const errorLine = [...execResult.outputLines].reverse().find((l) => /error|failed|timeout|no connection/i.test(l)) || `SteamCMD exited with code ${execResult.code ?? "unknown"} and did not produce ${expectedContentDir}`;
    return {
      ok: false,
      workshopId: cleanId,
      error: errorLine
    };
  }
  onProgress({
    queueItemId,
    workshopId: cleanId,
    progress: 90,
    statusText: "Copying mod to RimWorld Mods folder...",
    logLine: `Copying ${expectedContentDir} -> ${import_node_path9.default.join(modsFolderPath, cleanId)}`,
    level: "info"
  });
  try {
    const { destDir, backedUpPath } = await installStagingModToModsFolder({
      stagingModDir: expectedContentDir,
      modsFolderPath,
      modId: cleanId,
      backupUpdatedMods
    });
    if (backedUpPath) {
      onProgress({
        queueItemId,
        workshopId: cleanId,
        progress: 94,
        logLine: `Backed up existing mod folder to ${backedUpPath}`,
        level: "info"
      });
    }
    const aboutInfo = await readModAboutXml(destDir, cleanId);
    const modName = aboutInfo?.name || `Workshop Mod ${cleanId}`;
    const aboutDependencies = aboutInfo?.dependencies ?? [];
    if (aboutDependencies.length > 0) {
      const depList = aboutDependencies.map(
        (d) => d.workshopId ? `${d.displayName} (${d.packageId}, ID ${d.workshopId})` : `${d.displayName} (${d.packageId})`
      ).join(", ");
      onProgress({
        queueItemId,
        workshopId: cleanId,
        progress: 98,
        logLine: `About/About.xml dependencies for ${modName}: ${depList}`,
        level: "info"
      });
    } else {
      onProgress({
        queueItemId,
        workshopId: cleanId,
        progress: 98,
        logLine: `Parsed About/About.xml for ${modName} (no additional dependencies listed).`,
        level: "info"
      });
    }
    onProgress({
      queueItemId,
      workshopId: cleanId,
      progress: 100,
      statusText: "Extracted",
      logLine: `Installed ${modName} (${cleanId}) to ${destDir}`,
      level: "info"
    });
    return {
      ok: true,
      workshopId: cleanId,
      installedPath: destDir,
      modName,
      aboutDependencies
    };
  } catch (err) {
    return {
      ok: false,
      workshopId: cleanId,
      error: err.message
    };
  }
}

// electron/workshop.ts
var STEAM_FILE_DETAILS_API = "https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/";
var FALLBACK_DEP_MAP = {
  "2009463077": [],
  "818773962": ["2009463077"],
  "2023507013": ["2009463077", "818773962"],
  "2890901044": ["2009463077", "818773962"],
  "1909914131": ["2009463077", "818773962", "2023507013"],
  "836308268": ["2009463077"],
  "1508850027": ["2009463077"],
  "1279012058": ["2009463077"],
  "761421485": ["2009463077", "818773962"],
  "2878346573": ["2009463077"]
};
function extractWorkshopIdFromUrl(rawUrl) {
  const trimmed = rawUrl.trim();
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
  const genericMatch = trimmed.match(/[?&]id=(\d{5,12})\b/);
  return genericMatch ? genericMatch[1] : null;
}
function decodeHtmlEntities(input) {
  return input.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").trim();
}
function extractRequiredItemsContainer(html) {
  const marker = html.search(/<div[^>]*id=["']RequiredItems["'][^>]*>/i);
  if (marker === -1) return [];
  let depth = 0;
  let endIndex = html.length;
  const tagRegex = /<\/?div\b[^>]*>/gi;
  tagRegex.lastIndex = marker;
  let m;
  while ((m = tagRegex.exec(html)) !== null) {
    if (m[0].startsWith("</")) {
      depth -= 1;
      if (depth <= 0) {
        endIndex = m.index + m[0].length;
        break;
      }
    } else {
      depth += 1;
    }
  }
  const block = html.slice(marker, endIndex);
  const ids = [];
  const seen = /* @__PURE__ */ new Set();
  const linkMatches = block.matchAll(/href=["'][^"']*?[?&]id=(\d+)[^"']*["']/gi);
  for (const lm of linkMatches) {
    const id = lm[1];
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}
function formatSize(bytesNum) {
  if (!Number.isFinite(bytesNum) || bytesNum <= 0) {
    return { label: "SteamCMD", mb: 1 };
  }
  const mb = Math.max(0.01, bytesNum / (1024 * 1024));
  return {
    label: `${mb.toFixed(2)} MB`,
    mb: Number(mb.toFixed(2))
  };
}
async function fetchWorkshopItemDetails(workshopId) {
  const cleanId = workshopId.trim();
  const url = `https://steamcommunity.com/sharedfiles/filedetails/?id=${cleanId}`;
  let title = `Workshop Mod ${cleanId}`;
  let author = "Steam Workshop";
  let fileSizeBytes = 0;
  let requiredWorkshopIds = [];
  try {
    const body = new URLSearchParams({
      itemcount: "1",
      "publishedfileids[0]": cleanId
    });
    const apiRes = await fetch(STEAM_FILE_DETAILS_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: body.toString(),
      signal: AbortSignal.timeout(1e4)
    });
    if (apiRes.ok) {
      const json = await apiRes.json();
      const detail = json.response?.publishedfiledetails?.[0];
      if (detail?.title?.trim()) {
        title = detail.title.trim();
      }
      if (detail?.file_size) {
        fileSizeBytes = Number(detail.file_size) || 0;
      }
    }
  } catch {
  }
  try {
    const htmlRes = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9"
      },
      signal: AbortSignal.timeout(12e3)
    });
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      requiredWorkshopIds = extractRequiredItemsContainer(html).filter(
        (id) => id !== cleanId
      );
      if (title === `Workshop Mod ${cleanId}`) {
        const titleMatch = html.match(
          /<div class="workshopItemTitle">([\s\S]*?)<\/div>/i
        );
        if (titleMatch) {
          title = decodeHtmlEntities(titleMatch[1]);
        }
      }
      const authorMatch = html.match(
        /<div class="friendBlockContent">\s*([^<\n]+)/i
      );
      if (authorMatch && authorMatch[1].trim()) {
        author = decodeHtmlEntities(authorMatch[1]);
      }
    }
  } catch {
  }
  if (requiredWorkshopIds.length === 0 && FALLBACK_DEP_MAP[cleanId]) {
    requiredWorkshopIds = [...FALLBACK_DEP_MAP[cleanId]];
  }
  const sizeInfo = formatSize(fileSizeBytes);
  return {
    workshopId: cleanId,
    title,
    author,
    fileSizeLabel: sizeInfo.label,
    sizeMb: sizeInfo.mb,
    requiredWorkshopIds,
    url
  };
}
async function resolveWorkshopDependencyTree(rootWorkshopId) {
  const detailsById = {};
  const orderedDependencyIds = [];
  const visited = /* @__PURE__ */ new Set();
  const visiting = /* @__PURE__ */ new Set();
  const MAX_DEPTH = 4;
  const MAX_ITEMS = 30;
  const visit = async (id, isRoot, depth) => {
    if (visited.has(id) || visiting.has(id) || depth > MAX_DEPTH) return;
    if (Object.keys(detailsById).length >= MAX_ITEMS) return;
    visiting.add(id);
    const details = detailsById[id] ?? await fetchWorkshopItemDetails(id);
    detailsById[id] = details;
    for (const depId of details.requiredWorkshopIds) {
      await visit(depId, false, depth + 1);
    }
    visiting.delete(id);
    visited.add(id);
    if (!isRoot) {
      orderedDependencyIds.push(id);
    }
  };
  await visit(rootWorkshopId.trim(), true, 0);
  return {
    rootItem: detailsById[rootWorkshopId.trim()],
    orderedDependencyIds,
    detailsById
  };
}
async function checkWorkshopModUpdates(workshopIds) {
  const cleanIds = Array.from(
    new Set(workshopIds.map((id) => id.trim()).filter((id) => /^\d{5,12}$/.test(id)))
  );
  const results = {};
  if (cleanIds.length === 0) return results;
  const BATCH_SIZE = 100;
  for (let i = 0; i < cleanIds.length; i += BATCH_SIZE) {
    const batch = cleanIds.slice(i, i + BATCH_SIZE);
    try {
      const form = new URLSearchParams();
      form.set("itemcount", String(batch.length));
      batch.forEach((id, idx) => {
        form.set(`publishedfileids[${idx}]`, id);
      });
      const res = await fetch(
        "https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/",
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: form.toString(),
          signal: AbortSignal.timeout(1e4)
        }
      );
      if (!res.ok) continue;
      const json = await res.json();
      for (const item of json.response?.publishedfiledetails ?? []) {
        if (item.result !== 1 || !item.publishedfileid) continue;
        results[item.publishedfileid] = {
          timeUpdated: Number(item.time_updated || 0),
          fileSizeBytes: Number(item.file_size || 0),
          title: item.title || ""
        };
      }
    } catch {
    }
  }
  return results;
}

// electron/main.ts
var mainWindow = null;
function resolveAppIconPath() {
  const candidates = [
    import_node_path10.default.join(__dirname, "../build/icon.ico"),
    import_node_path10.default.join(__dirname, "../build/icon.png")
  ];
  return candidates.find((p) => import_node_fs9.default.existsSync(p));
}
function createMainWindow() {
  const win = new import_electron4.BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: "#0b0f14",
    title: "RimWorld Mod Updater",
    icon: resolveAppIconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: import_node_path10.default.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: false
    }
  });
  win.setMenuBarVisibility(false);
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    win.loadURL(devServerUrl);
  } else {
    win.loadFile(import_node_path10.default.join(__dirname, "../dist/index.html"));
  }
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      import_electron4.shell.openExternal(url).catch(() => {
      });
    }
    return { action: "deny" };
  });
  win.on("closed", () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });
  return win;
}
function registerWebviewHooks() {
  import_electron4.app.on("web-contents-created", (_event, contents) => {
    if (contents.getType() !== "webview") {
      return;
    }
    contents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith("http://") || url.startsWith("https://")) {
        const workshopId = extractWorkshopIdFromUrl(url) ?? "";
        mainWindow?.webContents.send("workshop:context-action", {
          workshopId,
          url,
          action: "open-tab"
        });
      }
      return { action: "deny" };
    });
    contents.on("context-menu", (_ctxEvent, params) => {
      const linkWorkshopId = params.linkURL ? extractWorkshopIdFromUrl(params.linkURL) : null;
      const pageWorkshopId = params.pageURL ? extractWorkshopIdFromUrl(params.pageURL) : null;
      mainWindow?.webContents.send("workshop:context-menu", {
        x: params.x,
        y: params.y,
        linkUrl: params.linkURL || "",
        pageUrl: params.pageURL || "",
        linkWorkshopId,
        pageWorkshopId,
        canGoBack: contents.canGoBack(),
        canGoForward: contents.canGoForward()
      });
    });
  });
}
function registerIpcHandlers() {
  import_electron4.ipcMain.handle("config:get", async () => {
    const cfg = await readConfig();
    return sanitizePublicConfig(cfg);
  });
  import_electron4.ipcMain.handle("config:save", async (_event, patch) => {
    const current = await readConfig();
    let nextModsPath = current.modsFolderPath;
    let autoResolvedFromExe = false;
    let createdModsDir = false;
    if (typeof patch.modsFolderPath === "string" && patch.modsFolderPath.trim()) {
      const resolved = await resolveRimWorldModsFolder(patch.modsFolderPath);
      nextModsPath = resolved.resolvedPath;
      autoResolvedFromExe = resolved.autoResolvedFromExe;
      createdModsDir = resolved.createdModsDir;
    }
    let nextInstancesFolder = current.instancesFolder;
    if (typeof patch.instancesFolder === "string" && patch.instancesFolder.trim()) {
      nextInstancesFolder = import_node_path10.default.resolve(patch.instancesFolder.trim());
      await ensureDir(nextInstancesFolder);
      if (nextInstancesFolder !== current.instancesFolder && !import_node_fs9.default.existsSync(import_node_path10.default.join(nextInstancesFolder, "instances.json"))) {
        const prevInstances = await loadInstancesFromFolder(
          current.instancesFolder
        );
        if (prevInstances.length > 0) {
          await saveInstancesToFolder(nextInstancesFolder, prevInstances);
        }
      }
    }
    const updated = {
      modsFolderPath: nextModsPath,
      modsConfigPath: typeof patch.modsConfigPath === "string" ? patch.modsConfigPath.trim() : current.modsConfigPath,
      steamCmdPath: typeof patch.steamCmdPath === "string" && patch.steamCmdPath.trim() ? patch.steamCmdPath.trim() : current.steamCmdPath,
      theme: patch.theme ?? current.theme,
      githubToken: patch.clearGithubToken === true ? "" : typeof patch.githubToken === "string" && patch.githubToken.trim() ? patch.githubToken.trim() : current.githubToken,
      backupUpdatedMods: typeof patch.backupUpdatedMods === "boolean" ? patch.backupUpdatedMods : current.backupUpdatedMods,
      autoDownloadDependencies: typeof patch.autoDownloadDependencies === "boolean" ? patch.autoDownloadDependencies : current.autoDownloadDependencies,
      instanceMode: typeof patch.instanceMode === "boolean" ? patch.instanceMode : current.instanceMode,
      activeInstanceId: typeof patch.activeInstanceId === "string" ? patch.activeInstanceId.trim() : current.activeInstanceId,
      instancesFolder: nextInstancesFolder,
      instanceBackend: patch.instanceBackend === "rimsort" || patch.instanceBackend === "rimpy" || patch.instanceBackend === "standalone" || patch.instanceBackend === "auto" ? patch.instanceBackend : current.instanceBackend,
      autoProvisionInstances: typeof patch.autoProvisionInstances === "boolean" ? patch.autoProvisionInstances : current.autoProvisionInstances,
      hasCompletedSetup: typeof patch.hasCompletedSetup === "boolean" ? patch.hasCompletedSetup : current.hasCompletedSetup,
      showCollabProjects: typeof patch.showCollabProjects === "boolean" ? patch.showCollabProjects : current.showCollabProjects,
      language: typeof patch.language === "string" && ["en", "zh", "ru", "es", "de", "ja"].includes(patch.language) ? patch.language : current.language
    };
    await writeConfig(updated);
    return {
      ...sanitizePublicConfig(updated),
      autoResolvedFromExe,
      createdModsDir
    };
  });
  import_electron4.ipcMain.handle("dialog:selectDirectory", async () => {
    const cfg = await readConfig();
    const result = await import_electron4.dialog.showOpenDialog(mainWindow, {
      title: "Select RimWorld or Mods Folder",
      defaultPath: import_node_fs9.default.existsSync(cfg.modsFolderPath) ? cfg.modsFolderPath : void 0,
      properties: ["openDirectory", "createDirectory"]
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });
  import_electron4.ipcMain.handle("dialog:selectSteamCmdFile", async () => {
    const cfg = await readConfig();
    const defaultDir = cfg.steamCmdPath && import_node_fs9.default.existsSync(import_node_path10.default.dirname(cfg.steamCmdPath)) ? import_node_path10.default.dirname(cfg.steamCmdPath) : void 0;
    const result = await import_electron4.dialog.showOpenDialog(mainWindow, {
      title: "Select steamcmd.exe",
      defaultPath: defaultDir,
      filters: [
        { name: "SteamCMD Executable", extensions: ["exe"] },
        { name: "All Files", extensions: ["*"] }
      ],
      properties: ["openFile"]
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });
  import_electron4.ipcMain.handle("dialog:selectModsConfigFile", async () => {
    const cfg = await readConfig();
    const resolved = resolveModsConfigPath(cfg.modsConfigPath);
    const defaultCandidate = import_node_fs9.default.existsSync(resolved) ? resolved : getDefaultRimWorldModsConfigPath();
    const defaultDir = import_node_fs9.default.existsSync(import_node_path10.default.dirname(defaultCandidate)) ? import_node_path10.default.dirname(defaultCandidate) : void 0;
    const result = await import_electron4.dialog.showOpenDialog(mainWindow, {
      title: "Select RimWorld ModsConfig.xml",
      defaultPath: import_node_fs9.default.existsSync(defaultCandidate) ? defaultCandidate : defaultDir,
      filters: [
        { name: "ModsConfig.xml", extensions: ["xml"] },
        { name: "All Files", extensions: ["*"] }
      ],
      properties: ["openFile"]
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });
  import_electron4.ipcMain.handle("mods:resolveFolder", async (_event, selectedPath) => {
    const resolved = await resolveRimWorldModsFolder(selectedPath);
    const current = await readConfig();
    const updated = { ...current, modsFolderPath: resolved.resolvedPath };
    await writeConfig(updated);
    return {
      ...resolved,
      config: sanitizePublicConfig(updated)
    };
  });
  import_electron4.ipcMain.handle("mods:openFolder", async (_event, target) => {
    const effective = await resolveEffectivePaths();
    const folderPath = target?.trim() || effective.modsFolderPath;
    await ensureDir(folderPath);
    const errText = await import_electron4.shell.openPath(folderPath);
    if (errText) {
      return { ok: false, path: folderPath, message: errText };
    }
    return { ok: true, path: folderPath, message: `Opened ${folderPath}` };
  });
  import_electron4.ipcMain.handle("fs:browse", async (_event, dir) => {
    const effective = await resolveEffectivePaths();
    return browseDirectory(effective.modsFolderPath, dir);
  });
  import_electron4.ipcMain.handle("mods:scan", async () => {
    const effective = await resolveEffectivePaths();
    const mods = await scanModsFolder(
      effective.modsFolderPath,
      effective.modsConfigPath
    );
    return { modsFolderPath: effective.modsFolderPath, mods };
  });
  import_electron4.ipcMain.handle("mods:delete", async (_event, folder) => {
    const effective = await resolveEffectivePaths();
    const removed = await deleteModFolder(effective.modsFolderPath, folder);
    return { ok: true, removed };
  });
  import_electron4.ipcMain.handle("mods:parseAbout", async (_event, folder) => {
    const effective = await resolveEffectivePaths();
    const modDir = isConfinedChild(effective.modsFolderPath, folder);
    if (!modDir) {
      throw new Error("Invalid mod folder.");
    }
    const parsed = await readModAboutXml(modDir, folder);
    return {
      name: parsed?.name ?? folder,
      packageId: parsed?.packageId ?? folder,
      dependencies: parsed?.dependencies ?? []
    };
  });
  import_electron4.ipcMain.handle("steamcmd:status", async () => {
    const cfg = await readConfig();
    const detected = await detectExistingSteamCmd(cfg.steamCmdPath);
    return {
      configuredPath: cfg.steamCmdPath,
      found: Boolean(detected.foundPath),
      foundPath: detected.foundPath,
      checkedPaths: detected.checkedPaths
    };
  });
  import_electron4.ipcMain.handle("steamcmd:autoSetup", async (event) => {
    await runSteamCmdAutoSetup((payload) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send("steamcmd:setup-event", payload);
      }
    });
  });
  import_electron4.ipcMain.handle(
    "steamcmd:downloadMod",
    async (event, params) => {
      return downloadWorkshopModWithSteamCmd({
        ...params,
        onProgress: (progressEvent) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send("steamcmd:download-progress", progressEvent);
          }
        }
      });
    }
  );
  import_electron4.ipcMain.handle("workshop:fetchDetails", async (_event, workshopId) => {
    return fetchWorkshopItemDetails(workshopId);
  });
  import_electron4.ipcMain.handle(
    "workshop:resolveDependencies",
    async (_event, workshopId) => {
      return resolveWorkshopDependencyTree(workshopId);
    }
  );
  import_electron4.ipcMain.handle(
    "workshop:checkUpdates",
    async (_event, workshopIds) => {
      return checkWorkshopModUpdates(workshopIds);
    }
  );
  import_electron4.ipcMain.handle("clipboard:writeText", async (_event, text) => {
    import_electron4.clipboard.writeText(text);
  });
  import_electron4.ipcMain.handle("fcp:getRepos", async () => {
    return getFcpRepos();
  });
  import_electron4.ipcMain.handle("fcp:checkUpdates", async (_event, repos) => {
    return checkFcpUpdates(repos);
  });
  import_electron4.ipcMain.handle(
    "fcp:runGitAction",
    async (event, payload) => {
      await runFcpGitAction(payload.action, payload.repo, (gitEvent) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send("fcp:git-event", gitEvent);
        }
      });
    }
  );
  import_electron4.ipcMain.handle("escp:getRepos", async () => {
    return getEscpRepos();
  });
  import_electron4.ipcMain.handle("escp:checkUpdates", async (_event, repos) => {
    return checkEscpUpdates(repos);
  });
  import_electron4.ipcMain.handle(
    "escp:runGitAction",
    async (event, payload) => {
      await runEscpGitAction(payload.action, payload.repo, (gitEvent) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send("escp:git-event", gitEvent);
        }
      });
    }
  );
  import_electron4.ipcMain.handle("instances:list", async () => {
    return listInstances();
  });
  import_electron4.ipcMain.handle(
    "instances:create",
    async (_event, input) => {
      return createInstance(input);
    }
  );
  import_electron4.ipcMain.handle(
    "instances:update",
    async (_event, input) => {
      return updateInstance(input);
    }
  );
  import_electron4.ipcMain.handle("instances:delete", async (_event, id) => {
    return deleteInstance(id);
  });
  import_electron4.ipcMain.handle("instances:setActive", async (_event, id) => {
    return setActiveInstance(id);
  });
  import_electron4.ipcMain.handle("rimsort:detect", async () => {
    return detectRimSort();
  });
  import_electron4.ipcMain.handle("rimsort:close", async () => {
    return closeRimSort();
  });
  import_electron4.ipcMain.handle(
    "rimsort:launch",
    async (_event, executablePath) => {
      return launchRimSort(executablePath);
    }
  );
  import_electron4.ipcMain.handle(
    "instances:provision",
    async (_event, input) => {
      return provisionInstance(input);
    }
  );
  import_electron4.ipcMain.handle("instances:syncRimSort", async (_event, id) => {
    return syncInstanceToRimSort(id);
  });
  import_electron4.ipcMain.handle("rimpy:detect", async () => {
    return detectRimPy();
  });
  import_electron4.ipcMain.handle("instances:syncRimPy", async (_event, id) => {
    return syncInstanceToRimPy(id);
  });
  import_electron4.ipcMain.handle("app:checkUpdate", async () => {
    return checkAppUpdate();
  });
  import_electron4.ipcMain.handle("app:installUpdate", async (_event, downloadUrl) => {
    return downloadAndInstallAppUpdate(downloadUrl);
  });
  import_electron4.ipcMain.handle(
    "instances:migrateSingleInstall",
    async (event, input) => {
      return migrateSingleInstallToInstance(input, (ev) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send("instances:migrate-progress", ev);
        }
      });
    }
  );
}
import_electron4.app.whenReady().then(async () => {
  await readConfig();
  await importAndSyncFromRimSort().catch(() => {
  });
  registerWebviewHooks();
  registerIpcHandlers();
  mainWindow = createMainWindow();
  const stopWatchingRimSort = watchRimSortSettings(() => {
    void importAndSyncFromRimSort().then((res) => {
      if (res.changed && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("rimsort:settings-synced", {
          instances: res.instances,
          activeInstanceId: res.activeInstanceId
        });
      }
    }).catch(() => {
    });
  });
  import_electron4.app.on("will-quit", () => {
    stopWatchingRimSort();
  });
  import_electron4.app.on("activate", () => {
    if (import_electron4.BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
});
import_electron4.app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    import_electron4.app.quit();
  }
});
