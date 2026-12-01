"use strict";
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
var import_electron8 = require("electron");
var import_node_child_process12 = require("node:child_process");
var import_node_fs33 = __toESM(require("node:fs"), 1);
var import_node_path41 = __toESM(require("node:path"), 1);

// electron/appUpdater.ts
var import_electron = require("electron");
var import_node_child_process = require("node:child_process");

// electron/installerArgs.ts
function getInstallerArgs(platform = process.platform) {
  if (platform === "win32") return ["--updated", "/S", "--force-run"];
  return ["/S"];
}

// electron/releaseAssets.ts
function pickReleaseAsset(assets, kind) {
  const exes = assets.filter(
    (asset) => asset.browser_download_url && asset.name?.toLowerCase().endsWith(".exe")
  );
  if (kind === "portable") {
    return exes.find(
      (asset) => asset.name?.toLowerCase().includes("portable")
    ) ?? null;
  }
  const setup = exes.find(
    (asset) => asset.name?.toLowerCase().includes("setup")
  );
  if (setup) return setup;
  return exes.find((asset) => !asset.name?.toLowerCase().includes("portable")) ?? null;
}

// electron/appUpdater.ts
var import_promises = __toESM(require("node:fs/promises"), 1);
var import_node_path = __toESM(require("node:path"), 1);

// electron/updateVerification.ts
var import_node_crypto = require("node:crypto");
var ALLOWED_UPDATE_HOSTS = /* @__PURE__ */ new Set([
  "github.com",
  "www.github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "github-releases.githubusercontent.com"
]);
function isTrustedUpdateUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  return parsed.protocol === "https:" && ALLOWED_UPDATE_HOSTS.has(parsed.hostname.toLowerCase());
}
function unquote(value) {
  const trimmed = value.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' || first === "'") && first === last) {
      return trimmed.slice(1, -1).trim();
    }
  }
  return trimmed;
}
function parseLatestYml(text) {
  const info = { files: [] };
  let inFiles = false;
  let currentFile = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+#.*$/, "").trimEnd();
    if (!line.trim() || line.trimStart().startsWith("#")) {
      continue;
    }
    if (/^files:\s*$/.test(line)) {
      inFiles = true;
      continue;
    }
    if (/^\S/.test(line)) {
      inFiles = false;
    }
    const match = line.match(/^\s*(?:-\s+)?([A-Za-z0-9_]+):\s*(.*)$/);
    if (!match) {
      continue;
    }
    const key = match[1];
    const value = unquote(match[2]);
    if (inFiles) {
      if (/^\s*-\s+url:/.test(line)) {
        currentFile = { url: value };
        info.files.push(currentFile);
      } else if (currentFile && key === "sha512") {
        currentFile.sha512 = value;
      } else if (currentFile && key === "size") {
        const size = Number(value);
        if (Number.isFinite(size)) currentFile.size = size;
      }
      continue;
    }
    if (key === "version") {
      info.version = value;
    } else if (key === "path") {
      info.path = value;
    } else if (key === "sha512") {
      info.sha512 = value;
    } else if (key === "size") {
      const size = Number(value);
      if (Number.isFinite(size)) info.size = size;
    }
  }
  return info;
}
function normalizeAssetName(nameOrUrl) {
  const withoutQuery = nameOrUrl.split(/[?#]/, 1)[0];
  const base = withoutQuery.split(/[\\/]/).pop() || withoutQuery;
  let decoded = base;
  try {
    decoded = decodeURIComponent(base);
  } catch {
  }
  return decoded.trim().toLowerCase().replace(/[\s._-]+/g, "-");
}
function findLatestYmlFile(latest, assetNameOrUrl) {
  const target = normalizeAssetName(assetNameOrUrl);
  const byName = latest.files.find(
    (file) => normalizeAssetName(file.url) === target
  );
  if (byName) return byName;
  if (latest.files.length === 1) return latest.files[0];
  return null;
}
function resolveExpectedChecksum(latest, file) {
  return {
    sha512: file?.sha512 ?? latest.sha512,
    size: file?.size ?? latest.size
  };
}
function sha512Base64(buffer) {
  return (0, import_node_crypto.createHash)("sha512").update(buffer).digest("base64");
}
function verifyUpdatePayload(buffer, expected) {
  if (!expected.sha512) {
    return { ok: false, reason: "No SHA-512 checksum available for this update." };
  }
  if (typeof expected.size === "number" && expected.size > 0 && buffer.byteLength !== expected.size) {
    return {
      ok: false,
      reason: `Update size mismatch (expected ${expected.size} bytes, got ${buffer.byteLength}).`
    };
  }
  const actual = sha512Base64(buffer);
  if (actual !== expected.sha512.trim()) {
    return { ok: false, reason: "Update checksum mismatch; the download was rejected." };
  }
  return { ok: true };
}

// electron/appUpdater.ts
var RELEASE_OWNER = "itzhaikyuu";
var RELEASE_REPO = "Rimworld-Intuative-Mod-Updater";
var GITHUB_LATEST_RELEASE_URL = `https://api.github.com/repos/${RELEASE_OWNER}/${RELEASE_REPO}/releases/latest`;
var LATEST_YML_URL = `https://github.com/${RELEASE_OWNER}/${RELEASE_REPO}/releases/latest/download/latest.yml`;
var MAX_UPDATE_BYTES = 512 * 1024 * 1024;
function isPortableBuild() {
  return Boolean(
    process.env.PORTABLE_EXECUTABLE_FILE || process.env.PORTABLE_EXECUTABLE_DIR
  );
}
function installKind() {
  return isPortableBuild() ? "portable" : "setup";
}
async function fetchLatestRelease() {
  try {
    const res = await fetch(GITHUB_LATEST_RELEASE_URL, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "RIMU-App-Updater"
      },
      signal: AbortSignal.timeout(8e3)
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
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
    releaseUrl: `https://github.com/${RELEASE_OWNER}/${RELEASE_REPO}/releases`,
    releaseNotes: "",
    releasePublishedAt: ""
  };
  const json = await fetchLatestRelease();
  if (!json) return fallback;
  const latestVersion = (json.tag_name || json.name || "").trim();
  if (!latestVersion) return fallback;
  const asset = pickReleaseAsset(json.assets ?? [], installKind());
  return {
    updateAvailable: isNewerVersion(latestVersion, currentVersion),
    currentVersion,
    latestVersion,
    releaseName: json.name || latestVersion,
    downloadUrl: asset?.browser_download_url ?? null,
    releaseUrl: json.html_url || fallback.releaseUrl,
    releaseNotes: json.body || "",
    releasePublishedAt: json.published_at || ""
  };
}
async function fetchLatestYml() {
  try {
    const res = await fetch(LATEST_YML_URL, {
      headers: { "User-Agent": "RIMU-App-Updater" },
      signal: AbortSignal.timeout(1e4)
    });
    if (!res.ok) return null;
    return parseLatestYml(await res.text());
  } catch {
    return null;
  }
}
function launchInstaller(installerPath) {
  const args = getInstallerArgs();
  const child = (0, import_node_child_process.spawn)(installerPath, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: true
  });
  child.unref();
  setTimeout(() => {
    import_electron.app.quit();
  }, 500);
}
async function launchPortableReplace(newExePath) {
  const target = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  if (!target || !newExePath) return false;
  const scriptPath = import_node_path.default.join(
    import_node_path.default.dirname(newExePath),
    "rimu-portable-update.cmd"
  );
  const script = [
    "@echo off",
    "setlocal",
    `set "TARGET=${target}"`,
    `set "SOURCE=${newExePath}"`,
    ":wait",
    `tasklist /FI "PID eq ${process.pid}" 2>nul | find "${process.pid}" >nul`,
    "if not errorlevel 1 (",
    "  timeout /t 1 /nobreak >nul",
    "  goto wait",
    ")",
    'copy /Y "%SOURCE%" "%TARGET%" >nul 2>&1',
    "if errorlevel 1 (",
    '  start "" "%SOURCE%"',
    ") else (",
    '  start "" "%TARGET%"',
    ")",
    'del "%~f0"'
  ].join("\r\n");
  await import_promises.default.writeFile(scriptPath, script, "utf8");
  const child = (0, import_node_child_process.spawn)(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", scriptPath], {
    detached: true,
    stdio: "ignore",
    windowsHide: true
  });
  child.unref();
  setTimeout(() => {
    import_electron.app.quit();
  }, 500);
  return true;
}
async function downloadAndInstallAppUpdate(downloadUrl) {
  try {
    if (!isTrustedUpdateUrl(downloadUrl)) {
      return {
        ok: false,
        error: "Refusing to install an update from an untrusted URL (only HTTPS GitHub release assets are allowed)."
      };
    }
    const latestYml = await fetchLatestYml();
    const portableBuild = isPortableBuild();
    let expected = null;
    if (latestYml) {
      const file = portableBuild ? latestYml.files.find(
        (entry) => normalizeAssetName(entry.url) === normalizeAssetName(downloadUrl)
      ) ?? null : findLatestYmlFile(latestYml, downloadUrl);
      if (!portableBuild || file) {
        const resolved = resolveExpectedChecksum(latestYml, file);
        if (!resolved.sha512) {
          return {
            ok: false,
            error: "The release does not publish a SHA-512 checksum for this update; refusing to run it."
          };
        }
        expected = resolved;
      }
    }
    if (!latestYml || expected === null) {
      const release = await fetchLatestRelease();
      const asset = pickReleaseAsset(release?.assets ?? [], installKind());
      if (!asset?.browser_download_url || asset.browser_download_url !== downloadUrl) {
        return {
          ok: false,
          error: "No SHA-512 checksum is published for this update and the URL does not match the latest release installer; refusing to run it."
        };
      }
      console.warn(
        "[appUpdater] No latest.yml entry for this download; falling back to exact latest-release URL matching without checksum verification."
      );
    }
    const res = await fetch(downloadUrl, {
      headers: { "User-Agent": "RIMU-App-Updater" },
      signal: AbortSignal.timeout(12e4)
    });
    if (!res.ok) {
      return { ok: false, error: `Download failed (${res.status})` };
    }
    const declaredSize = Number(res.headers.get("content-length") ?? "");
    if (Number.isFinite(declaredSize) && declaredSize > MAX_UPDATE_BYTES) {
      return {
        ok: false,
        error: `Update is unexpectedly large (${declaredSize} bytes); aborted.`
      };
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.byteLength > MAX_UPDATE_BYTES) {
      return { ok: false, error: "Update download exceeded the size limit; aborted." };
    }
    const verification = expected ? verifyUpdatePayload(buffer, expected) : { ok: true };
    if (!verification.ok) {
      return { ok: false, error: verification.reason };
    }
    const updateDir = import_node_path.default.join(import_electron.app.getPath("userData"), "updates");
    await import_promises.default.mkdir(updateDir, { recursive: true });
    const portable = isPortableBuild();
    const downloadedPath = import_node_path.default.join(
      updateDir,
      portable ? "RIMU-Portable-Update.exe" : "RIMU-Setup-Update.exe"
    );
    await import_promises.default.rm(downloadedPath, { force: true });
    await import_promises.default.writeFile(downloadedPath, buffer);
    if (portable) {
      const started = await launchPortableReplace(downloadedPath);
      if (!started) {
        return {
          ok: false,
          error: "Could not start the portable update helper. Run the downloaded file manually."
        };
      }
      return { ok: true };
    }
    launchInstaller(downloadedPath);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// electron/config.ts
var import_electron2 = require("electron");

// electron/rimWorldExe.ts
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_path2 = __toESM(require("node:path"), 1);
var RIMWORLD_EXE_NAMES = ["RimWorld.exe", "RimWorldWin64.exe"];
var EXE_NAMES_LOWER = new Set(
  RIMWORLD_EXE_NAMES.map((name) => name.toLowerCase())
);
function isRimWorldExeName(name) {
  return EXE_NAMES_LOWER.has(name.trim().toLowerCase());
}
function findRimWorldExe(dir) {
  if (!dir) return "";
  return RIMWORLD_EXE_NAMES.map((name) => import_node_path2.default.join(dir, name)).find((candidate) => {
    try {
      return import_node_fs.default.statSync(candidate).isFile();
    } catch {
      return false;
    }
  }) ?? "";
}

// electron/config.ts
var import_node_fs4 = __toESM(require("node:fs"), 1);
var import_promises2 = __toESM(require("node:fs/promises"), 1);
var import_node_path5 = __toESM(require("node:path"), 1);

// src/types/mods.ts
var THEME_IDS = [
  "dark",
  "light",
  "custom",
  "fallout-pipboy",
  "fallout-vaulttec",
  "fallout-mojave",
  "skyrim-nord",
  "skyrim-daedric",
  "rimworld-rim",
  "rimworld-archotech"
];
function isThemeId(value) {
  return typeof value === "string" && THEME_IDS.includes(value);
}

// electron/configMerge.ts
var VALID_LANGUAGES = /* @__PURE__ */ new Set([
  "en",
  "zh",
  "ru",
  "es",
  "de",
  "ja"
]);
var VALID_BACKENDS = /* @__PURE__ */ new Set([
  "auto",
  "rimsort",
  "rimpy",
  "standalone"
]);
function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function readTrimmedString(source, key) {
  const value = source[key];
  return typeof value === "string" ? value.trim() : null;
}
function mergeStoredConfig(parsed, defaults) {
  const source = asRecord(parsed);
  const nonEmptyString = (key, fallback) => {
    const value = readTrimmedString(source, key);
    return value ? value : fallback;
  };
  const boolean = (key, fallback) => {
    const value = source[key];
    return typeof value === "boolean" ? value : fallback;
  };
  const versionLocks = {};
  const rawLocks = asRecord(source.modVersionLocks);
  for (const [key, value] of Object.entries(rawLocks)) {
    const id = key.trim().toLowerCase();
    if (!id) continue;
    if (typeof value !== "string") continue;
    const version = value.trim();
    if (version) versionLocks[id] = version;
  }
  const theme = source.theme;
  const backend = source.instanceBackend;
  const language = source.language;
  return {
    modsFolderPath: nonEmptyString("modsFolderPath", defaults.modsFolderPath),
    modsConfigPath: readTrimmedString(source, "modsConfigPath") ?? "",
    rimWorldExePath: readTrimmedString(source, "rimWorldExePath") ?? "",
    steamCmdPath: nonEmptyString("steamCmdPath", defaults.steamCmdPath),
    theme: isThemeId(theme) ? theme : defaults.theme,
    githubToken: typeof source.githubToken === "string" ? source.githubToken : "",
    backupUpdatedMods: boolean("backupUpdatedMods", true),
    autoDownloadDependencies: boolean("autoDownloadDependencies", true),
    instanceMode: boolean("instanceMode", false),
    activeInstanceId: readTrimmedString(source, "activeInstanceId") ?? "",
    instancesFolder: nonEmptyString("instancesFolder", defaults.instancesFolder),
    instanceBackend: VALID_BACKENDS.has(backend) ? backend : "auto",
    // A config from when RimPy was an instance backend keeps syncing, so those
    // users do not lose the behaviour they had.
    syncRimPyConfig: boolean("syncRimPyConfig", backend === "rimpy"),
    autoProvisionInstances: boolean("autoProvisionInstances", true),
    hasCompletedSetup: boolean("hasCompletedSetup", false),
    showCollabProjects: boolean("showCollabProjects", false),
    sorterImportPromptSeen: boolean("sorterImportPromptSeen", false),
    language: typeof language === "string" && VALID_LANGUAGES.has(language) ? language : defaults.language ?? "en",
    modVersionLocks: versionLocks,
    hideOlderVersionWarnings: boolean(
      "hideOlderVersionWarnings",
      defaults.hideOlderVersionWarnings ?? false
    )
  };
}

// electron/steamPaths.ts
var import_node_fs2 = __toESM(require("node:fs"), 1);
var import_node_os = __toESM(require("node:os"), 1);
var import_node_path3 = __toESM(require("node:path"), 1);
function parseSteamLibraryFolders(content) {
  const folders = [];
  for (const match of content.matchAll(/"path"\s+"([^"]+)"/g)) {
    const folder = match[1].replace(/\\\\/g, "\\");
    if (folder && !folders.includes(folder)) folders.push(folder);
  }
  return folders;
}
function getSteamRootCandidates(platform, env, home) {
  const roots = [];
  const push = (candidate) => {
    if (!candidate) return;
    const normalized = import_node_path3.default.normalize(candidate);
    if (!roots.includes(normalized)) roots.push(normalized);
  };
  if (platform === "win32") {
    push(env["ProgramFiles(x86)"] && import_node_path3.default.join(env["ProgramFiles(x86)"], "Steam"));
    push(env.ProgramFiles && import_node_path3.default.join(env.ProgramFiles, "Steam"));
    push(
      env.ProgramW6432 && import_node_path3.default.join(env.ProgramW6432, "Steam")
    );
  } else if (platform === "darwin") {
    push(import_node_path3.default.join(home, "Library", "Application Support", "Steam"));
  } else {
    push(import_node_path3.default.join(home, ".local", "share", "Steam"));
    push(import_node_path3.default.join(home, ".steam", "steam"));
    push(import_node_path3.default.join(home, ".steam", "root"));
  }
  return roots;
}
function readLibraryFolders(steamRoot) {
  try {
    return parseSteamLibraryFolders(
      import_node_fs2.default.readFileSync(
        import_node_path3.default.join(steamRoot, "steamapps", "libraryfolders.vdf"),
        "utf-8"
      )
    );
  } catch {
    return [];
  }
}
function getSteamLibraryFolders(platform = process.platform, env = process.env, home = import_node_os.default.homedir()) {
  const libraries = [];
  for (const root of getSteamRootCandidates(platform, env, home)) {
    if (!libraries.includes(root)) libraries.push(root);
    for (const library of readLibraryFolders(root)) {
      if (!libraries.includes(library)) libraries.push(library);
    }
  }
  return libraries;
}
function getRimWorldGameCandidates(platform = process.platform, env = process.env, home = import_node_os.default.homedir()) {
  const libraries = getSteamLibraryFolders(platform, env, home);
  if (platform === "darwin") {
    return [
      ...libraries.map(
        (library) => import_node_path3.default.join(
          library,
          "steamapps",
          "common",
          "RimWorld",
          "RimWorldMac.app"
        )
      ),
      "/Applications/RimWorldMac.app"
    ];
  }
  return libraries.map(
    (library) => import_node_path3.default.join(library, "steamapps", "common", "RimWorld")
  );
}

// electron/gameInstallPaths.ts
var import_node_child_process2 = require("node:child_process");
var import_node_fs3 = __toESM(require("node:fs"), 1);
var import_node_os2 = __toESM(require("node:os"), 1);
var import_node_path4 = __toESM(require("node:path"), 1);
var import_node_util = require("node:util");
var execFileAsync = (0, import_node_util.promisify)(import_node_child_process2.execFile);
function isRimWorldInstall(dir) {
  if (!dir) return false;
  return [
    import_node_path4.default.join(dir, "Data", "Core", "About", "About.xml"),
    // macOS keeps the game data inside the .app bundle.
    import_node_path4.default.join(
      dir,
      "Contents",
      "Resources",
      "Data",
      "Core",
      "About",
      "About.xml"
    )
  ].some((coreAbout) => import_node_fs3.default.existsSync(coreAbout));
}
async function regQuery(key, ...extra) {
  try {
    const { stdout } = await execFileAsync("reg", ["query", key, ...extra], {
      encoding: "utf-8",
      windowsHide: true,
      timeout: 1500,
      maxBuffer: 1024 * 1024
    });
    return stdout;
  } catch {
    return "";
  }
}
async function steamUninstallLocations() {
  const keys = [
    "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Steam App 294100",
    "HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Steam App 294100"
  ];
  const outputs = await Promise.all(
    keys.map((key) => regQuery(key, "/v", "InstallLocation"))
  );
  return outputs.map(
    (output) => /InstallLocation\s+REG_SZ\s+(.+)/i.exec(output)?.[1]?.trim() ?? ""
  ).filter(Boolean);
}
async function gogInstallLocations() {
  const output = await regQuery("HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games", "/s");
  return Array.from(output.matchAll(/^\s*path\s+REG_SZ\s+(.+)$/gim)).map((match) => match[1].trim()).filter(Boolean);
}
var cached = null;
async function getNonSteamRimWorldCandidates(platform = process.platform, env = process.env, home = import_node_os2.default.homedir()) {
  if (platform !== "win32") return [];
  if (cached) return cached;
  const [steam, gog] = await Promise.all([
    steamUninstallLocations(),
    gogInstallLocations()
  ]);
  const candidates = [];
  const push = (candidate) => {
    if (!candidate) return;
    const normalized = import_node_path4.default.normalize(candidate);
    if (!candidates.includes(normalized)) candidates.push(normalized);
  };
  [...steam, ...gog].forEach(push);
  const programs = env["ProgramFiles(x86)"] ?? "";
  if (programs) push(import_node_path4.default.join(programs, "GOG Galaxy", "Games", "RimWorld"));
  if (env.ProgramFiles) push(import_node_path4.default.join(env.ProgramFiles, "RimWorld"));
  push(import_node_path4.default.join(`${env.SystemDrive || "C:"}${import_node_path4.default.sep}`, "GOG Games", "RimWorld"));
  push(import_node_path4.default.join(home, "GOG Games", "RimWorld"));
  cached = candidates;
  return candidates;
}

// electron/config.ts
function getUserDataDir() {
  const override = process.env.RIMU_USER_DATA?.trim();
  if (override) return import_node_path5.default.resolve(override);
  return import_electron2.app.getPath("userData");
}
function getConfigFilePath() {
  return import_node_path5.default.join(getUserDataDir(), "config.json");
}
function detectDefaultRimWorldGameFolder() {
  for (const candidate of getRimWorldGameCandidates()) {
    if (isRimWorldInstall(candidate)) return candidate;
  }
  return "";
}
async function detectGameInstall() {
  const candidates = [
    ...getRimWorldGameCandidates(),
    ...await getNonSteamRimWorldCandidates()
  ];
  const gameFolder = candidates.find(isRimWorldInstall);
  if (!gameFolder) return null;
  return {
    gameFolder,
    modsFolderPath: import_node_path5.default.join(gameFolder, "Mods"),
    exePath: rimWorldExeIn(gameFolder)
  };
}
function rimWorldExeIn(gameFolder) {
  if (process.platform === "darwin") {
    return import_node_path5.default.join(gameFolder, "Contents", "MacOS", "RimWorld");
  }
  if (process.platform === "win32") {
    return findRimWorldExe(gameFolder);
  }
  return import_node_path5.default.join(gameFolder, "RimWorldLinux");
}
function detectDefaultModsFolder() {
  const gameFolder = detectDefaultRimWorldGameFolder();
  if (gameFolder) return import_node_path5.default.join(gameFolder, "Mods");
  return import_node_path5.default.join(getUserDataDir(), "RimWorld", "Mods");
}
function detectDefaultRimWorldExe() {
  const gameFolder = detectDefaultRimWorldGameFolder();
  if (!gameFolder) return "";
  return rimWorldExeIn(gameFolder);
}
function resolveRimWorldExePath(configured) {
  const trimmed = configured?.trim();
  if (trimmed) return trimmed;
  return detectDefaultRimWorldExe();
}
function getDefaultInstancesFolder() {
  try {
    return import_node_path5.default.join(import_electron2.app.getPath("documents"), "RIMU", "Instances");
  } catch {
    return import_node_path5.default.join(getUserDataDir(), "instances");
  }
}
function getDefaultConfig() {
  return {
    modsFolderPath: detectDefaultModsFolder(),
    modsConfigPath: "",
    rimWorldExePath: detectDefaultRimWorldExe(),
    // Empty means "find or install it for me"; no machine-specific path is
    // baked into a fresh config.
    steamCmdPath: "",
    theme: "dark",
    githubToken: "",
    backupUpdatedMods: true,
    autoDownloadDependencies: true,
    instanceMode: false,
    activeInstanceId: "",
    instancesFolder: getDefaultInstancesFolder(),
    instanceBackend: "standalone",
    syncRimPyConfig: false,
    autoProvisionInstances: true,
    hasCompletedSetup: false,
    sorterImportPromptSeen: false,
    modVersionLocks: {},
    hideOlderVersionWarnings: false
  };
}
async function ensureDir(dirPath) {
  await import_promises2.default.mkdir(dirPath, { recursive: true });
}
async function writeConfig(cfg) {
  const userDataDir = getUserDataDir();
  await ensureDir(userDataDir);
  const configFile = getConfigFilePath();
  const tempFile = `${configFile}.tmp`;
  await import_promises2.default.writeFile(tempFile, JSON.stringify(cfg, null, 2), "utf-8");
  await import_promises2.default.rename(tempFile, configFile);
}
function isErrnoException(err) {
  return err instanceof Error && "code" in err;
}
async function quarantineCorruptConfig(configFile) {
  const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
  await import_promises2.default.rename(configFile, `${configFile}.corrupt-${stamp}`);
}
async function ensureModsFolderQuietly(folderPath) {
  try {
    await ensureDir(folderPath);
  } catch (err) {
    console.warn(
      `[config] Could not create mods folder "${folderPath}":`,
      err.message
    );
  }
}
async function readConfig() {
  const defaults = getDefaultConfig();
  const configFile = getConfigFilePath();
  let raw;
  try {
    raw = await import_promises2.default.readFile(configFile, "utf-8");
  } catch (err) {
    if (isErrnoException(err) && err.code === "ENOENT") {
      await ensureModsFolderQuietly(defaults.modsFolderPath);
      await writeConfig(defaults).catch((writeErr) => {
        console.warn("[config] Could not create default config:", writeErr);
      });
      return defaults;
    }
    console.warn("[config] Could not read config; using in-memory defaults:", err);
    return defaults;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    console.warn("[config] config.json is corrupt; quarantining it:", err);
    let quarantined = false;
    try {
      await quarantineCorruptConfig(configFile);
      quarantined = true;
    } catch (renameErr) {
      console.warn("[config] Could not quarantine corrupt config:", renameErr);
    }
    if (!quarantined && import_node_fs4.default.existsSync(configFile)) {
      return defaults;
    }
    await ensureModsFolderQuietly(defaults.modsFolderPath);
    await writeConfig(defaults).catch((writeErr) => {
      console.warn("[config] Could not write default config:", writeErr);
    });
    return defaults;
  }
  const merged = mergeStoredConfig(parsed, defaults);
  await ensureModsFolderQuietly(merged.modsFolderPath);
  return merged;
}
function sanitizePublicConfig(cfg) {
  const token = cfg.githubToken.trim();
  const hasToken = token.length > 0;
  const masked = hasToken ? token.length <= 8 ? "\u2022".repeat(8) : `${token.slice(0, 4)}${"\u2022".repeat(Math.max(8, token.length - 8))}${token.slice(-4)}` : "";
  return {
    modsFolderPath: cfg.modsFolderPath,
    modsConfigPath: cfg.modsConfigPath,
    rimWorldExePath: resolveRimWorldExePath(cfg.rimWorldExePath),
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
    syncRimPyConfig: cfg.syncRimPyConfig ?? false,
    autoProvisionInstances: cfg.autoProvisionInstances,
    hasCompletedSetup: cfg.hasCompletedSetup,
    showCollabProjects: cfg.showCollabProjects,
    sorterImportPromptSeen: cfg.sorterImportPromptSeen ?? false,
    language: cfg.language ?? "en",
    modVersionLocks: cfg.modVersionLocks ?? {},
    hideOlderVersionWarnings: cfg.hideOlderVersionWarnings ?? false
  };
}
async function resolveRimWorldModsFolder(rawInput) {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error("Folder path cannot be empty.");
  }
  const normalized = import_node_path5.default.resolve(trimmed);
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
    if (findRimWorldExe(normalized)) {
      autoResolvedFromExe = true;
      targetPath = import_node_path5.default.join(normalized, "Mods");
    }
  }
  let createdModsDir = false;
  if (!import_node_fs4.default.existsSync(targetPath)) {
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
var import_node_child_process4 = require("node:child_process");
var import_node_fs14 = __toESM(require("node:fs"), 1);
var import_promises11 = __toESM(require("node:fs/promises"), 1);
var import_node_path16 = __toESM(require("node:path"), 1);
var import_node_util3 = require("node:util");

// electron/collabFlags.ts
function isRepoNotRecommended(repo) {
  const description = (repo.description ?? "").toLowerCase();
  const topics = Array.isArray(repo.topics) ? repo.topics : [];
  const hasFlagTopic = topics.some((topic) => {
    const normalized = topic.trim().toLowerCase();
    return normalized === "not-recommended" || normalized === "deprecated" || normalized.endsWith("-not-recommended") || normalized.endsWith("-deprecated");
  });
  return Boolean(repo.archived) || description.includes("not recommended") || description.includes("deprecated") || description.includes("archived") || hasFlagTopic;
}

// electron/instances.ts
var import_node_fs8 = __toESM(require("node:fs"), 1);
var import_promises5 = __toESM(require("node:fs/promises"), 1);
var import_node_path10 = __toESM(require("node:path"), 1);

// electron/legacyNames.ts
var import_node_fs5 = __toESM(require("node:fs"), 1);
var import_promises3 = __toESM(require("node:fs/promises"), 1);
var import_node_path6 = __toESM(require("node:path"), 1);
var APP_FOLDER_NAME = "RIMU";
var LEGACY_NAME_SEGMENTS = ["rimworld mod updater", "rimworld-mod-updater"];
function remapLegacyNameSegments(value, replacement = APP_FOLDER_NAME) {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/[\\/]+/);
  let changed = false;
  const next = parts.map((segment) => {
    if (LEGACY_NAME_SEGMENTS.includes(segment.trim().toLowerCase())) {
      changed = true;
      return replacement;
    }
    return segment;
  });
  return changed ? next.join(import_node_path6.default.sep) : null;
}
function remapLegacyPathIfUsable(value) {
  const mapped = remapLegacyNameSegments(value);
  if (!mapped) return null;
  const resolvedValue = import_node_path6.default.resolve(value);
  if (samePath(mapped, resolvedValue)) return null;
  if (import_node_fs5.default.existsSync(mapped)) return mapped;
  if (!import_node_fs5.default.existsSync(resolvedValue)) return mapped;
  return null;
}
var MERGE_MARKER = ".rimu-legacy-merge.json";
function samePath(a, b) {
  const left = import_node_path6.default.resolve(a);
  const right = import_node_path6.default.resolve(b);
  if (process.platform === "win32" || process.platform === "darwin") {
    return left.toLowerCase() === right.toLowerCase();
  }
  return left === right;
}
async function migrateLegacyNameFolders(pairs) {
  const result = {
    renamed: [],
    merged: [],
    skipped: [],
    failed: []
  };
  for (const pair of pairs) {
    const legacy = import_node_path6.default.resolve(pair.legacyRoot);
    const target = import_node_path6.default.resolve(pair.newRoot);
    if (samePath(legacy, target)) continue;
    if (!import_node_fs5.default.existsSync(legacy)) continue;
    if (import_node_fs5.default.existsSync(import_node_path6.default.join(target, MERGE_MARKER))) {
      result.skipped.push(target);
      continue;
    }
    if (!import_node_fs5.default.existsSync(target)) {
      try {
        await import_promises3.default.mkdir(import_node_path6.default.dirname(target), { recursive: true });
        await import_promises3.default.rename(legacy, target);
        result.renamed.push(target);
        continue;
      } catch {
      }
    }
    try {
      await import_promises3.default.mkdir(target, { recursive: true });
      await import_promises3.default.cp(legacy, target, {
        recursive: true,
        force: false,
        errorOnExist: false
      });
      await import_promises3.default.writeFile(
        import_node_path6.default.join(target, MERGE_MARKER),
        JSON.stringify(
          { from: legacy, to: target, at: (/* @__PURE__ */ new Date()).toISOString() },
          null,
          2
        ),
        "utf-8"
      );
      result.merged.push(target);
    } catch {
      result.failed.push(target);
    }
  }
  return result;
}

// electron/instancesView.ts
var import_node_path7 = __toESM(require("node:path"), 1);
function isInsideFolder(target, folder) {
  if (!target || !folder) return false;
  const norm = (value) => import_node_path7.default.resolve(value).replace(/[\/]+$/, "").toLowerCase();
  const child = norm(target);
  const parent = norm(folder);
  return child === parent || child.startsWith(parent + import_node_path7.default.sep);
}
function adoptedRimSortId(modsFolderPath) {
  return `rimsort-${Buffer.from(modsFolderPath.toLowerCase()).toString("base64url").slice(0, 40)}`;
}
function pickBackendInstances(params) {
  const { own, folder, backend, rimSortEntries = [] } = params;
  const inFolder = own.filter(
    (instance) => isInsideFolder(instance.modsFolderPath, folder)
  );
  if (backend !== "rimsort") return inFolder;
  const seen = new Set(own.map((instance) => instance.modsFolderPath.toLowerCase()));
  const adopted = [];
  for (const entry of rimSortEntries) {
    if (!entry.localFolder) continue;
    if (seen.has(entry.localFolder.toLowerCase())) continue;
    seen.add(entry.localFolder.toLowerCase());
    const configDir = entry.configFolder || import_node_path7.default.join(import_node_path7.default.dirname(entry.localFolder), "SaveData", "Config");
    const now = params.now ?? (/* @__PURE__ */ new Date()).toISOString();
    adopted.push({
      id: adoptedRimSortId(entry.localFolder),
      name: entry.name,
      modsFolderPath: entry.localFolder,
      modsConfigPath: import_node_path7.default.join(configDir, "ModsConfig.xml"),
      description: "Managed by RimSort",
      createdAt: now,
      updatedAt: now
    });
  }
  return [...inFolder, ...adopted];
}

// electron/rimsort.ts
var import_node_child_process3 = require("node:child_process");
var import_node_fs7 = __toESM(require("node:fs"), 1);
var import_promises4 = __toESM(require("node:fs/promises"), 1);
var import_node_os3 = __toESM(require("node:os"), 1);
var import_node_path9 = __toESM(require("node:path"), 1);
var import_node_util2 = require("node:util");

// electron/sorterPaths.ts
var import_node_fs6 = __toESM(require("node:fs"), 1);
var import_node_path8 = __toESM(require("node:path"), 1);
function parseSaveDataFolder(runArgs) {
  const parts = Array.isArray(runArgs) ? runArgs.filter((part) => typeof part === "string") : typeof runArgs === "string" ? [runArgs] : [];
  for (const part of parts) {
    const match = part.match(/-savedatafolder=(?:"([^"]+)"|(\S+))/i);
    const value = (match?.[1] ?? match?.[2] ?? "").trim();
    if (value) return value;
  }
  return "";
}
function isDirectory(target) {
  try {
    return import_node_fs6.default.statSync(target).isDirectory();
  } catch {
    return false;
  }
}
function isRimSortInstanceFolder(rimSortDataDir, target) {
  if (!rimSortDataDir || !target) return false;
  const instancesDir = import_node_path8.default.join(import_node_path8.default.resolve(rimSortDataDir), "instances");
  const resolved = import_node_path8.default.resolve(target);
  if (resolved.toLowerCase() === instancesDir.toLowerCase()) return false;
  return import_node_path8.default.dirname(resolved).toLowerCase() === instancesDir.toLowerCase();
}
function resolveRimSortModsFolder(localFolder) {
  if (!localFolder) return "";
  if (import_node_path8.default.basename(localFolder).toLowerCase() === "mods") return localFolder;
  const nested = import_node_path8.default.join(localFolder, "Mods");
  return isDirectory(nested) ? nested : localFolder;
}

// electron/rimsort.ts
var execFileAsync2 = (0, import_node_util2.promisify)(import_node_child_process3.execFile);
function getRimSortDataDir(platform = process.platform) {
  if (platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || import_node_path9.default.join(import_node_os3.default.homedir(), "AppData", "Local");
    return import_node_path9.default.join(localAppData, "RimSort");
  }
  if (platform === "darwin") {
    return import_node_path9.default.join(import_node_os3.default.homedir(), "Library", "Application Support", "RimSort");
  }
  const xdgDataHome = process.env.XDG_DATA_HOME || import_node_path9.default.join(import_node_os3.default.homedir(), ".local", "share");
  return import_node_path9.default.join(xdgDataHome, "RimSort");
}
function getStandardRimSortExecutableCandidates(platform = process.platform) {
  const candidates = [];
  const exeNames = platform === "win32" ? ["RimSort.exe"] : ["RimSort", "rimsort"];
  const pathEnv = process.env.PATH || "";
  if (pathEnv) {
    for (const dir of pathEnv.split(import_node_path9.default.delimiter)) {
      const trimmed = dir.trim();
      if (!trimmed) continue;
      for (const exeName of exeNames) {
        candidates.push(import_node_path9.default.join(trimmed, exeName));
      }
    }
  }
  if (platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || import_node_path9.default.join(import_node_os3.default.homedir(), "AppData", "Local");
    const programFiles = process.env.ProgramFiles || "C:\\Program Files";
    const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    candidates.push(
      import_node_path9.default.join(localAppData, "Programs", "RimSort", "RimSort.exe"),
      import_node_path9.default.join(localAppData, "RimSort", "RimSort.exe"),
      import_node_path9.default.join(programFiles, "RimSort", "RimSort.exe"),
      import_node_path9.default.join(programFilesX86, "RimSort", "RimSort.exe"),
      import_node_path9.default.join(
        `${process.env.SystemDrive || "C:"}${import_node_path9.default.sep}`,
        "RimSort",
        "RimSort.exe"
      )
    );
  } else if (platform === "darwin") {
    candidates.push(
      "/Applications/RimSort.app/Contents/MacOS/RimSort",
      "/Applications/RimSort.app",
      import_node_path9.default.join(import_node_os3.default.homedir(), "Applications", "RimSort.app", "Contents", "MacOS", "RimSort"),
      import_node_path9.default.join(import_node_os3.default.homedir(), "Applications", "RimSort.app")
    );
  } else {
    candidates.push(
      "/usr/bin/rimsort",
      "/usr/local/bin/rimsort",
      import_node_path9.default.join(import_node_os3.default.homedir(), ".local", "bin", "rimsort"),
      "/opt/RimSort/RimSort",
      import_node_path9.default.join(import_node_os3.default.homedir(), "Applications", "RimSort.AppImage")
    );
  }
  return Array.from(new Set(candidates));
}
function findRimSortExecutable(platform = process.platform) {
  for (const candidate of getStandardRimSortExecutableCandidates(platform)) {
    try {
      if (import_node_fs7.default.existsSync(candidate)) {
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
      const { stdout: stdout2 } = await execFileAsync2(
        "tasklist",
        ["/FI", "IMAGENAME eq RimSort.exe", "/FO", "CSV", "/NH"],
        { windowsHide: true, timeout: 4e3 }
      );
      return stdout2.toLowerCase().includes("rimsort.exe");
    }
    const { stdout } = await execFileAsync2("pgrep", ["-i", "-x", "rimsort"], {
      timeout: 4e3
    });
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}
async function resolveRimSortInstancesDir(dataDir = getRimSortDataDir(), settingsJsonPath = import_node_path9.default.join(dataDir, "settings.json")) {
  const fallback = import_node_path9.default.join(dataDir, "instances");
  try {
    const raw = await import_promises4.default.readFile(settingsJsonPath, "utf-8");
    const parsed = JSON.parse(raw);
    const folders = Object.values(parsed?.instances ?? {}).map(
      (entry) => typeof entry?.local_folder === "string" ? entry.local_folder.trim() : ""
    ).filter(Boolean);
    if (folders.length === 0) return fallback;
    const instanceDirs = folders.map((folder) => {
      const normalized = import_node_path9.default.normalize(folder);
      return import_node_path9.default.basename(normalized).toLowerCase() === "mods" ? import_node_path9.default.dirname(normalized) : normalized;
    });
    const parents = new Set(
      instanceDirs.map((dir2) => import_node_path9.default.dirname(dir2).toLowerCase())
    );
    if (parents.size !== 1) return fallback;
    const dir = import_node_path9.default.dirname(instanceDirs[0]);
    if (!dir || dir === import_node_path9.default.parse(dir).root) return fallback;
    if (import_node_fs7.default.existsSync(dir) && import_node_fs7.default.statSync(dir).isDirectory()) return dir;
  } catch {
  }
  return fallback;
}
async function detectRimSort() {
  const dataDir = getRimSortDataDir();
  const settingsJsonPath = import_node_path9.default.join(dataDir, "settings.json");
  const instancesDir = await resolveRimSortInstancesDir(dataDir, settingsJsonPath);
  let hasSettings = false;
  let hasInstancesDir = false;
  try {
    hasSettings = import_node_fs7.default.existsSync(settingsJsonPath) && import_node_fs7.default.statSync(settingsJsonPath).isFile();
  } catch {
    hasSettings = false;
  }
  try {
    hasInstancesDir = import_node_fs7.default.existsSync(instancesDir) && import_node_fs7.default.statSync(instancesDir).isDirectory();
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
      await execFileAsync2("taskkill", ["/IM", "RimSort.exe", "/F"], {
        windowsHide: true,
        timeout: 5e3
      });
    } else {
      await execFileAsync2("pkill", ["-i", "-x", "rimsort"], {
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
  if (!exe || !import_node_fs7.default.existsSync(exe)) {
    return { launched: false, error: "RimSort executable not found." };
  }
  try {
    const child = (0, import_node_child_process3.spawn)(exe, [], {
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
  const settingsJsonPath = import_node_path9.default.join(dataDir, "settings.json");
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
  if (import_node_fs7.default.existsSync(settingsJsonPath)) {
    try {
      const raw = await import_promises4.default.readFile(settingsJsonPath, "utf-8");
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
    await import_promises4.default.mkdir(dataDir, { recursive: true });
    await import_promises4.default.writeFile(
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
  const settingsJsonPath = import_node_path9.default.join(dataDir, "settings.json");
  if (!import_node_fs7.default.existsSync(settingsJsonPath)) return null;
  try {
    const raw = await import_promises4.default.readFile(settingsJsonPath, "utf-8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const currentInstance = typeof parsed.current_instance === "string" ? parsed.current_instance.trim() : "";
    const instances = [];
    if (parsed.instances && typeof parsed.instances === "object") {
      for (const [key, raw2] of Object.entries(parsed.instances)) {
        if (!raw2 || typeof raw2 !== "object") continue;
        const val = raw2;
        const name = typeof val.name === "string" && val.name.trim() ? val.name.trim() : key;
        const localFolder = typeof val.local_folder === "string" ? val.local_folder.trim() : "";
        const configFolder = typeof val.config_folder === "string" ? val.config_folder.trim() : "";
        const gameFolder = typeof val.game_folder === "string" ? val.game_folder.trim() : "";
        if (name && localFolder) {
          instances.push({
            name,
            localFolder,
            configFolder,
            gameFolder,
            saveDataFolder: parseSaveDataFolder(val.run_args)
          });
        }
      }
    }
    return { currentInstance, instances };
  } catch {
    return null;
  }
}
function watchRimSortSettings(onChanged, dataDir = getRimSortDataDir()) {
  if (!import_node_fs7.default.existsSync(dataDir)) {
    return () => {
    };
  }
  const settingsJsonPath = import_node_path9.default.join(dataDir, "settings.json");
  let lastMtimeMs = 0;
  try {
    if (import_node_fs7.default.existsSync(settingsJsonPath)) {
      lastMtimeMs = import_node_fs7.default.statSync(settingsJsonPath).mtimeMs;
    }
  } catch {
    lastMtimeMs = 0;
  }
  let debounceTimer = null;
  const triggerIfChanged = () => {
    try {
      if (!import_node_fs7.default.existsSync(settingsJsonPath)) return;
      const mtimeMs = import_node_fs7.default.statSync(settingsJsonPath).mtimeMs;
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
    watcher = import_node_fs7.default.watch(dataDir, (_eventType, filename) => {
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
  const settingsJsonPath = import_node_path9.default.join(dataDir, "settings.json");
  if (!import_node_fs7.default.existsSync(settingsJsonPath)) {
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
    const raw = await import_promises4.default.readFile(settingsJsonPath, "utf-8");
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
    await import_promises4.default.writeFile(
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
  return import_node_path10.default.join(instancesFolder, "instances.json");
}
function sanitizeFolderSegment(name) {
  const cleaned = name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return cleaned || `instance-${Date.now()}`;
}
async function loadInstancesFromFolder(instancesFolder) {
  const filePath = getInstancesFilePath(instancesFolder);
  if (!import_node_fs8.default.existsSync(filePath)) {
    return [];
  }
  try {
    const raw = await import_promises5.default.readFile(filePath, "utf-8");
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
  await import_promises5.default.writeFile(filePath, JSON.stringify(payload, null, 2), "utf-8");
}
async function repairLegacyNamePaths() {
  const cfg = await readConfig();
  let repairedPaths = 0;
  const nextCfg = { ...cfg };
  const mappedInstancesFolder = remapLegacyPathIfUsable(cfg.instancesFolder);
  const oldHasInstanceList = import_node_fs8.default.existsSync(
    import_node_path10.default.join(cfg.instancesFolder, "instances.json")
  );
  const newHasInstanceList = Boolean(
    mappedInstancesFolder && import_node_fs8.default.existsSync(import_node_path10.default.join(mappedInstancesFolder, "instances.json"))
  );
  if (mappedInstancesFolder && (!oldHasInstanceList || newHasInstanceList)) {
    nextCfg.instancesFolder = mappedInstancesFolder;
    repairedPaths += 1;
  }
  const mappedModsFolder = remapLegacyPathIfUsable(cfg.modsFolderPath);
  if (mappedModsFolder) {
    nextCfg.modsFolderPath = mappedModsFolder;
    repairedPaths += 1;
  }
  const mappedModsConfig = cfg.modsConfigPath ? remapLegacyPathIfUsable(cfg.modsConfigPath) : null;
  if (mappedModsConfig) {
    nextCfg.modsConfigPath = mappedModsConfig;
    repairedPaths += 1;
  }
  const instances = await loadInstancesFromFolder(nextCfg.instancesFolder);
  let instancesChanged = false;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const nextInstances = instances.map((instance) => {
    const mappedMods = remapLegacyPathIfUsable(instance.modsFolderPath);
    const mappedConfig = instance.modsConfigPath ? remapLegacyPathIfUsable(instance.modsConfigPath) : null;
    if (!mappedMods && !mappedConfig) return instance;
    instancesChanged = true;
    repairedPaths += (mappedMods ? 1 : 0) + (mappedConfig ? 1 : 0);
    return {
      ...instance,
      modsFolderPath: mappedMods ?? instance.modsFolderPath,
      modsConfigPath: mappedConfig ?? instance.modsConfigPath,
      updatedAt: now
    };
  });
  if (nextCfg.instancesFolder !== cfg.instancesFolder || nextCfg.modsFolderPath !== cfg.modsFolderPath || nextCfg.modsConfigPath !== cfg.modsConfigPath) {
    await writeConfig(nextCfg);
  }
  if (instancesChanged) {
    await saveInstancesToFolder(nextCfg.instancesFolder, nextInstances);
  }
  return { repairedPaths };
}
async function resolveBackendInstancesFolder(cfg) {
  const backend = cfg.instanceBackend === "rimsort" || cfg.instanceBackend === "rimpy" ? cfg.instanceBackend : "standalone";
  if (backend !== "rimsort") return { folder: cfg.instancesFolder, backend };
  const dataDir = getRimSortDataDir();
  const settingsJsonPath = import_node_path10.default.join(dataDir, "settings.json");
  const instancesDir = await resolveRimSortInstancesDir(dataDir, settingsJsonPath);
  const present = import_node_fs8.default.existsSync(settingsJsonPath) || import_node_fs8.default.existsSync(instancesDir) || Boolean(findRimSortExecutable());
  if (!present) {
    return { folder: cfg.instancesFolder, backend: "standalone" };
  }
  return { folder: instancesDir, backend };
}
async function loadBackendInstances(cfg) {
  const { folder, backend } = await resolveBackendInstancesFolder(cfg);
  const own = await loadInstancesFromFolder(cfg.instancesFolder);
  const snapshot = backend === "rimsort" ? await readRimSortInstancesSnapshot() : null;
  return {
    folder,
    backend,
    instances: pickBackendInstances({
      own,
      folder,
      backend,
      rimSortEntries: snapshot?.instances ?? []
    })
  };
}
async function listInstances() {
  const cfg = await readConfig();
  const { instances, folder } = await loadBackendInstances(cfg);
  const activeInstance = instances.find((i) => i.id === cfg.activeInstanceId) ?? instances[0] ?? null;
  if (activeInstance && activeInstance.id !== cfg.activeInstanceId) {
    await writeConfig({ ...cfg, activeInstanceId: activeInstance.id });
  }
  return {
    instancesFolder: folder,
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
  const { folder: backendFolder } = await resolveBackendInstancesFolder(cfg);
  let modsFolderPath = input.modsFolderPath?.trim() || "";
  if (!modsFolderPath) {
    modsFolderPath = import_node_path10.default.join(backendFolder, safeSlug, "Mods");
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
async function deleteInstance(id, options) {
  const cfg = await readConfig();
  const own = await loadInstancesFromFolder(cfg.instancesFolder);
  const target = own.find((i) => i.id === id) ?? (await loadBackendInstances(cfg)).instances.find((i) => i.id === id);
  const nextInstances = own.filter((i) => i.id !== id);
  await saveInstancesToFolder(cfg.instancesFolder, nextInstances);
  let folderPath;
  let removedFolder = false;
  if (target) {
    await removeInstanceFromRimSortSettings(target.name).catch(() => {
    });
    try {
      const modsDir = import_node_path10.default.resolve(target.modsFolderPath);
      const instanceRoot = import_node_path10.default.dirname(modsDir);
      const isIsolatedInstance2 = import_node_path10.default.basename(modsDir).toLowerCase() === "mods" && import_node_path10.default.basename(import_node_path10.default.dirname(instanceRoot)).toLowerCase() === "instances" && modsDir.toLowerCase() !== import_node_path10.default.resolve(cfg.modsFolderPath).toLowerCase();
      if (isIsolatedInstance2) {
        folderPath = instanceRoot;
        if (options?.deleteFolder && import_node_fs8.default.existsSync(instanceRoot)) {
          await import_promises5.default.rm(instanceRoot, { recursive: true, force: true });
          removedFolder = true;
        }
      }
    } catch {
    }
  }
  const visible = (await loadBackendInstances(cfg)).instances;
  let nextActiveId = cfg.activeInstanceId;
  if (cfg.activeInstanceId === id) {
    nextActiveId = visible[0]?.id ?? "";
    await writeConfig({ ...cfg, activeInstanceId: nextActiveId });
  }
  return {
    instances: visible,
    activeInstanceId: nextActiveId,
    folderPath,
    removedFolder
  };
}
async function setActiveInstance(id) {
  const cfg = await readConfig();
  const instances = (await loadBackendInstances(cfg)).instances;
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
    const instances = (await loadBackendInstances(cfg)).instances;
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
var import_node_fs13 = __toESM(require("node:fs"), 1);
var import_promises10 = __toESM(require("node:fs/promises"), 1);
var import_node_os4 = __toESM(require("node:os"), 1);
var import_node_path15 = __toESM(require("node:path"), 1);

// electron/aboutXml.ts
var import_node_fs9 = __toESM(require("node:fs"), 1);
var import_promises6 = __toESM(require("node:fs/promises"), 1);
var import_node_path11 = __toESM(require("node:path"), 1);
function isConfinedChild(baseDir, childName) {
  if (!childName || childName.includes("/") || childName.includes("\\")) {
    return null;
  }
  const normalizedBase = import_node_path11.default.resolve(baseDir);
  const resolved = import_node_path11.default.resolve(normalizedBase, childName);
  if (!resolved.startsWith(normalizedBase + import_node_path11.default.sep)) {
    return null;
  }
  return resolved;
}
async function readPublishedFileId(modDir) {
  const candidates = [
    import_node_path11.default.join(modDir, "About", "PublishedFileId.txt"),
    import_node_path11.default.join(modDir, "PublishedFileId.txt")
  ];
  for (const candidate of candidates) {
    try {
      const raw = (await import_promises6.default.readFile(candidate, "utf-8")).trim();
      if (/^\d{5,12}$/.test(raw)) {
        return raw;
      }
    } catch {
    }
  }
  return void 0;
}
async function findInstalledWorkshopMod(modsFolderPath, workshopId) {
  const cleanId = workshopId.trim();
  if (!/^\d{5,12}$/.test(cleanId)) return null;
  const direct = isConfinedChild(modsFolderPath, cleanId);
  if (direct && import_node_fs9.default.existsSync(import_node_path11.default.join(direct, "About", "About.xml"))) {
    return { folder: cleanId, modDir: direct };
  }
  let entries;
  try {
    entries = await import_promises6.default.readdir(modsFolderPath, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const modDir = import_node_path11.default.join(modsFolderPath, entry.name);
    if (!import_node_fs9.default.existsSync(import_node_path11.default.join(modDir, "About", "About.xml"))) continue;
    if (await readPublishedFileId(modDir) === cleanId) {
      return { folder: entry.name, modDir };
    }
  }
  return null;
}
async function readModDisplayName(modDir, fallback) {
  try {
    const xml = await import_promises6.default.readFile(import_node_path11.default.join(modDir, "About", "About.xml"), "utf-8");
    const match = xml.match(/<name>([\s\S]*?)<\/name>/i);
    if (!match) return fallback;
    const name = match[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim();
    return name || fallback;
  } catch {
    return fallback;
  }
}

// electron/installMod.ts
var import_node_fs10 = __toESM(require("node:fs"), 1);
var import_promises7 = __toESM(require("node:fs/promises"), 1);
var import_node_path12 = __toESM(require("node:path"), 1);
async function assertModContent(dir) {
  if (import_node_fs10.default.existsSync(import_node_path12.default.join(dir, "About", "About.xml"))) return;
  throw new Error(
    "The downloaded copy has no About/About.xml, so RimWorld would not load it as a mod. Nothing was changed."
  );
}
async function installModFolder(params) {
  const { stagingModDir, modsFolderPath, modId, backupRoot } = params;
  const destDir = isConfinedChild(modsFolderPath, modId);
  if (!destDir) {
    throw new Error(`Invalid destination mod ID: ${modId}`);
  }
  await import_promises7.default.mkdir(modsFolderPath, { recursive: true });
  const stagingTarget = import_node_path12.default.join(
    modsFolderPath,
    `.rimu-new-${import_node_path12.default.basename(destDir)}`
  );
  await import_promises7.default.rm(stagingTarget, { recursive: true, force: true });
  try {
    await import_promises7.default.cp(stagingModDir, stagingTarget, { recursive: true });
    await assertModContent(stagingTarget);
  } catch (err) {
    await import_promises7.default.rm(stagingTarget, { recursive: true, force: true }).catch(() => {
    });
    throw err;
  }
  let backedUpPath;
  if (import_node_fs10.default.existsSync(destDir)) {
    if (backupRoot) {
      await import_promises7.default.mkdir(backupRoot, { recursive: true });
      const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
      backedUpPath = import_node_path12.default.join(backupRoot, `${modId}-${stamp}`);
      await import_promises7.default.cp(destDir, backedUpPath, { recursive: true, force: true });
    }
    await import_promises7.default.rm(destDir, { recursive: true, force: true });
  }
  try {
    await import_promises7.default.rename(stagingTarget, destDir);
  } catch (err) {
    if (backedUpPath && !import_node_fs10.default.existsSync(destDir)) {
      await import_promises7.default.cp(backedUpPath, destDir, { recursive: true, force: true }).catch(() => {
      });
    }
    await import_promises7.default.rm(stagingTarget, { recursive: true, force: true }).catch(() => {
    });
    throw err;
  }
  return { destDir, backedUpPath };
}

// electron/modHealth.ts
function brokenModReason({
  hasAboutXml,
  declaresPackageId
}) {
  if (!hasAboutXml) {
    return "No About/About.xml \u2014 RimWorld will not load this folder.";
  }
  if (!declaresPackageId) {
    return "About.xml has no <packageId> \u2014 load order and updates cannot identify it.";
  }
  return "";
}

// electron/aboutParse.ts
var NESTED_META_TAGS = [
  "modDependencies",
  "modDependenciesByVersion",
  "loadAfter",
  "loadBefore",
  "forceLoadAfter",
  "forceLoadBefore",
  "incompatibleWith",
  "incompatibleWithVersion"
];
function stripComments(xml) {
  return xml.replace(/<!--[\s\S]*?-->/g, "");
}
function withoutNestedMetaBlocks(xml) {
  let out = stripComments(xml);
  for (const tag of NESTED_META_TAGS) {
    out = out.replace(
      new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}>`, "gi"),
      ""
    );
  }
  return out;
}
function extractXmlTag(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? match[1].trim() : "";
}
function extractSupportedVersions(xml) {
  const blockMatch = xml.match(
    /<supportedVersions>([\s\S]*?)<\/supportedVersions>/i
  );
  if (!blockMatch) return [];
  const items = Array.from(blockMatch[1].matchAll(/<li>(.*?)<\/li>/gi)).map((m) => m[1].trim()).filter(Boolean);
  return items;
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
  const rootXml = withoutNestedMetaBlocks(xml);
  const name = extractXmlTag(rootXml, "name") || fallbackName;
  const author = extractXmlTag(rootXml, "author") || "Unknown Author";
  const declaredPackageId = extractXmlTag(rootXml, "packageId");
  const packageId = declaredPackageId || `local.${fallbackName.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  const version = extractXmlTag(rootXml, "modVersion") || "1.0.0";
  const supportedVersions = extractSupportedVersions(rootXml);
  const description = extractXmlTag(rootXml, "description") || "";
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
    declaresPackageId: declaredPackageId.length > 0,
    version,
    supportedVersions,
    description,
    dependencies: Array.from(depMap.values())
  };
}

// electron/dlc.ts
var import_node_fs11 = __toESM(require("node:fs"), 1);
var import_promises8 = __toESM(require("node:fs/promises"), 1);
var import_node_path13 = __toESM(require("node:path"), 1);
var GAME_PACKAGE_ORDER = [
  "ludeon.rimworld",
  "ludeon.rimworld.royalty",
  "ludeon.rimworld.ideology",
  "ludeon.rimworld.biotech",
  "ludeon.rimworld.anomaly",
  "ludeon.rimworld.odyssey"
];
function rimSortGameFolders() {
  try {
    const settings = JSON.parse(
      import_node_fs11.default.readFileSync(import_node_path13.default.join(getRimSortDataDir(), "settings.json"), "utf-8")
    );
    const instances = settings?.instances;
    if (!instances || typeof instances !== "object") return [];
    return Object.values(instances).map(
      (instance) => typeof instance?.game_folder === "string" ? instance.game_folder : ""
    ).filter(Boolean);
  } catch {
    return [];
  }
}
function isGameFolder(candidate) {
  return Boolean(candidate) && import_node_fs11.default.existsSync(import_node_path13.default.join(candidate, "Data", "Core", "About", "About.xml"));
}
function findRimWorldGameFolder(configuredExePath, fallbackModsFolderPath) {
  const candidates = [];
  const exe = configuredExePath?.trim();
  if (exe) candidates.push(import_node_path13.default.dirname(exe));
  const modsFolder = fallbackModsFolderPath?.trim();
  if (modsFolder) candidates.push(import_node_path13.default.dirname(modsFolder));
  candidates.push(...rimSortGameFolders());
  for (const candidate of candidates) {
    if (!candidate) continue;
    const resolved = import_node_path13.default.resolve(candidate);
    if (isGameFolder(resolved)) return resolved;
  }
  return null;
}
async function detectGamePackages(gameFolder) {
  if (!gameFolder) return [];
  const dataDir = import_node_path13.default.join(gameFolder, "Data");
  let entries;
  try {
    entries = await import_promises8.default.readdir(dataDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const found = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const aboutPath = import_node_path13.default.join(dataDir, entry.name, "About", "About.xml");
    if (!import_node_fs11.default.existsSync(aboutPath)) continue;
    try {
      const xml = await import_promises8.default.readFile(aboutPath, "utf-8");
      const parsed = parseAboutXml(xml, entry.name);
      const packageId = parsed.packageId.trim().toLowerCase();
      const order = GAME_PACKAGE_ORDER.indexOf(packageId);
      if (order < 0) continue;
      found.push({
        folder: `Data/${entry.name}`,
        packageId,
        name: parsed.name,
        version: parsed.version,
        supportedVersions: parsed.supportedVersions,
        author: parsed.author,
        isCore: order === 0
      });
    } catch {
    }
  }
  return found.sort(
    (a, b) => GAME_PACKAGE_ORDER.indexOf(a.packageId) - GAME_PACKAGE_ORDER.indexOf(b.packageId)
  );
}

// electron/modsConfigXml.ts
var import_node_fs12 = __toESM(require("node:fs"), 1);
var import_promises9 = __toESM(require("node:fs/promises"), 1);
var import_node_path14 = __toESM(require("node:path"), 1);
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function setActiveModInXml(xml, packageId, enabled) {
  const target = packageId.trim().toLowerCase();
  if (!target || !/^[a-z0-9._-]+$/.test(target)) {
    throw new Error(`Invalid package id: ${packageId}`);
  }
  const blockMatch = xml.match(/<activeMods>([\s\S]*?)<\/activeMods>/i);
  if (!blockMatch) {
    throw new Error("ModsConfig.xml has no <activeMods> list.");
  }
  const block = blockMatch[1];
  const itemPattern = new RegExp(
    `[ \\t]*<li>\\s*${escapeRegExp(target)}\\s*</li>[ \\t]*`,
    "i"
  );
  const alreadyActive = [...block.matchAll(/<li>([\s\S]*?)<\/li>/gi)].some(
    (m) => m[1].trim().toLowerCase() === target
  );
  if (enabled) {
    if (alreadyActive) return { xml, changed: false };
    const newline = block.includes("\r\n") ? "\r\n" : "\n";
    const indent = block.match(/\r?\n([ \t]+)<li>/)?.[1] ?? "    ";
    const insert = `${newline}${indent}<li>${target}</li>`;
    const trailing = block.match(/(\r?\n)([ \t]*)$/);
    const nextBlock2 = trailing ? `${block.slice(0, block.length - trailing[0].length)}${insert}${trailing[0]}` : `${block}${insert}`;
    return { xml: xml.replace(block, () => nextBlock2), changed: true };
  }
  if (!alreadyActive) return { xml, changed: false };
  let nextBlock = block.replace(
    new RegExp(`\\r?\\n${itemPattern.source}`, "i"),
    () => ""
  );
  if (nextBlock === block) {
    nextBlock = block.replace(itemPattern, () => "");
  }
  if (nextBlock === block) {
    nextBlock = block.replace(
      new RegExp(`<li>\\s*${escapeRegExp(target)}\\s*</li>`, "i"),
      () => ""
    );
  }
  return { xml: xml.replace(block, () => nextBlock), changed: true };
}
function listActiveModIds(xml) {
  const block = xml.match(/<activeMods>([\s\S]*?)<\/activeMods>/i);
  if (!block) return [];
  return [...block[1].matchAll(/<li>([\s\S]*?)<\/li>/gi)].map(
    (m) => m[1].trim().toLowerCase()
  );
}
function pruneActiveModsInXml(xml, availablePackageIds) {
  const available = new Set(
    [...availablePackageIds].map((id) => id.trim().toLowerCase())
  );
  const active = listActiveModIds(xml);
  const removed = active.filter((id) => !available.has(id));
  let next = xml;
  for (const id of removed) {
    next = setActiveModInXml(next, id, false).xml;
  }
  return { xml: next, removed };
}
async function pruneModsConfigToAvailable(modsConfigPath, availablePackageIds) {
  if (!import_node_fs12.default.existsSync(modsConfigPath)) return { removed: [], backedUp: false };
  const available = new Set(
    [...availablePackageIds].map((id) => id.trim().toLowerCase())
  );
  if (available.size === 0) return { removed: [], backedUp: false };
  const xml = await import_promises9.default.readFile(modsConfigPath, "utf-8");
  const result = pruneActiveModsInXml(xml, available);
  if (result.removed.length === 0) return { removed: [], backedUp: false };
  let backedUp = false;
  try {
    await import_promises9.default.copyFile(modsConfigPath, `${modsConfigPath}.rimu-backup`);
    backedUp = true;
  } catch {
  }
  const tempPath = `${modsConfigPath}.rimu.tmp`;
  await import_promises9.default.writeFile(tempPath, result.xml, "utf-8");
  await import_promises9.default.rename(tempPath, modsConfigPath);
  return { removed: result.removed, backedUp };
}
async function mirrorModsConfig(sourcePath, targetPath) {
  if (!sourcePath || !targetPath) return false;
  if (import_node_path14.default.resolve(sourcePath) === import_node_path14.default.resolve(targetPath)) return false;
  if (!import_node_fs12.default.existsSync(sourcePath)) return false;
  const sourceXml = await import_promises9.default.readFile(sourcePath, "utf-8");
  let targetXml = "";
  try {
    targetXml = await import_promises9.default.readFile(targetPath, "utf-8");
  } catch {
    targetXml = "";
  }
  if (targetXml === sourceXml) return false;
  await import_promises9.default.mkdir(import_node_path14.default.dirname(targetPath), { recursive: true });
  if (targetXml) {
    await import_promises9.default.copyFile(targetPath, `${targetPath}.rimu-backup`).catch(() => {
    });
  }
  const tempPath = `${targetPath}.rimu.tmp`;
  await import_promises9.default.writeFile(tempPath, sourceXml, "utf-8");
  await import_promises9.default.rename(tempPath, targetPath);
  return true;
}
async function writeModActiveToModsConfig(modsConfigPath, packageId, enabled) {
  if (!import_node_fs12.default.existsSync(modsConfigPath)) {
    throw new Error(`ModsConfig.xml not found at ${modsConfigPath}.`);
  }
  const xml = await import_promises9.default.readFile(modsConfigPath, "utf-8");
  const result = setActiveModInXml(xml, packageId, enabled);
  if (result.changed) {
    const tempPath = `${modsConfigPath}.rimu.tmp`;
    await import_promises9.default.writeFile(tempPath, result.xml, "utf-8");
    await import_promises9.default.rename(tempPath, modsConfigPath);
  }
  return { path: modsConfigPath, changed: result.changed };
}

// electron/loadOrder.ts
var KNOWN_TIER_ZERO_MODS = /* @__PURE__ */ new Set([
  "zetrith.prepatcher",
  "brrainz.harmony",
  "brrainz.visualexceptions",
  "ludeon.rimworld",
  "ludeon.rimworld.royalty",
  "ludeon.rimworld.ideology",
  "ludeon.rimworld.biotech",
  "ludeon.rimworld.anomaly",
  "ludeon.rimworld.odyssey"
]);
var KNOWN_TIER_ONE_MODS = /* @__PURE__ */ new Set([
  "adaptive.storage.framework",
  "aoba.framework",
  "aoba.exosuit.framework",
  "ebsg.framework",
  "imranfish.xmlextensions",
  "thesepeople.ritualattachableoutcomes",
  "ohno.asf.ab.local",
  "oskarpotocki.vanillafactionsexpanded.core",
  "owlchemist.cherrypicker",
  "redmattis.betterprerequisites",
  "smashphil.vehicleframework",
  "unlimitedhugs.hugslib",
  "vanillaexpanded.backgrounds"
]);
var CORE_CHAIN = [
  { packageId: "ludeon.rimworld", name: "RimWorld" },
  { packageId: "ludeon.rimworld.royalty", name: "RimWorld - Royalty" },
  { packageId: "ludeon.rimworld.ideology", name: "RimWorld - Ideology" },
  { packageId: "ludeon.rimworld.biotech", name: "RimWorld - Biotech" },
  { packageId: "ludeon.rimworld.anomaly", name: "RimWorld - Anomaly" },
  { packageId: "ludeon.rimworld.odyssey", name: "RimWorld - Odyssey" }
];
function stripComments2(xml) {
  return xml.replace(/<!--[\s\S]*?-->/g, "");
}
function liValues(inner) {
  if (!inner) return [];
  return Array.from(inner.matchAll(/<li>([\s\S]*?)<\/li>/gi)).map((match) => match[1].trim().toLowerCase()).filter(Boolean);
}
function versionedMatch(xml, tag, gameVersion) {
  const block = extractXmlTag(xml, `${tag}ByVersion`);
  if (!block) return null;
  const parts = gameVersion.split(".");
  if (parts.length < 2) return null;
  const wanted = [`v${parts[0]}.${parts[1]}`, `${parts[0]}.${parts[1]}`];
  const entries = block.matchAll(/<([A-Za-z0-9_.]+)>([\s\S]*?)<\/\1>/g);
  for (const entry of entries) {
    const key = entry[1].trim().toLowerCase();
    if (wanted.some((candidate) => key === candidate)) {
      return liValues(entry[2]);
    }
  }
  return null;
}
function loadRuleValues(xml, key, forceKey, options) {
  const version = options.gameVersion ?? "";
  let values = liValues(extractXmlTag(xml, key));
  if (options.preferVersioned !== false && version) {
    const versioned = versionedMatch(xml, key, version);
    if (versioned) values = versioned;
  }
  values = values.concat(liValues(extractXmlTag(xml, forceKey)));
  return Array.from(new Set(values));
}
function parseAboutOrderRules(xml, fallbackName, options = {}) {
  const cleaned = stripComments2(xml);
  const parsed = parseAboutXml(cleaned, fallbackName);
  const rootXml = withoutNestedMetaBlocks(cleaned);
  const packageId = parsed.packageId.trim().toLowerCase();
  return {
    packageId,
    name: parsed.name,
    loadAfter: loadRuleValues(cleaned, "loadAfter", "forceLoadAfter", options),
    loadBefore: loadRuleValues(
      cleaned,
      "loadBefore",
      "forceLoadBefore",
      options
    ),
    dependencies: parsed.dependencies.map(
      (dep) => dep.packageId.trim().toLowerCase()
    )
  };
}
function reverseRecursive(start, reverse, active) {
  const found = /* @__PURE__ */ new Set();
  const stack = [start];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const dependent of reverse.get(current) ?? []) {
      if (!active.has(dependent) || found.has(dependent)) continue;
      found.add(dependent);
      stack.push(dependent);
    }
  }
  return [...found];
}
function dependencyRecursive(start, deps, active) {
  const found = /* @__PURE__ */ new Set();
  const stack = [start];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const dependency of deps.get(current) ?? []) {
      if (!active.has(dependency) || found.has(dependency)) continue;
      found.add(dependency);
      stack.push(dependency);
    }
  }
  return [...found];
}
function topoLevels(ids, deps) {
  const remaining = /* @__PURE__ */ new Map();
  for (const id of ids) {
    remaining.set(
      id,
      new Set([...deps.get(id) ?? []].filter((dep) => ids.has(dep)))
    );
  }
  const levels = [];
  while (remaining.size > 0) {
    const level = [...remaining.entries()].filter(([, pending]) => pending.size === 0).map(([id]) => id);
    if (level.length === 0) {
      throw new Error(
        `Circular load-order rules between: ${[...remaining.keys()].join(", ")}`
      );
    }
    levels.push(level);
    for (const id of level) remaining.delete(id);
    for (const pending of remaining.values()) {
      for (const id of level) pending.delete(id);
    }
  }
  return levels;
}
function computeLoadOrder(activeIds, mods, options = {}) {
  const active = /* @__PURE__ */ new Set();
  for (const id of activeIds) {
    const normalized = id.trim().toLowerCase();
    if (normalized) active.add(normalized);
  }
  const local = /* @__PURE__ */ new Map();
  for (const mod of mods) {
    if (mod.packageId && active.has(mod.packageId)) {
      local.set(mod.packageId, mod);
    }
  }
  const names = /* @__PURE__ */ new Map();
  for (const mod of local.values()) names.set(mod.packageId, mod.name);
  const syntheticCore = /* @__PURE__ */ new Set();
  for (const core of CORE_CHAIN) {
    if (!active.has(core.packageId) || local.has(core.packageId)) continue;
    syntheticCore.add(core.packageId);
    names.set(core.packageId, core.name);
  }
  const externalRules = options.externalRules;
  const deps = /* @__PURE__ */ new Map();
  const reverse = /* @__PURE__ */ new Map();
  const addEdge = (dependent, dependency) => {
    if (dependent === dependency) return;
    if (!active.has(dependent) || !active.has(dependency)) return;
    const set = deps.get(dependent) ?? /* @__PURE__ */ new Set();
    set.add(dependency);
    deps.set(dependent, set);
    const rev = reverse.get(dependency) ?? /* @__PURE__ */ new Set();
    rev.add(dependent);
    reverse.set(dependency, rev);
  };
  for (const id of active) {
    const rules = local.get(id);
    const external = externalRules?.get(id);
    for (const dependency of rules?.loadAfter ?? []) addEdge(id, dependency);
    for (const dependency of external?.loadAfter ?? [])
      addEdge(id, dependency);
    for (const target of rules?.loadBefore ?? []) addEdge(target, id);
    for (const target of external?.loadBefore ?? []) addEdge(target, id);
    if (options.useModDependenciesAsLoadAfter && rules) {
      for (const dependency of rules.dependencies) addEdge(id, dependency);
    }
  }
  for (let index = 1; index < CORE_CHAIN.length; index += 1) {
    const current = CORE_CHAIN[index].packageId;
    const previous = CORE_CHAIN[index - 1].packageId;
    if (active.has(current) && active.has(previous)) {
      deps.set(current, /* @__PURE__ */ new Set([...deps.get(current) ?? [], previous]));
      const rev = reverse.get(previous) ?? /* @__PURE__ */ new Set();
      rev.add(current);
      reverse.set(previous, rev);
    }
  }
  const sortable = new Set(
    [...active].filter((id) => local.has(id) || syntheticCore.has(id))
  );
  const tierZero = /* @__PURE__ */ new Set();
  const tierOne = /* @__PURE__ */ new Set();
  const tierThree = /* @__PURE__ */ new Set();
  for (const id of sortable) {
    if (KNOWN_TIER_ZERO_MODS.has(id)) tierZero.add(id);
    if (KNOWN_TIER_ONE_MODS.has(id)) tierOne.add(id);
    const external = externalRules?.get(id);
    if (external?.loadFirst && !KNOWN_TIER_ZERO_MODS.has(id)) tierOne.add(id);
    if (external?.loadLast) tierThree.add(id);
  }
  for (const id of [...tierZero]) {
    for (const dependency of dependencyRecursive(id, deps, sortable)) {
      tierZero.add(dependency);
    }
  }
  for (const id of [...tierOne]) {
    for (const dependency of dependencyRecursive(id, deps, sortable)) {
      tierOne.add(dependency);
    }
  }
  for (const id of [...tierThree]) {
    for (const dependent of reverseRecursive(id, reverse, sortable)) {
      tierThree.add(dependent);
    }
  }
  const tiered = /* @__PURE__ */ new Set([...tierZero, ...tierOne, ...tierThree]);
  const tierTwo = new Set([...sortable].filter((id) => !tiered.has(id)));
  const warnings = [];
  const order = [];
  const seen = /* @__PURE__ */ new Set();
  const tiers = [tierZero, tierOne, tierTwo, tierThree];
  for (const tier of tiers) {
    const ids = new Set([...tier].filter((id) => sortable.has(id)));
    if (ids.size === 0) continue;
    for (const level of topoLevels(ids, deps)) {
      level.sort((a, b) => {
        const nameA = (names.get(a) ?? a).toLowerCase();
        const nameB = (names.get(b) ?? b).toLowerCase();
        if (nameA !== nameB) return nameA < nameB ? -1 : 1;
        return a < b ? -1 : a > b ? 1 : 0;
      });
      for (const id of level) {
        if (seen.has(id)) continue;
        seen.add(id);
        order.push(id);
      }
    }
  }
  const unplaced = [];
  for (const id of activeIds.map((value) => value.trim().toLowerCase())) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unplaced.push(id);
  }
  if (unplaced.length > 0) {
    warnings.push(
      `${unplaced.length} active mod(s) have no local About.xml and were kept at the end.`
    );
  }
  return { order: [...order, ...unplaced], unplaced, warnings };
}
function replaceActiveModsInXml(xml, orderedIds) {
  const blockMatch = xml.match(/<activeMods>([\s\S]*?)<\/activeMods>/i);
  if (!blockMatch) {
    throw new Error("ModsConfig.xml has no <activeMods> list.");
  }
  const block = blockMatch[1];
  const newline = block.includes("\r\n") ? "\r\n" : "\n";
  const indent = block.match(/\r?\n([ \t]+)<li>/)?.[1] ?? "    ";
  const closingIndent = block.match(/(\r?\n)([ \t]*)$/)?.[2] ?? "  ";
  const ids = Array.from(
    new Set(orderedIds.map((id) => id.trim().toLowerCase()).filter(Boolean))
  );
  const body = ids.map((id) => `${newline}${indent}<li>${id}</li>`).join("");
  const nextBlock = `${body}${newline}${closingIndent}`;
  return xml.replace(block, () => nextBlock);
}

// electron/mods.ts
function getDefaultRimWorldModsConfigPath() {
  const userProfile = process.env.USERPROFILE || import_node_os4.default.homedir();
  return import_node_path15.default.join(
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
      if (import_node_fs13.default.existsSync(trimmed) && import_node_fs13.default.statSync(trimmed).isFile()) {
        return trimmed;
      }
    } catch {
    }
  }
  return getDefaultRimWorldModsConfigPath();
}
async function readActiveModPackageIds(configuredPath) {
  const modsConfigPath = resolveModsConfigPath(configuredPath);
  if (!import_node_fs13.default.existsSync(modsConfigPath)) {
    return { found: false, path: modsConfigPath, activePackageIds: /* @__PURE__ */ new Set() };
  }
  try {
    const xml = await import_promises10.default.readFile(modsConfigPath, "utf-8");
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
async function setModActive(configuredPath, packageId, enabled) {
  return writeModActiveToModsConfig(
    resolveModsConfigPath(configuredPath),
    packageId,
    enabled
  );
}
async function sortModsLoadOrder(params) {
  const modsConfigPath = resolveModsConfigPath(params.configuredModsConfigPath);
  if (!import_node_fs13.default.existsSync(modsConfigPath)) {
    throw new Error(`ModsConfig.xml not found at ${modsConfigPath}.`);
  }
  const xml = await import_promises10.default.readFile(modsConfigPath, "utf-8");
  const active = await readActiveModPackageIds(modsConfigPath);
  const entries = await import_promises10.default.readdir(params.modsFolderPath, {
    withFileTypes: true
  });
  const mods = [];
  await Promise.all(
    entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).map(async (entry) => {
      const aboutPath = import_node_path15.default.join(
        params.modsFolderPath,
        entry.name,
        "About",
        "About.xml"
      );
      if (!import_node_fs13.default.existsSync(aboutPath)) return;
      try {
        const aboutXml = await import_promises10.default.readFile(aboutPath, "utf-8");
        mods.push(
          parseAboutOrderRules(aboutXml, entry.name, params.options)
        );
      } catch {
      }
    })
  );
  const result = computeLoadOrder(
    [...active.activePackageIds],
    mods,
    params.options
  );
  const nextXml = replaceActiveModsInXml(xml, result.order);
  if (nextXml !== xml) {
    const tempPath = `${modsConfigPath}.rimu-sort.tmp`;
    await import_promises10.default.writeFile(tempPath, nextXml, "utf-8");
    await import_promises10.default.rename(tempPath, modsConfigPath);
  }
  return { ...result, path: modsConfigPath };
}
async function readModAboutXml(modDir, fallbackName) {
  const aboutPath = import_node_path15.default.join(modDir, "About", "About.xml");
  if (!import_node_fs13.default.existsSync(aboutPath)) {
    return null;
  }
  const xml = await import_promises10.default.readFile(aboutPath, "utf-8");
  return parseAboutXml(xml, fallbackName);
}
async function scanModsFolder(modsFolderPath, configuredModsConfigPath, gameHints) {
  await ensureDir(modsFolderPath);
  const [{ activePackageIds }, entries] = await Promise.all([
    readActiveModPackageIds(configuredModsConfigPath),
    import_promises10.default.readdir(modsFolderPath, { withFileTypes: true })
  ]);
  const modEntries = entries.filter(
    (entry) => entry.isDirectory() && !entry.name.startsWith(".")
  );
  const scanned = await Promise.all(
    modEntries.map(async (entry) => {
      const modDir = import_node_path15.default.join(modsFolderPath, entry.name);
      let name = entry.name;
      let author = "Unknown Author";
      let packageId = `local.${entry.name.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
      let version = "1.0.0";
      let declaresPackageId = false;
      let supportedVersions = [];
      let description = `Local mod folder inside ${modsFolderPath}`;
      let dependencies = [];
      const [parsed, st, workshopId, aboutStat] = await Promise.all([
        readModAboutXml(modDir, entry.name),
        import_promises10.default.stat(modDir),
        readPublishedFileId(modDir),
        import_promises10.default.stat(import_node_path15.default.join(modDir, "About", "About.xml")).catch(() => null)
      ]);
      if (parsed) {
        name = parsed.name;
        author = parsed.author;
        packageId = parsed.packageId;
        declaresPackageId = parsed.declaresPackageId;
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
        workshopId,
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
        hasGit: import_node_fs13.default.existsSync(import_node_path15.default.join(modDir, ".git")),
        enabled,
        dependencies,
        aboutUpdatedMs: aboutStat?.mtimeMs,
        brokenReason: brokenModReason({
          hasAboutXml: parsed !== null,
          declaresPackageId
        })
      };
    })
  );
  const knownPackageIds = new Set(
    scanned.map((mod) => mod.packageId.trim().toLowerCase())
  );
  const gamePackages = await detectGamePackages(
    findRimWorldGameFolder(
      gameHints?.exePath,
      gameHints?.fallbackModsFolderPath ?? modsFolderPath
    )
  );
  for (const pkg of gamePackages) {
    if (knownPackageIds.has(pkg.packageId)) continue;
    scanned.push({
      folder: pkg.folder,
      name: pkg.name,
      author: pkg.author,
      packageId: pkg.packageId,
      version: pkg.version,
      supportedVersions: pkg.supportedVersions,
      description: "Bundled with RimWorld (game Data folder).",
      sizeLabel: "\u2014",
      sizeMb: 0,
      updated: "",
      isFcp: false,
      hasGit: false,
      enabled: activePackageIds.has(pkg.packageId),
      dependencies: [],
      isDlc: !pkg.isCore,
      isCore: pkg.isCore
    });
  }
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
  await import_promises10.default.rm(target, { recursive: true, force: true });
  return trimmed;
}
async function browseDirectory(modsFolderPath, requestedDir) {
  const requested = requestedDir && requestedDir.trim() ? import_node_path15.default.resolve(requestedDir) : modsFolderPath;
  const entries = await import_promises10.default.readdir(requested, { withFileTypes: true });
  const directories = entries.filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => ({
    name: e.name,
    path: import_node_path15.default.join(requested, e.name)
  })).sort((a, b) => a.name.localeCompare(b.name));
  const hasRimWorldExe = entries.some(
    (e) => e.isFile() && isRimWorldExeName(e.name)
  );
  const parent = import_node_path15.default.dirname(requested);
  return {
    currentDir: requested,
    parentDir: parent !== requested ? parent : null,
    hasRimWorldExe,
    directories,
    quickPaths: [
      { label: "Detected RimWorld Mods", path: detectDefaultModsFolder() },
      { label: "Active Mods Folder", path: modsFolderPath },
      { label: "Home Directory", path: import_node_os4.default.homedir() }
    ]
  };
}
async function findModFolderByPackageId(modsFolderPath, packageId) {
  const wanted = packageId.trim().toLowerCase();
  if (!wanted) return null;
  let entries;
  try {
    entries = await import_promises10.default.readdir(modsFolderPath, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    try {
      const xml = await import_promises10.default.readFile(
        import_node_path15.default.join(modsFolderPath, entry.name, "About", "About.xml"),
        "utf-8"
      );
      const parsed = parseAboutXml(xml, entry.name);
      if ((parsed.packageId ?? "").trim().toLowerCase() === wanted) {
        return entry.name;
      }
    } catch {
    }
  }
  return null;
}
async function installStagingModToModsFolder(params) {
  return installModFolder({
    stagingModDir: params.stagingModDir,
    modsFolderPath: params.modsFolderPath,
    modId: params.modId,
    backupRoot: params.backupUpdatedMods ? import_node_path15.default.join(getUserDataDir(), "backups") : ""
  });
}

// electron/collabProject.ts
var execFileAsync3 = (0, import_node_util3.promisify)(import_node_child_process4.execFile);
var FCP_PROJECT_SPEC = {
  id: "fcp",
  githubOrg: "FalloutCollaborationProject",
  repoPrefix: "FCP-",
  displayName: "FCP",
  defaultDescription: "Fallout Collaboration Project module.",
  localDescription: "Local Fallout Collaboration Project folder detected on disk.",
  backupDirName: ".fcp-non-git-backups",
  // FCP-UnityAssets is not offered by the Collaboration Project app, so RIMU
  // should not list it either.
  excludedRepos: /* @__PURE__ */ new Set([
    "FCP-Mod-Updater",
    "Collaboration-Project-Updater",
    "FCP-UnityAssets"
  ])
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
  const programFiles = process.env.ProgramFiles;
  const programFilesX86 = process.env["ProgramFiles(x86)"];
  const winCandidates = [
    programFiles && import_node_path16.default.join(programFiles, "Git", "cmd", "git.exe"),
    programFiles && import_node_path16.default.join(programFiles, "Git", "bin", "git.exe"),
    programFilesX86 && import_node_path16.default.join(programFilesX86, "Git", "cmd", "git.exe")
  ].filter((candidate) => Boolean(candidate));
  for (const candidate of winCandidates) {
    if (import_node_fs14.default.existsSync(candidate)) {
      return candidate;
    }
  }
  return "git";
}
function isValidCollabRepoName(spec, repo) {
  return repo.startsWith(spec.repoPrefix) && /^[A-Za-z0-9._-]+$/.test(repo) && !spec.excludedRepos.has(repo) && !repo.includes("..");
}
async function runGit(cwd, args) {
  return execFileAsync3(resolveGitExecutable(), args, {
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
  const gitDir = import_node_path16.default.join(repoDir, ".git");
  if (!import_node_fs14.default.existsSync(gitDir)) {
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
        (r) => r.name.startsWith(spec.repoPrefix) && !spec.excludedRepos.has(r.name)
      ).sort((a, b) => a.name.localeCompare(b.name));
    }
  } catch (err) {
    githubError = err.message;
  }
  const diskEntries = await import_promises11.default.readdir(modsFolderPath, {
    withFileTypes: true
  });
  const localDirs = diskEntries.filter(
    (e) => e.isDirectory() && e.name.startsWith(spec.repoPrefix) && !spec.excludedRepos.has(e.name)
  ).map((e) => e.name);
  const localDetailsMap = /* @__PURE__ */ new Map();
  for (const dirName of localDirs) {
    const fullDir = import_node_path16.default.join(modsFolderPath, dirName);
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
    const notRecommended = isRepoNotRecommended(repo);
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
  const entries = await import_promises11.default.readdir(modsFolderPath, {
    withFileTypes: true
  });
  const targetNames = Array.isArray(repos) && repos.length > 0 ? repos.filter((r) => isValidCollabRepoName(spec, r)) : entries.filter(
    (e) => e.isDirectory() && isValidCollabRepoName(spec, e.name)
  ).map((e) => e.name);
  const results = {};
  for (const repoName of targetNames) {
    const repoDir = isConfinedChild(modsFolderPath, repoName);
    if (!repoDir || !import_node_fs14.default.existsSync(repoDir)) continue;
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
      const child = (0, import_node_child_process4.spawn)(gitBin, commandArgs, {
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
      if (import_node_fs14.default.existsSync(target)) {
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
      if (import_node_fs14.default.existsSync(target)) {
        const backupRoot = import_node_path16.default.join(modsFolderPath, spec.backupDirName);
        await ensureDir(backupRoot);
        const backupDest = import_node_path16.default.join(backupRoot, `${repoName}-${Date.now()}`);
        sendLog(`Backing up existing Non-Git folder to ${backupDest}...`);
        await import_promises11.default.rename(target, backupDest);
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
      if (!target || !import_node_fs14.default.existsSync(import_node_path16.default.join(target, ".git"))) {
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
      const entries = await import_promises11.default.readdir(modsFolderPath, {
        withFileTypes: true
      });
      const gitRepos = entries.filter(
        (e) => e.isDirectory() && isValidCollabRepoName(spec, e.name) && import_node_fs14.default.existsSync(import_node_path16.default.join(modsFolderPath, e.name, ".git"))
      ).map((e) => e.name);
      if (gitRepos.length === 0) {
        sendLog(`No Git-backed ${spec.repoPrefix}* repositories found to update.`);
        sendDone(true, "Nothing to update");
        return;
      }
      let failures = 0;
      for (const name of gitRepos) {
        sendLog(`--- Updating ${name} ---`);
        const target = import_node_path16.default.join(modsFolderPath, name);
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
var import_node_fs18 = __toESM(require("node:fs"), 1);

// electron/instanceBackend.ts
function resolveInstanceBackend(requested, rimSortPresent) {
  if (requested === "rimsort") return rimSortPresent ? "rimsort" : "standalone";
  if (requested === "rimpy") return "rimpy";
  return "standalone";
}

// electron/instanceProvisioner.ts
var import_promises14 = __toESM(require("node:fs/promises"), 1);
var import_node_os6 = __toESM(require("node:os"), 1);
var import_node_path20 = __toESM(require("node:path"), 1);

// electron/dirCopy.ts
var import_node_fs15 = __toESM(require("node:fs"), 1);
var import_promises12 = __toESM(require("node:fs/promises"), 1);
var import_node_path17 = __toESM(require("node:path"), 1);
async function ensureDir2(dir) {
  await import_promises12.default.mkdir(dir, { recursive: true });
}
async function copyDirectoryContents(srcDir, destDir) {
  if (!import_node_fs15.default.existsSync(srcDir)) return 0;
  const resolvedSrc = import_node_path17.default.resolve(srcDir);
  const resolvedDest = import_node_path17.default.resolve(destDir);
  if (resolvedSrc.toLowerCase() === resolvedDest.toLowerCase()) return 0;
  await ensureDir2(resolvedDest);
  const entries = await import_promises12.default.readdir(resolvedSrc, { withFileTypes: true });
  let count = 0;
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const srcPath = import_node_path17.default.join(resolvedSrc, entry.name);
    const destPath = import_node_path17.default.join(resolvedDest, entry.name);
    await import_promises12.default.cp(srcPath, destPath, { recursive: true, force: true });
    count += 1;
  }
  return count;
}
async function copyMissingDirectoryContents(srcDir, destDir) {
  if (!import_node_fs15.default.existsSync(srcDir)) return 0;
  await ensureDir2(destDir);
  const entries = await import_promises12.default.readdir(srcDir, { withFileTypes: true });
  let count = 0;
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const destPath = import_node_path17.default.join(destDir, entry.name);
    if (import_node_fs15.default.existsSync(destPath)) continue;
    await import_promises12.default.cp(import_node_path17.default.join(srcDir, entry.name), destPath, {
      recursive: true,
      force: false,
      errorOnExist: false
    });
    count += 1;
  }
  return count;
}
async function directoryHasContent(dir) {
  try {
    const entries = await import_promises12.default.readdir(dir);
    return entries.length > 0;
  } catch {
    return false;
  }
}

// electron/pathRepair.ts
var import_node_fs16 = __toESM(require("node:fs"), 1);
var import_node_path18 = __toESM(require("node:path"), 1);
function isMigratedInstanceDescription(description) {
  return (description ?? "").trim().toLowerCase().startsWith("migrated from single-install");
}
function resolveInstanceSaveDataDir(instance) {
  const configPath = instance.modsConfigPath?.trim();
  if (configPath) {
    return import_node_path18.default.dirname(import_node_path18.default.dirname(import_node_path18.default.resolve(configPath)));
  }
  const modsDir = import_node_path18.default.resolve(instance.modsFolderPath);
  return import_node_path18.default.basename(modsDir).toLowerCase() === "mods" ? import_node_path18.default.join(import_node_path18.default.dirname(modsDir), "SaveData") : import_node_path18.default.join(modsDir, "SaveData");
}
function resolveScenariosSourceDir(primarySaveDataDir, fallbackSaveDataDir) {
  for (const dir of [primarySaveDataDir, fallbackSaveDataDir]) {
    if (!dir) continue;
    const candidate = import_node_path18.default.join(dir, "Scenarios");
    if (import_node_fs16.default.existsSync(candidate)) return candidate;
  }
  return import_node_path18.default.join(primarySaveDataDir || fallbackSaveDataDir, "Scenarios");
}

// electron/rimpy.ts
var import_node_child_process5 = require("node:child_process");
var import_node_fs17 = __toESM(require("node:fs"), 1);
var import_promises13 = __toESM(require("node:fs/promises"), 1);
var import_node_os5 = __toESM(require("node:os"), 1);
var import_node_path19 = __toESM(require("node:path"), 1);
var import_node_util4 = require("node:util");
var execFileAsync4 = (0, import_node_util4.promisify)(import_node_child_process5.execFile);
function getRimPyDataDir(platform = process.platform) {
  if (platform === "win32") {
    const userProfile = process.env.USERPROFILE || import_node_os5.default.homedir();
    return import_node_path19.default.join(userProfile, "AppData", "LocalLow", "RimPy Mod Manager");
  }
  if (platform === "darwin") {
    return import_node_path19.default.join(
      import_node_os5.default.homedir(),
      "Library",
      "Application Support",
      "RimPy Mod Manager"
    );
  }
  return import_node_path19.default.join(import_node_os5.default.homedir(), ".config", "RimPy Mod Manager");
}
function getStandardRimPyExecutableCandidates(platform = process.platform) {
  const candidates = [];
  const exeNames = platform === "win32" ? ["RimPy.exe"] : ["RimPy", "rimpy"];
  const pathEnv = process.env.PATH || "";
  if (pathEnv) {
    for (const dir of pathEnv.split(import_node_path19.default.delimiter)) {
      const trimmed = dir.trim();
      if (!trimmed) continue;
      for (const exeName of exeNames) {
        candidates.push(import_node_path19.default.join(trimmed, exeName));
      }
    }
  }
  if (platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || import_node_path19.default.join(import_node_os5.default.homedir(), "AppData", "Local");
    const programFiles = process.env.ProgramFiles || "C:\\Program Files";
    const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    candidates.push(
      import_node_path19.default.join(localAppData, "RimPy", "RimPy.exe"),
      import_node_path19.default.join(localAppData, "Programs", "RimPy", "RimPy.exe"),
      import_node_path19.default.join(programFiles, "RimPy", "RimPy.exe"),
      import_node_path19.default.join(programFilesX86, "RimPy", "RimPy.exe"),
      import_node_path19.default.join(
        `${process.env.SystemDrive || "C:"}${import_node_path19.default.sep}`,
        "RimPy",
        "RimPy.exe"
      )
    );
  } else if (platform === "darwin") {
    candidates.push(
      "/Applications/RimPy.app/Contents/MacOS/RimPy",
      "/Applications/RimPy.app",
      import_node_path19.default.join(import_node_os5.default.homedir(), "Applications", "RimPy.app")
    );
  } else {
    candidates.push(
      "/usr/bin/rimpy",
      "/usr/local/bin/rimpy",
      import_node_path19.default.join(import_node_os5.default.homedir(), ".local", "bin", "rimpy"),
      "/opt/RimPy/RimPy"
    );
  }
  return Array.from(new Set(candidates));
}
function findRimPyExecutable(platform = process.platform) {
  for (const candidate of getStandardRimPyExecutableCandidates(platform)) {
    try {
      if (import_node_fs17.default.existsSync(candidate)) {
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
      const { stdout: stdout2 } = await execFileAsync4(
        "tasklist",
        ["/FI", "IMAGENAME eq RimPy.exe", "/FO", "CSV", "/NH"],
        { windowsHide: true, timeout: 4e3 }
      );
      return stdout2.toLowerCase().includes("rimpy.exe");
    }
    const { stdout } = await execFileAsync4("pgrep", ["-i", "-x", "rimpy"], {
      timeout: 4e3
    });
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}
async function readRimPyFolders(dataDirOverride) {
  const configIniPath = import_node_path19.default.join(
    dataDirOverride || getRimPyDataDir(),
    "config.ini"
  );
  const folders = { local: "", config: "", game: "" };
  let raw = "";
  try {
    raw = await import_promises13.default.readFile(configIniPath, "utf-8");
  } catch {
    return folders;
  }
  let inFolders = false;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith("[")) {
      inFolders = trimmed.toLowerCase() === "[folders]";
      continue;
    }
    if (!inFolders) continue;
    const match = /^(local|config|game)\s*=\s*(.+)$/i.exec(trimmed);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const value = match[2].trim().replace(/^"|"$/g, "");
    if (value && !folders[key]) folders[key] = value;
  }
  return folders;
}
async function detectRimPy() {
  const dataDir = getRimPyDataDir();
  const configIniPath = import_node_path19.default.join(dataDir, "config.ini");
  let initialized = false;
  try {
    initialized = import_node_fs17.default.existsSync(configIniPath) && import_node_fs17.default.statSync(configIniPath).isFile();
  } catch {
    initialized = false;
  }
  const executablePath = findRimPyExecutable();
  const present = initialized || Boolean(executablePath);
  const isRunning = present ? await isRimPyRunning() : false;
  return {
    present,
    // Installed means the program itself is there. A machine that uninstalled
    // RimPy keeps its `config.ini` in AppData, which must not read as "RimPy is
    // here" — it only means there are leftover settings.
    installed: Boolean(executablePath),
    initialized,
    dataDir,
    configIniPath,
    executablePath,
    isRunning
  };
}
async function updateRimPyConfigIni(params) {
  const dataDir = params.dataDir || getRimPyDataDir();
  const configIniPath = import_node_path19.default.join(dataDir, "config.ini");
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
  if (import_node_fs17.default.existsSync(configIniPath)) {
    const raw = await import_promises13.default.readFile(configIniPath, "utf-8");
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
    await import_promises13.default.mkdir(dataDir, { recursive: true });
    await import_promises13.default.writeFile(configIniPath, outLines.join("\n"), "utf-8");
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
  return getRimWorldGameCandidates(process.platform, process.env, import_node_os6.default.homedir());
}
function readRimSortTemplatePaths(settingsJsonPath) {
  try {
    if (!import_node_fs18.default.existsSync(settingsJsonPath)) {
      return { gameFolder: "", workshopFolder: "" };
    }
    const raw = import_node_fs18.default.readFileSync(settingsJsonPath, "utf-8");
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
    const parent = import_node_path20.default.dirname(import_node_path20.default.resolve(hints.modsFolderPath));
    gameCandidates.push(parent);
  }
  gameCandidates.push(...getStandardRimWorldGameCandidates());
  let gameFolder = "";
  let version = DEFAULT_RIMWORLD_VERSION;
  for (const candidate of gameCandidates) {
    if (!candidate) continue;
    try {
      const versionFile = import_node_path20.default.join(candidate, "Version.txt");
      if (import_node_fs18.default.existsSync(versionFile) && import_node_fs18.default.statSync(versionFile).isFile()) {
        gameFolder = candidate;
        const rawVer = (await import_promises14.default.readFile(versionFile, "utf-8")).trim();
        if (rawVer) {
          version = rawVer.split(/\r?\n/)[0].trim() || DEFAULT_RIMWORLD_VERSION;
        }
        break;
      }
      if (findRimWorldExe(candidate)) {
        gameFolder = candidate;
        break;
      }
    } catch {
    }
  }
  let workshopFolder = rimSortPaths.workshopFolder;
  if (!workshopFolder && gameFolder) {
    const steamappsDir = import_node_path20.default.resolve(gameFolder, "..", "..");
    const candidateWorkshop = import_node_path20.default.join(steamappsDir, "workshop", "content", "294100");
    if (import_node_fs18.default.existsSync(candidateWorkshop)) {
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
  if (!import_node_fs18.default.existsSync(modsDir)) return [];
  const entries = await import_promises14.default.readdir(modsDir, { withFileTypes: true });
  const packageIds = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith(".")) continue;
    const modDir = import_node_path20.default.join(modsDir, entry.name);
    const about = await readModAboutXml(modDir, entry.name);
    if (about?.packageId) {
      packageIds.push(about.packageId.trim().toLowerCase());
    }
  }
  return packageIds;
}
async function copyModsBetweenFolders(sourceDir, targetModsDir, onProgress) {
  if (!import_node_fs18.default.existsSync(sourceDir)) return { copied: 0, skipped: 0 };
  const resolvedSrc = import_node_path20.default.resolve(sourceDir);
  const resolvedDest = import_node_path20.default.resolve(targetModsDir);
  if (resolvedSrc.toLowerCase() === resolvedDest.toLowerCase()) {
    return { copied: 0, skipped: 0 };
  }
  const entries = (await import_promises14.default.readdir(resolvedSrc, { withFileTypes: true })).filter(
    (entry) => entry.isDirectory() && !entry.name.startsWith(".") && import_node_fs18.default.existsSync(import_node_path20.default.join(resolvedSrc, entry.name, "About", "About.xml"))
  );
  const existing = new Set(await collectPackageIdsFromModsFolder(resolvedDest));
  let copied = 0;
  let skipped = 0;
  for (const entry of entries) {
    const srcMod = import_node_path20.default.join(resolvedSrc, entry.name);
    const destMod = import_node_path20.default.join(resolvedDest, entry.name);
    const about = await readModAboutXml(srcMod, entry.name);
    const packageId = about?.packageId?.trim().toLowerCase() ?? "";
    if (packageId && existing.has(packageId) || !packageId && import_node_fs18.default.existsSync(destMod)) {
      skipped += 1;
      onProgress?.(copied + skipped, entries.length, entry.name);
      continue;
    }
    await import_promises14.default.cp(srcMod, destMod, {
      recursive: true,
      force: true,
      dereference: true
    });
    if (packageId) existing.add(packageId);
    copied += 1;
    onProgress?.(copied + skipped, entries.length, entry.name);
  }
  return { copied, skipped };
}
async function provisionInstance(input, options) {
  const name = input.name.trim();
  if (!name) {
    throw new Error("Instance name cannot be empty.");
  }
  const cfg = await readConfig();
  const rimsortDetection = await detectRimSort();
  const requestedBackend = input.backend ?? cfg.instanceBackend ?? "auto";
  const backend = resolveInstanceBackend(
    requestedBackend,
    rimsortDetection.present
  );
  const standaloneRoot = cfg.instancesFolder?.trim() || import_node_path20.default.join(getUserDataDir(), "instances");
  const instancesBaseDir = backend === "rimsort" ? rimsortDetection.instancesDir : standaloneRoot;
  const safeFolder = sanitizeFolderSegment(name);
  const instanceRoot = import_node_path20.default.join(instancesBaseDir, safeFolder);
  const modsDir = import_node_path20.default.join(instanceRoot, "Mods");
  const saveDataDir = import_node_path20.default.join(instanceRoot, "SaveData");
  const configDir = import_node_path20.default.join(saveDataDir, "Config");
  const savesDir = import_node_path20.default.join(saveDataDir, "Saves");
  const modsConfigPath = import_node_path20.default.join(configDir, "ModsConfig.xml");
  await ensureDir(modsDir);
  await ensureDir(configDir);
  await ensureDir(savesDir);
  if (input.copySourceMods && input.sourceModsFolder) {
    await copyModsBetweenFolders(
      input.sourceModsFolder,
      modsDir,
      options?.onCopyProgress
    );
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
  await import_promises14.default.writeFile(modsConfigPath, modsConfigXml, "utf-8");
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
  }
  if (backend === "rimpy" || cfg.syncRimPyConfig) {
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
    (inst) => inst.name.toLowerCase() === name.toLowerCase() || import_node_path20.default.resolve(inst.modsFolderPath).toLowerCase() === import_node_path20.default.resolve(modsDir).toLowerCase()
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
  const instances = (await loadBackendInstances(cfg)).instances;
  const inst = instances.find((i) => i.id === instanceId);
  if (!inst) {
    throw new Error("Instance not found.");
  }
  const rimsortDetection = await detectRimSort();
  const modsDir = import_node_path20.default.resolve(inst.modsFolderPath);
  const instanceRoot = import_node_path20.default.dirname(modsDir);
  const saveDataDir = import_node_path20.default.join(instanceRoot, "SaveData");
  const configDir = inst.modsConfigPath ? import_node_path20.default.dirname(import_node_path20.default.resolve(inst.modsConfigPath)) : import_node_path20.default.join(saveDataDir, "Config");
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
  const instances = (await loadBackendInstances(cfg)).instances;
  const inst = instances.find((i) => i.id === instanceId);
  if (!inst) {
    throw new Error("Instance not found.");
  }
  const modsDir = import_node_path20.default.resolve(inst.modsFolderPath);
  const instanceRoot = import_node_path20.default.dirname(modsDir);
  const configDir = inst.modsConfigPath ? import_node_path20.default.dirname(import_node_path20.default.resolve(inst.modsConfigPath)) : import_node_path20.default.join(instanceRoot, "SaveData", "Config");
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
    const userProfile = process.env.USERPROFILE || import_node_os6.default.homedir();
    return import_node_path20.default.join(
      userProfile,
      "AppData",
      "LocalLow",
      "Ludeon Studios",
      "RimWorld by Ludeon Studios"
    );
  }
  if (platform === "darwin") {
    return import_node_path20.default.join(import_node_os6.default.homedir(), "Library", "Application Support", "RimWorld");
  }
  return import_node_path20.default.join(
    import_node_os6.default.homedir(),
    ".config",
    "unity3d",
    "Ludeon Studios",
    "RimWorld by Ludeon Studios"
  );
}
var MIGRATED_INSTANCE_DESCRIPTION = "Migrated from single-install RimWorld setup";
var SCENARIO_BACKFILL_MARKER = ".scenarios-backfilled-v2";
async function backfillMigratedInstanceScenarios() {
  const markerPath = import_node_path20.default.join(getUserDataDir(), SCENARIO_BACKFILL_MARKER);
  if (import_node_fs18.default.existsSync(markerPath)) {
    return { instances: 0, files: 0 };
  }
  const cfg = await readConfig();
  const configuredConfigDir = cfg.modsConfigPath?.trim() ? import_node_path20.default.dirname(import_node_path20.default.resolve(cfg.modsConfigPath)) : "";
  const sourceDir = resolveScenariosSourceDir(
    configuredConfigDir || getDefaultRimWorldSaveDataDir(),
    getDefaultRimWorldSaveDataDir()
  );
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  let instanceCount = 0;
  let fileCount = 0;
  if (!import_node_fs18.default.existsSync(sourceDir)) {
    return { instances: 0, files: 0 };
  }
  if (await directoryHasContent(sourceDir)) {
    for (const instance of instances) {
      if (!isMigratedInstanceDescription(instance.description)) continue;
      const targetDir = import_node_path20.default.join(
        resolveInstanceSaveDataDir(instance),
        "Scenarios"
      );
      const copied = await copyMissingDirectoryContents(sourceDir, targetDir);
      if (copied > 0) {
        instanceCount += 1;
        fileCount += copied;
      }
    }
  }
  try {
    await ensureDir(import_node_path20.default.dirname(markerPath));
    await import_promises14.default.writeFile(markerPath, (/* @__PURE__ */ new Date()).toISOString(), "utf-8");
  } catch {
  }
  return { instances: instanceCount, files: fileCount };
}
async function migrateSingleInstallToInstance(input = {}, onProgress) {
  const cfg = await readConfig();
  const instanceName = input.name?.trim() || "Migrated RimWorld";
  const defaultSaveDataDir = getDefaultRimWorldSaveDataDir();
  const sourceConfigDir = cfg.modsConfigPath ? import_node_path20.default.dirname(import_node_path20.default.resolve(cfg.modsConfigPath)) : import_node_path20.default.join(defaultSaveDataDir, "Config");
  const sourceSaveDataDir = import_node_path20.default.dirname(sourceConfigDir);
  const sourceSavesDir = import_node_path20.default.join(sourceSaveDataDir, "Saves");
  onProgress?.({ percent: 15, label: `Preparing instance "${instanceName}"...` });
  const provisioned = await provisionInstance({
    name: instanceName,
    description: MIGRATED_INSTANCE_DESCRIPTION,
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
  onProgress?.({ percent: 90, label: "Copying custom scenarios..." });
  const migratedScenariosCount = await copyDirectoryContents(
    resolveScenariosSourceDir(sourceSaveDataDir, defaultSaveDataDir),
    import_node_path20.default.join(import_node_path20.default.dirname(provisioned.configDir), "Scenarios")
  );
  onProgress?.({ percent: 95, label: "Finalizing ModsConfig.xml..." });
  if (!import_node_fs18.default.existsSync(provisioned.modsConfigPath)) {
    const packageIds = await collectPackageIdsFromModsFolder(provisioned.modsDir);
    const xml = buildModsConfigXml({
      version: provisioned.rimWorldVersion,
      packageIds
    });
    await import_promises14.default.writeFile(provisioned.modsConfigPath, xml, "utf-8");
  }
  onProgress?.({ percent: 100, label: "Migration complete!" });
  return {
    ...provisioned,
    migratedModsCount,
    migratedConfigCount,
    migratedSavesCount,
    migratedScenariosCount
  };
}
async function importAndSyncFromRimSort() {
  const cfg = await readConfig();
  if (cfg.instanceBackend !== "rimsort") {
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
    const localFolder = remapLegacyPathIfUsable(rsInst.localFolder) ?? rsInst.localFolder;
    const configFolder = rsInst.configFolder ? remapLegacyPathIfUsable(rsInst.configFolder) ?? rsInst.configFolder : "";
    const modsFolderPath = import_node_path20.default.resolve(localFolder);
    const modsConfigPath = configFolder ? import_node_path20.default.join(import_node_path20.default.resolve(configFolder), "ModsConfig.xml") : "";
    const matchIdx = nextInstances.findIndex(
      (i) => i.name.toLowerCase() === rsInst.name.toLowerCase() || import_node_path20.default.resolve(i.modsFolderPath).toLowerCase() === modsFolderPath.toLowerCase()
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

// electron/steamStatus.ts
var PROBE_URL = "https://steamcommunity.com/app/294100/workshop/";
var DEFAULT_TIMEOUT_MS = 8e3;
var PROBE_HEADERS = {
  accept: "text/html,application/xhtml+xml",
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 RIMU"
};
function classifySteamResponse(status) {
  const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
  if (status >= 200 && status < 400) {
    return {
      level: "ok",
      httpStatus: status,
      checkedAt,
      message: "Steam Workshop is responding normally.",
      detail: `HTTP ${status}`
    };
  }
  if (status === 429) {
    return {
      level: "issues",
      httpStatus: status,
      checkedAt,
      message: "Steam is rate limiting this PC.",
      detail: "Steam asked RIMU to slow down (HTTP 429). New tabs now load a few at a time; wait a minute before opening more."
    };
  }
  if (status === 403) {
    return {
      level: "issues",
      httpStatus: status,
      checkedAt,
      message: "Steam is refusing some requests right now.",
      detail: "Steam answered HTTP 403. Workshop pages may still open in the browser tab; SteamCMD downloads are unaffected."
    };
  }
  if (status >= 500) {
    return {
      level: "down",
      httpStatus: status,
      checkedAt,
      message: "Steam Workshop is having server problems.",
      detail: `Steam answered HTTP ${status}. This is on Steam's side; SteamCMD downloads may still work.`
    };
  }
  return {
    level: "issues",
    httpStatus: status,
    checkedAt,
    message: "Steam Workshop returned an unexpected response.",
    detail: `HTTP ${status}`
  };
}
async function checkSteamStatus(options = {}) {
  const { fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(PROBE_URL, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: PROBE_HEADERS
    });
    void response.body?.cancel().catch(() => {
    });
    return classifySteamResponse(response.status);
  } catch (err) {
    const error = err;
    const timedOut = error.name === "AbortError";
    return {
      level: "down",
      httpStatus: null,
      checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
      message: "Steam Workshop cannot be reached from this PC.",
      detail: timedOut ? `No answer from Steam within ${Math.round(timeoutMs / 1e3)}s. Check your connection or Steam's status page.` : error.message || "The request failed. Check your connection or Steam\u2019s status page."
    };
  } finally {
    clearTimeout(timer);
  }
}

// electron/instanceBackup.ts
var import_node_child_process7 = require("node:child_process");
var import_node_fs20 = __toESM(require("node:fs"), 1);
var import_promises16 = __toESM(require("node:fs/promises"), 1);
var import_node_os7 = __toESM(require("node:os"), 1);
var import_node_path23 = __toESM(require("node:path"), 1);

// electron/fsProgress.ts
var import_promises15 = __toESM(require("node:fs/promises"), 1);
var import_node_path21 = __toESM(require("node:path"), 1);
async function measurePaths(targets) {
  let entries = 0;
  let bytes = 0;
  for (const target of targets) {
    try {
      const stat = await import_promises15.default.stat(target);
      entries += 1;
      if (stat.isFile()) {
        bytes += stat.size;
        continue;
      }
      const children = (await import_promises15.default.readdir(target, { withFileTypes: true })).map(
        (entry) => import_node_path21.default.join(target, entry.name)
      );
      const nested = await measurePaths(children);
      entries += nested.entries;
      bytes += nested.bytes;
    } catch {
    }
  }
  return { entries, bytes };
}
async function copyTreeWithProgress(source, destination, onBytesCopied) {
  const stat = await import_promises15.default.lstat(source);
  if (!stat.isDirectory()) {
    await import_promises15.default.copyFile(source, destination);
    if (stat.size > 0) onBytesCopied(stat.size);
    return;
  }
  await import_promises15.default.mkdir(destination, { recursive: true });
  for (const name of await import_promises15.default.readdir(source)) {
    await copyTreeWithProgress(
      import_node_path21.default.join(source, name),
      import_node_path21.default.join(destination, name),
      onBytesCopied
    );
  }
}
function formatMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// electron/backupNames.ts
function parseBackupFileName(fileName) {
  const base = fileName.replace(/\.zip$/i, "");
  const namePart = base.replace(
    /-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}.*$/,
    ""
  );
  const rest = base.slice(namePart.length);
  const match = /^-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})(?:-(.+))?$/.exec(rest);
  const stamp = match?.[1] ?? "";
  let instanceId = match?.[2] ?? "";
  if (/^backup$/i.test(instanceId)) instanceId = "";
  return {
    name: namePart.replace(/-/g, " ").trim() || "Restored instance",
    createdAt: stamp ? `${stamp.replace(/T(\d{2})-(\d{2})-(\d{2})$/, "T$1:$2:$3")}Z` : "",
    instanceId
  };
}
function backupNameSlug(fileName) {
  return fileName.replace(/\.zip$/i, "").replace(/-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}.*$/, "").toLowerCase();
}

// electron/zipSafety.ts
var import_node_child_process6 = require("node:child_process");
var import_node_fs19 = __toESM(require("node:fs"), 1);
var import_node_path22 = __toESM(require("node:path"), 1);
var import_node_util5 = require("node:util");
var execFileAsync5 = (0, import_node_util5.promisify)(import_node_child_process6.execFile);
function isUnsafeArchiveEntry(entry) {
  const raw = entry.trim();
  if (!raw) return false;
  const normalized = raw.replace(/\\/g, "/");
  if (normalized.startsWith("/")) return true;
  if (/^[a-zA-Z]:\//.test(normalized) || normalized.startsWith("//")) {
    return true;
  }
  return normalized.split("/").some((segment) => segment === "..");
}
function firstUnsafeArchiveEntry(entries) {
  for (const entry of entries) {
    if (isUnsafeArchiveEntry(entry)) return entry;
  }
  return null;
}
function resolveTar() {
  if (process.platform !== "win32") return "tar";
  const systemRoot = process.env.SystemRoot || "C:\\Windows";
  const bundled = import_node_path22.default.join(systemRoot, "System32", "tar.exe");
  return import_node_fs19.default.existsSync(bundled) ? bundled : "tar.exe";
}
async function listArchiveEntries(archivePath) {
  const dir = import_node_path22.default.dirname(archivePath);
  const name = import_node_path22.default.basename(archivePath);
  try {
    const { stdout } = await execFileAsync5(
      resolveTar(),
      ["-tf", name],
      { cwd: dir, windowsHide: true, maxBuffer: 32 * 1024 * 1024 }
    );
    const entries = stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (entries.length > 0) return entries;
  } catch {
  }
  try {
    const script = "Add-Type -AssemblyName System.IO.Compression.FileSystem; $zip = [System.IO.Compression.ZipFile]::OpenRead($env:RIMU_ZIP); try { $zip.Entries | ForEach-Object { $_.FullName } } finally { $zip.Dispose() }";
    const { stdout } = await execFileAsync5(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      {
        windowsHide: true,
        maxBuffer: 32 * 1024 * 1024,
        env: { ...process.env, RIMU_ZIP: archivePath }
      }
    );
    const entries = stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    return entries.length > 0 ? entries : null;
  } catch {
    return null;
  }
}
async function unsafeArchiveReason(archivePath) {
  const entries = await listArchiveEntries(archivePath);
  if (!entries) {
    return "The archive contents could not be read, so it was not extracted.";
  }
  const bad = firstUnsafeArchiveEntry(entries);
  if (bad) {
    return `The archive contains a path outside its own folder (${bad}), so it was not extracted.`;
  }
  return null;
}

// electron/instanceBackup.ts
function resolveTar2() {
  if (process.platform !== "win32") return "tar";
  const systemRoot = process.env.SystemRoot || "C:\\Windows";
  const bundled = import_node_path23.default.join(systemRoot, "System32", "tar.exe");
  return import_node_fs20.default.existsSync(bundled) ? bundled : "tar.exe";
}
var ZIP = resolveTar2();
var zipSupportPromise = null;
async function tarSupportsZip() {
  if (zipSupportPromise) return zipSupportPromise;
  zipSupportPromise = (async () => {
    const probeDir = await import_promises16.default.mkdtemp(import_node_path23.default.join(import_node_os7.default.tmpdir(), "rimu-tar-probe-")).catch(() => null);
    if (!probeDir) return false;
    try {
      await import_promises16.default.writeFile(import_node_path23.default.join(probeDir, "probe.txt"), "probe");
      const res = await runCommand(
        ZIP,
        ["-a", "-c", "-f", "probe.zip", "probe.txt"],
        void 0,
        probeDir
      );
      if (res.code !== 0) return false;
      const handle = await import_promises16.default.open(import_node_path23.default.join(probeDir, "probe.zip"), "r");
      try {
        const header = Buffer.alloc(2);
        await handle.read(header, 0, 2, 0);
        return header[0] === 80 && header[1] === 75;
      } finally {
        await handle.close();
      }
    } catch {
      return false;
    } finally {
      await import_promises16.default.rm(probeDir, { recursive: true, force: true }).catch(() => {
      });
    }
  })();
  return zipSupportPromise;
}
function getInstanceBackupsDir() {
  return import_node_path23.default.join(getUserDataDir(), "instance-backups");
}
function runCommand(command, args, onOutput, cwd) {
  return new Promise((resolve) => {
    let stderr = "";
    let child;
    try {
      child = (0, import_node_child_process7.spawn)(command, args, { windowsHide: true, cwd });
    } catch (err) {
      resolve({ code: -1, stderr: err.message });
      return;
    }
    child.stdout?.on("data", (chunk) => onOutput?.(chunk.toString()));
    child.stderr?.on("data", (chunk) => {
      const text = chunk.toString();
      stderr += text;
      onOutput?.(text);
    });
    child.on("error", (err) => resolve({ code: -1, stderr: err.message }));
    child.on("close", (code) => resolve({ code: code ?? -1, stderr }));
  });
}
async function isFile(target) {
  try {
    return (await import_promises16.default.stat(target)).isFile();
  } catch {
    return false;
  }
}
async function isDir(target) {
  try {
    return (await import_promises16.default.stat(target)).isDirectory();
  } catch {
    return false;
  }
}
function isIsolatedInstance(modsDir) {
  const resolved = import_node_path23.default.resolve(modsDir);
  return import_node_path23.default.basename(resolved).toLowerCase() === "mods" && import_node_path23.default.basename(import_node_path23.default.dirname(import_node_path23.default.dirname(resolved))).toLowerCase() === "instances";
}
function timestamp() {
  return (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-").slice(0, 19);
}
function psQuote(value) {
  return `'${value.replace(/'/g, "''")}'`;
}
async function compressWithPowerShell(entries, destination) {
  const script = `Compress-Archive -LiteralPath ${entries.map(psQuote).join(",")} -DestinationPath ${psQuote(destination)} -Force`;
  const res = await runCommand("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    script
  ]);
  return res.code === 0 ? null : res.stderr.trim() || "Compress-Archive failed";
}
async function extractZip(archivePath, targetDir) {
  await import_promises16.default.mkdir(targetDir, { recursive: true });
  const unsafe = await unsafeArchiveReason(archivePath);
  if (unsafe) return unsafe;
  const tarRes = await tarSupportsZip() ? await runCommand(
    ZIP,
    ["-xf", import_node_path23.default.basename(archivePath), "-C", targetDir],
    void 0,
    import_node_path23.default.dirname(archivePath)
  ) : { code: -1, stderr: "" };
  if (tarRes.code === 0) return null;
  const script = `Expand-Archive -LiteralPath ${psQuote(
    archivePath
  )} -DestinationPath ${psQuote(targetDir)} -Force`;
  const psRes = await runCommand("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    script
  ]);
  if (psRes.code === 0) return null;
  return psRes.stderr.trim() || tarRes.stderr.trim() || "Could not read the backup archive.";
}
function findPayloadRoot(dir) {
  if (import_node_fs20.default.existsSync(import_node_path23.default.join(dir, "Mods"))) return dir;
  let entries;
  try {
    entries = import_node_fs20.default.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const nested = import_node_path23.default.join(dir, entry.name);
    if (import_node_fs20.default.existsSync(import_node_path23.default.join(nested, "Mods"))) return nested;
  }
  return null;
}
async function instanceById(id) {
  const { instances } = await listInstances();
  const found = instances.find((item) => item.id === id);
  if (!found) throw new Error("Instance not found.");
  return found;
}
async function backupInstance(id, onProgress) {
  const progressKey = `backup:${id}`;
  try {
    const instance = await instanceById(id);
    const cfg = await readConfig();
    const modsDir = import_node_path23.default.resolve(instance.modsFolderPath);
    if (!await isDir(modsDir)) {
      return {
        ok: false,
        error: `The mods folder for "${instance.name}" does not exist: ${modsDir}`
      };
    }
    const root = import_node_path23.default.dirname(modsDir);
    const isolated = isIsolatedInstance(modsDir);
    const entries = [[root, "Mods"]];
    if (isolated && await isDir(import_node_path23.default.join(root, "SaveData"))) {
      entries.push([root, "SaveData"]);
    }
    const configFile = (instance.modsConfigPath || cfg.modsConfigPath || "").trim();
    if (configFile && await isFile(configFile)) {
      const relative = import_node_path23.default.relative(root, configFile);
      const covered = relative === "Mods" || relative.startsWith(`Mods${import_node_path23.default.sep}`) || relative === "SaveData" || relative.startsWith(`SaveData${import_node_path23.default.sep}`);
      if (!covered) {
        entries.push([import_node_path23.default.dirname(configFile), import_node_path23.default.basename(configFile)]);
      }
    }
    const backupsDir = getInstanceBackupsDir();
    await import_promises16.default.mkdir(backupsDir, { recursive: true });
    const baseName = `${sanitizeFolderSegment(instance.name)}-${timestamp()}-${sanitizeFolderSegment(
      instance.id
    )}`;
    let destination = import_node_path23.default.join(backupsDir, `${baseName}.zip`);
    onProgress?.({
      key: progressKey,
      phase: "preparing",
      percent: 0,
      detail: `Measuring "${instance.name}"\u2026`
    });
    const measured = await measurePaths(
      entries.map(([dir, name]) => import_node_path23.default.join(dir, name))
    );
    onProgress?.({
      key: progressKey,
      phase: "writing",
      percent: 0,
      detail: `${measured.entries} items \xB7 ${formatMb(measured.bytes)}`
    });
    const args = ["-a", "-c", "-v", "-f", import_node_path23.default.basename(destination)];
    for (const [dir, name] of entries) args.push("-C", dir, name);
    let seenLines = 0;
    let lastReport = 0;
    const reportProgress = (text) => {
      seenLines += (text.match(/\n/g) ?? []).length;
      const now = Date.now();
      if (now - lastReport < 200) return;
      lastReport = now;
      const percent = measured.entries > 0 ? Math.min(99, Math.round(seenLines / measured.entries * 100)) : 99;
      onProgress?.({
        key: progressKey,
        phase: "writing",
        percent,
        detail: `${Math.min(seenLines, measured.entries)} / ${measured.entries} items`
      });
    };
    const res = await tarSupportsZip() ? await runCommand(ZIP, args, reportProgress, backupsDir) : { code: -1, stderr: "" };
    if (res.code !== 0) {
      destination = import_node_path23.default.join(backupsDir, `${baseName}-backup.zip`);
      onProgress?.({
        key: progressKey,
        phase: "writing",
        percent: -1,
        detail: "Compressing with PowerShell\u2026"
      });
      const psError = await compressWithPowerShell(
        entries.map(([dir, name]) => import_node_path23.default.join(dir, name)),
        destination
      );
      if (psError) {
        return { ok: false, error: psError };
      }
    }
    const stat = await import_promises16.default.stat(destination).catch(() => null);
    if (!stat) {
      return {
        ok: false,
        error: "The archive was not created. Check free space and permissions."
      };
    }
    onProgress?.({
      key: progressKey,
      phase: "done",
      percent: 100,
      detail: import_node_path23.default.basename(destination)
    });
    return {
      ok: true,
      backupPath: destination,
      sizeMb: Number((stat.size / (1024 * 1024)).toFixed(1))
    };
  } catch (err) {
    onProgress?.({ key: progressKey, phase: "done", percent: 100, detail: "" });
    return { ok: false, error: err.message };
  }
}
async function listInstanceBackups() {
  const backupsDir = getInstanceBackupsDir();
  let names = [];
  try {
    names = (await import_promises16.default.readdir(backupsDir)).filter(
      (name) => /\.zip$/i.test(name)
    );
  } catch {
    return [];
  }
  const { instances } = await listInstances();
  const byId = new Map(instances.map((instance) => [instance.id, instance]));
  const bySlug = new Map(
    instances.map((instance) => [
      sanitizeFolderSegment(instance.name).toLowerCase(),
      instance
    ])
  );
  const entries = [];
  for (const fileName of names) {
    const filePath = import_node_path23.default.join(backupsDir, fileName);
    const stat = await import_promises16.default.stat(filePath).catch(() => null);
    if (!stat || !stat.isFile()) continue;
    const parsed = parseBackupFileName(fileName);
    const nameSlug = backupNameSlug(fileName);
    const live = (parsed.instanceId ? byId.get(parsed.instanceId) : void 0) ?? bySlug.get(nameSlug) ?? null;
    entries.push({
      path: filePath,
      fileName,
      backupName: parsed.name,
      createdAt: parsed.createdAt || stat.mtime.toISOString(),
      sizeMb: Number((stat.size / (1024 * 1024)).toFixed(1)),
      instanceId: live?.id ?? null,
      instanceName: live?.name ?? null
    });
  }
  return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
function nameFromBackupFile(archivePath) {
  const base = import_node_path23.default.basename(archivePath).replace(/\.zip$/i, "");
  const withoutStamp = base.replace(
    /-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}.*$/,
    ""
  );
  const cleaned = withoutStamp.replace(/-backup$/i, "").replace(/-/g, " ").trim();
  return cleaned || "Restored instance";
}
async function uniqueInstanceRoot(instancesFolder, desiredName) {
  for (let counter = 1; counter < 500; counter += 1) {
    const name = counter === 1 ? desiredName : `${desiredName} ${counter}`;
    const root = import_node_path23.default.join(instancesFolder, sanitizeFolderSegment(name));
    if (!import_node_fs20.default.existsSync(root)) return { root, name };
  }
  throw new Error("Could not find a free folder name for the new instance.");
}
async function restoreInstanceBackup(archivePath, onProgress, options) {
  const progressKey = "restore";
  const cfg = await readConfig();
  const staging = import_node_path23.default.join(
    getUserDataDir(),
    `instance-restore-${timestamp()}`
  );
  try {
    if (!await isFile(archivePath)) {
      return { ok: false, error: "That backup file no longer exists." };
    }
    onProgress?.({
      key: progressKey,
      phase: "reading",
      percent: -1,
      detail: `Reading ${import_node_path23.default.basename(archivePath)}\u2026`
    });
    const extractError = await extractZip(archivePath, staging);
    if (extractError) return { ok: false, error: extractError };
    const payload = findPayloadRoot(staging);
    if (!payload) {
      return {
        ok: false,
        error: "That archive does not contain an instance Mods folder."
      };
    }
    const { instances: liveInstances } = await listInstances();
    const candidate = options?.instanceId ? liveInstances.find((item) => item.id === options.instanceId) ?? null : null;
    const target = candidate && import_node_path23.default.resolve(candidate.modsFolderPath).toLowerCase() !== import_node_path23.default.resolve(cfg.modsFolderPath || "").toLowerCase() ? candidate : null;
    const hasSaveData = await isDir(import_node_path23.default.join(payload, "SaveData"));
    const { root, name } = target ? { root: import_node_path23.default.dirname(import_node_path23.default.resolve(target.modsFolderPath)), name: target.name } : await uniqueInstanceRoot(
      (await resolveBackendInstancesFolder(cfg)).folder,
      nameFromBackupFile(archivePath)
    );
    await import_promises16.default.mkdir(root, { recursive: true });
    if (target) {
      await import_promises16.default.rm(import_node_path23.default.join(root, "Mods"), { recursive: true, force: true });
      if (hasSaveData) {
        await import_promises16.default.rm(import_node_path23.default.join(root, "SaveData"), { recursive: true, force: true });
      }
    }
    const parts = [{ from: "Mods", to: "Mods" }];
    if (hasSaveData) {
      parts.push({ from: "SaveData", to: "SaveData" });
    }
    const totalBytes = (await measurePaths(parts.map((part) => import_node_path23.default.join(payload, part.from)))).bytes;
    let copiedBytes = 0;
    let lastReport = 0;
    for (const part of parts) {
      await copyTreeWithProgress(
        import_node_path23.default.join(payload, part.from),
        import_node_path23.default.join(root, part.to),
        (bytes) => {
          copiedBytes += bytes;
          const now = Date.now();
          if (now - lastReport < 150) return;
          lastReport = now;
          onProgress?.({
            key: progressKey,
            phase: "copying",
            percent: totalBytes > 0 ? Math.min(99, Math.round(copiedBytes / totalBytes * 100)) : -1,
            detail: `Restoring \xB7 ${formatMb(copiedBytes)}`
          });
        }
      );
    }
    const looseConfig = import_node_path23.default.join(payload, "ModsConfig.xml");
    if (await isFile(looseConfig)) {
      const configTarget = import_node_path23.default.join(root, "SaveData", "Config", "ModsConfig.xml");
      await import_promises16.default.mkdir(import_node_path23.default.dirname(configTarget), { recursive: true });
      await import_promises16.default.copyFile(looseConfig, configTarget);
    }
    const modsConfigPath = import_node_path23.default.join(root, "SaveData", "Config", "ModsConfig.xml");
    const restoredConfig = await isFile(modsConfigPath) ? modsConfigPath : "";
    if (target) {
      const updated = await updateInstance({
        id: target.id,
        modsConfigPath: restoredConfig || target.modsConfigPath,
        description: `Restored from ${import_node_path23.default.basename(archivePath)}`
      });
      onProgress?.({
        key: progressKey,
        phase: "done",
        percent: 100,
        detail: updated.instance.name
      });
      const activeInstanceId = (await readConfig()).activeInstanceId || updated.instance.id;
      return {
        ok: true,
        instanceName: updated.instance.name,
        instance: updated.instance,
        instances: updated.instances,
        activeInstanceId
      };
    }
    const result = await createInstance({
      name,
      modsFolderPath: import_node_path23.default.join(root, "Mods"),
      modsConfigPath: restoredConfig,
      description: `Restored from ${import_node_path23.default.basename(archivePath)}`
    });
    onProgress?.({
      key: progressKey,
      phase: "done",
      percent: 100,
      detail: result.instance.name
    });
    return {
      ok: true,
      instanceName: result.instance.name,
      instance: result.instance,
      instances: result.instances,
      activeInstanceId: result.activeInstanceId
    };
  } catch (err) {
    onProgress?.({ key: progressKey, phase: "done", percent: 100, detail: "" });
    return { ok: false, error: err.message };
  } finally {
    await import_promises16.default.rm(staging, { recursive: true, force: true }).catch(() => {
    });
  }
}
async function cloneInstance(id, desiredName, onProgress) {
  const progressKey = `clone:${id}`;
  try {
    const instance = await instanceById(id);
    const cfg = await readConfig();
    const sourceMods = import_node_path23.default.resolve(instance.modsFolderPath);
    if (!await isDir(sourceMods)) {
      return {
        ok: false,
        error: `The mods folder for "${instance.name}" does not exist.`
      };
    }
    const isolated = isIsolatedInstance(sourceMods);
    const sourceRoot = import_node_path23.default.dirname(sourceMods);
    const saveData = import_node_path23.default.join(sourceRoot, "SaveData");
    const copySaveData = isolated && await isDir(saveData);
    const baseName = (desiredName || `${instance.name} Copy`).trim();
    const { root, name } = await uniqueInstanceRoot(cfg.instancesFolder, baseName);
    await import_promises16.default.mkdir(root, { recursive: true });
    onProgress?.({
      key: progressKey,
      phase: "preparing",
      percent: 0,
      detail: "Measuring mods\u2026"
    });
    const targetMods = import_node_path23.default.join(root, "Mods");
    await import_promises16.default.mkdir(targetMods, { recursive: true });
    const totalBytes = (await measurePaths(copySaveData ? [sourceMods, saveData] : [sourceMods])).bytes;
    let copiedBytes = 0;
    let lastReport = 0;
    const onBytes = (bytes) => {
      copiedBytes += bytes;
      const now = Date.now();
      if (now - lastReport < 150) return;
      lastReport = now;
      onProgress?.({
        key: progressKey,
        phase: "copying",
        percent: totalBytes > 0 ? Math.min(99, Math.round(copiedBytes / totalBytes * 100)) : -1,
        detail: `${formatMb(copiedBytes)} / ${formatMb(totalBytes)}`
      });
    };
    await copyTreeWithProgress(sourceMods, targetMods, onBytes);
    if (copySaveData) {
      await copyTreeWithProgress(saveData, import_node_path23.default.join(root, "SaveData"), onBytes);
    }
    const modsConfigPath = import_node_path23.default.join(root, "SaveData", "Config", "ModsConfig.xml");
    const result = await createInstance({
      name,
      modsFolderPath: import_node_path23.default.join(root, "Mods"),
      modsConfigPath: await isFile(modsConfigPath) ? modsConfigPath : "",
      description: instance.description ? `${instance.description} (copy of ${instance.name})` : `Copy of ${instance.name}`
    });
    onProgress?.({
      key: progressKey,
      phase: "done",
      percent: 100,
      detail: result.instance.name
    });
    return {
      ok: true,
      instanceName: result.instance.name,
      instance: result.instance,
      instances: result.instances,
      activeInstanceId: result.activeInstanceId
    };
  } catch (err) {
    onProgress?.({ key: progressKey, phase: "done", percent: 100, detail: "" });
    return { ok: false, error: err.message };
  }
}

// electron/logs.ts
var import_promises17 = __toESM(require("node:fs/promises"), 1);
var import_node_fs21 = __toESM(require("node:fs"), 1);
var import_node_os8 = __toESM(require("node:os"), 1);
var import_node_path24 = __toESM(require("node:path"), 1);
var MAX_BYTES = 15e5;
function playerLogBase() {
  const home = import_node_os8.default.homedir();
  if (process.platform === "win32") {
    return import_node_path24.default.join(
      home,
      "AppData",
      "LocalLow",
      "Ludeon Studios",
      "RimWorld by Ludeon Studios"
    );
  }
  if (process.platform === "darwin") {
    return import_node_path24.default.join(
      home,
      "Library",
      "Logs",
      "Ludeon Studios",
      "RimWorld by Ludeon Studios"
    );
  }
  return import_node_path24.default.join(
    home,
    ".config",
    "unity3d",
    "Ludeon Studios",
    "RimWorld by Ludeon Studios"
  );
}
function playerLogCandidates() {
  const base = playerLogBase();
  return [
    import_node_path24.default.join(base, "Logs", "Player.log"),
    import_node_path24.default.join(base, "Player.log"),
    // The previous session's log, useful right after a crash.
    import_node_path24.default.join(base, "Logs", "Player-prev.log"),
    import_node_path24.default.join(base, "Player-prev.log")
  ];
}
function findGameLogPath() {
  const candidates = playerLogCandidates();
  for (const candidate of candidates) {
    try {
      if (import_node_fs21.default.statSync(candidate).isFile()) return candidate;
    } catch {
    }
  }
  return candidates[0];
}
async function readGameLog(maxBytes = MAX_BYTES) {
  const logPath = findGameLogPath();
  try {
    const stat = await import_promises17.default.stat(logPath);
    if (!stat.isFile()) throw new Error("Not a file");
    if (stat.size === 0) {
      return {
        path: logPath,
        exists: true,
        sizeBytes: 0,
        modifiedAt: stat.mtime.toISOString(),
        lines: [],
        truncated: false
      };
    }
    const start = Math.max(0, stat.size - maxBytes);
    const length = stat.size - start;
    const handle = await import_promises17.default.open(logPath, "r");
    let content;
    try {
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, start);
      content = buffer.toString("utf8");
    } finally {
      await handle.close();
    }
    if (start > 0) {
      const newline = content.indexOf("\n");
      if (newline >= 0) content = content.slice(newline + 1);
    }
    const lines = content.split(/\r?\n/);
    while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
    return {
      path: logPath,
      exists: true,
      sizeBytes: stat.size,
      modifiedAt: stat.mtime.toISOString(),
      lines,
      truncated: start > 0
    };
  } catch (err) {
    const code = err.code;
    return {
      path: logPath,
      exists: false,
      sizeBytes: 0,
      modifiedAt: "",
      lines: [],
      truncated: false,
      error: code === "ENOENT" ? void 0 : `Could not read the log: ${err.message}`
    };
  }
}

// electron/instanceMods.ts
var import_promises18 = __toESM(require("node:fs/promises"), 1);
var import_node_path25 = __toESM(require("node:path"), 1);
async function instanceById2(id) {
  const { instances } = await listInstances();
  return instances.find((item) => item.id === id) ?? null;
}
async function isDirectory2(target) {
  try {
    return (await import_promises18.default.stat(target)).isDirectory();
  } catch {
    return false;
  }
}
async function fileExists(target) {
  try {
    return (await import_promises18.default.stat(target)).isFile();
  } catch {
    return false;
  }
}
async function listInstanceMods(instanceId) {
  try {
    let modsFolderPath;
    let modsConfigPath;
    if (instanceId) {
      const instance = await instanceById2(instanceId);
      if (!instance) return { ok: false, mods: [], error: "Instance not found." };
      modsFolderPath = instance.modsFolderPath;
      modsConfigPath = instance.modsConfigPath;
    } else {
      const cfg = await readConfig();
      modsFolderPath = cfg.modsFolderPath;
      modsConfigPath = cfg.modsConfigPath;
    }
    if (!await isDirectory2(modsFolderPath)) {
      return {
        ok: false,
        mods: [],
        error: `The mods folder does not exist: ${modsFolderPath}`
      };
    }
    const scanned = await scanModsFolder(modsFolderPath, modsConfigPath);
    const mods = scanned.filter(
      (mod) => !mod.isCore && !mod.isDlc && !mod.folder.includes("/") && !mod.folder.includes("\\")
    ).map((mod) => ({
      folder: mod.folder,
      name: mod.name,
      packageId: mod.packageId
    })).sort(
      (a, b) => a.name.localeCompare(b.name, void 0, { sensitivity: "base" })
    );
    return { ok: true, mods };
  } catch (err) {
    return { ok: false, mods: [], error: err.message };
  }
}
async function copyModsToInstance(input, onProgress) {
  const progressKey = `copy:${input.targetInstanceId}`;
  const result = {
    ok: false,
    copied: [],
    skipped: [],
    failed: [],
    activated: []
  };
  try {
    const target = await instanceById2(input.targetInstanceId);
    if (!target) return { ...result, error: "Target instance not found." };
    let sourceRoot;
    if (input.sourceInstanceId) {
      if (input.sourceInstanceId === input.targetInstanceId) {
        return { ...result, error: "Choose a different source instance." };
      }
      const source = await instanceById2(input.sourceInstanceId);
      if (!source) return { ...result, error: "Source instance not found." };
      sourceRoot = source.modsFolderPath;
    } else {
      sourceRoot = (await readConfig()).modsFolderPath;
    }
    if (!await isDirectory2(sourceRoot)) {
      return { ...result, error: `The source mods folder does not exist: ${sourceRoot}` };
    }
    const targetRoot = target.modsFolderPath;
    if (import_node_path25.default.resolve(sourceRoot) === import_node_path25.default.resolve(targetRoot)) {
      return { ...result, error: "Source and target are the same folder." };
    }
    if (!input.folders.length) {
      return { ...result, error: "Select at least one mod to copy." };
    }
    await import_promises18.default.mkdir(targetRoot, { recursive: true });
    const plan = [];
    for (const folder of input.folders) {
      const source = isConfinedChild(sourceRoot, folder);
      const destination = isConfinedChild(targetRoot, folder);
      if (!source || !destination) {
        result.failed.push({ folder, error: "That is not a mod folder name." });
      } else if (!await isDirectory2(source)) {
        result.failed.push({ folder, error: "The source folder no longer exists." });
      } else if (await isDirectory2(destination)) {
        result.skipped.push(folder);
      } else {
        plan.push({ folder, source, destination });
      }
    }
    const totalBytes = plan.length ? (await measurePaths(plan.map((item) => item.source))).bytes : 0;
    onProgress?.({
      key: progressKey,
      phase: "preparing",
      percent: 0,
      detail: `${plan.length} mod${plan.length === 1 ? "" : "s"} \xB7 ${formatMb(totalBytes)}`
    });
    let copiedBytes = 0;
    let lastReport = 0;
    for (let index = 0; index < plan.length; index += 1) {
      const item = plan[index];
      try {
        await copyTreeWithProgress(item.source, item.destination, (bytes) => {
          copiedBytes += bytes;
          const now = Date.now();
          if (now - lastReport < 150) return;
          lastReport = now;
          onProgress?.({
            key: progressKey,
            phase: "copying",
            percent: totalBytes > 0 ? Math.min(99, Math.round(copiedBytes / totalBytes * 100)) : -1,
            detail: `${index + 1} / ${plan.length} mods \xB7 ${formatMb(copiedBytes)}`
          });
        });
        result.copied.push(item.folder);
      } catch (err) {
        result.failed.push({ folder: item.folder, error: err.message });
      }
    }
    if (input.enableInConfig && result.copied.length > 0) {
      const configPath = (target.modsConfigPath || "").trim();
      if (!configPath || !await fileExists(configPath)) {
        result.activationError = "The copied mods were not enabled: this instance has no ModsConfig.xml yet. Start RimWorld once with this instance, then enable them in Installed Mods.";
      } else {
        try {
          onProgress?.({
            key: progressKey,
            phase: "copying",
            percent: 99,
            detail: "Enabling copied mods\u2026"
          });
          const targetScanned = await scanModsFolder(targetRoot, configPath);
          const byFolder = new Map(
            targetScanned.map((mod) => [mod.folder, mod.packageId])
          );
          for (const folder of result.copied) {
            const packageId = byFolder.get(folder);
            if (!packageId) {
              result.failed.push({
                folder,
                error: "Copied, but RIMU could not read its packageId to enable it."
              });
              continue;
            }
            await writeModActiveToModsConfig(configPath, packageId, true);
            result.activated.push(packageId);
          }
        } catch (err) {
          result.activationError = err.message;
        }
      }
    }
    onProgress?.({
      key: progressKey,
      phase: "done",
      percent: 100,
      detail: `${result.copied.length} copied`
    });
    return { ...result, ok: result.failed.length === 0 };
  } catch (err) {
    onProgress?.({ key: progressKey, phase: "done", percent: 100, detail: "" });
    return { ...result, error: err.message };
  }
}

// electron/pathsDoc.ts
var import_promises19 = __toESM(require("node:fs/promises"), 1);
var import_node_path26 = __toESM(require("node:path"), 1);
async function writePathsReference() {
  const cfg = await readConfig();
  const effective = await resolveEffectivePaths(cfg);
  const gameFolder = detectDefaultRimWorldGameFolder();
  const gameMods = gameFolder ? import_node_path26.default.join(gameFolder, "Mods") : "(game not found)";
  const userData = getUserDataDir();
  const target = import_node_path26.default.join(userData, "paths.txt");
  const lines = [
    "RIMU paths reference",
    `Generated ${(/* @__PURE__ */ new Date()).toISOString()}`,
    "",
    "RIMU never moves or deletes mod folders. Launching only copies mods that",
    "are missing from the game's Mods folder, and edits ModsConfig.xml with a",
    "backup written next to it first. Nothing is placed in hidden folders.",
    "",
    `App data folder:       ${userData}`,
    `Settings file:         ${import_node_path26.default.join(userData, "config.json")}`,
    `This file:             ${target}`,
    "",
    "Game (RimWorld install):",
    `  Install folder:      ${gameFolder || "(not found)"}`,
    `  Mods folder:         ${gameMods}`,
    `  ModsConfig.xml:      ${getDefaultRimWorldModsConfigPath()}`,
    `  Save data folder:    ${getDefaultRimWorldSaveDataDir()}`,
    "",
    "Active instance:",
    `  Mods folder:         ${effective.modsFolderPath}`,
    `  ModsConfig.xml:      ${effective.modsConfigPath}`,
    `  Instances folder:    ${cfg.instancesFolder}`,
    `  SteamCMD:            ${cfg.steamCmdPath || "(not set)"}`,
    "",
    "Backups written by RIMU:",
    `  Instance load order: ${effective.modsConfigPath}.rimu-backup`,
    `  Game load order:     ${getDefaultRimWorldModsConfigPath()}.rimu-backup`,
    ""
  ];
  await import_promises19.default.mkdir(userData, { recursive: true });
  await import_promises19.default.writeFile(target, lines.join("\n"), "utf8");
  return target;
}

// electron/appUrl.ts
var import_node_path27 = __toESM(require("node:path"), 1);
var import_node_url = require("node:url");
function isAppUrl(target, options) {
  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    return false;
  }
  const devServerUrl = options.devServerUrl?.trim();
  if (devServerUrl) {
    let devOrigin = "";
    try {
      devOrigin = new URL(devServerUrl).origin;
    } catch {
      return false;
    }
    return parsed.origin === devOrigin;
  }
  if (parsed.protocol !== "file:") return false;
  const distDir = `${import_node_path27.default.resolve(options.distDir)}${import_node_path27.default.sep}`;
  try {
    return (0, import_node_url.fileURLToPath)(parsed).startsWith(distDir);
  } catch {
    return false;
  }
}

// electron/downloadedMods.ts
var import_node_fs22 = __toESM(require("node:fs"), 1);
var import_promises20 = __toESM(require("node:fs/promises"), 1);
var import_node_path28 = __toESM(require("node:path"), 1);
async function enableDownloadedWorkshopMods(params) {
  const result = {
    enabled: [],
    failed: [],
    configMissing: false
  };
  const modsFolderPath = params.modsFolderPath?.trim() ?? "";
  const modsConfigPath = params.modsConfigPath?.trim() ?? "";
  if (!modsFolderPath || !import_node_fs22.default.existsSync(modsFolderPath)) {
    result.failed = (params.workshopIds ?? []).map((workshopId) => ({
      workshopId,
      reason: "Mods folder not found"
    }));
    return result;
  }
  let xml = "";
  try {
    xml = await import_promises20.default.readFile(modsConfigPath, "utf-8");
  } catch {
    result.configMissing = true;
    result.failed = (params.workshopIds ?? []).map((workshopId) => ({
      workshopId,
      reason: "ModsConfig.xml not found"
    }));
    return result;
  }
  const seen = /* @__PURE__ */ new Set();
  for (const rawId of params.workshopIds ?? []) {
    const workshopId = rawId?.trim() ?? "";
    if (!/^\d{5,12}$/.test(workshopId) || seen.has(workshopId)) continue;
    seen.add(workshopId);
    const found = await findInstalledWorkshopMod(modsFolderPath, workshopId);
    if (!found) {
      result.failed.push({ workshopId, reason: "Mod folder not found" });
      continue;
    }
    let packageId = "";
    try {
      const aboutXml = await import_promises20.default.readFile(
        import_node_path28.default.join(found.modDir, "About", "About.xml"),
        "utf-8"
      );
      const about = parseAboutXml(aboutXml, found.folder);
      packageId = about.declaresPackageId ? about.packageId : "";
    } catch {
      packageId = "";
    }
    if (!packageId) {
      result.failed.push({ workshopId, reason: "About.xml has no packageId" });
      continue;
    }
    try {
      const next = setActiveModInXml(xml, packageId, true);
      if (next.changed) {
        xml = next.xml;
        const tempPath = `${modsConfigPath}.rimu.tmp`;
        await import_promises20.default.writeFile(tempPath, xml, "utf-8");
        await import_promises20.default.rename(tempPath, modsConfigPath);
      }
      result.enabled.push(packageId);
    } catch (err) {
      result.failed.push({
        workshopId,
        reason: err.message || "Could not write ModsConfig.xml"
      });
    }
  }
  return result;
}

// electron/gitMods.ts
var import_node_child_process8 = require("node:child_process");
var import_node_fs23 = __toESM(require("node:fs"), 1);
var import_promises21 = __toESM(require("node:fs/promises"), 1);
var import_node_path29 = __toESM(require("node:path"), 1);
function manifestPath() {
  return import_node_path29.default.join(getUserDataDir(), "git-mods.json");
}
async function readManifest() {
  try {
    const raw = await import_promises21.default.readFile(manifestPath(), "utf-8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const manifest = {};
    for (const [folder, value] of Object.entries(
      parsed
    )) {
      if (!value || typeof value !== "object") continue;
      const record = value;
      if (typeof record.owner !== "string" || typeof record.repo !== "string" || typeof record.url !== "string") {
        continue;
      }
      manifest[folder] = {
        owner: record.owner,
        repo: record.repo,
        branch: typeof record.branch === "string" ? record.branch : "main",
        url: record.url,
        installedAt: typeof record.installedAt === "string" ? record.installedAt : ""
      };
    }
    return manifest;
  } catch {
    return {};
  }
}
async function writeManifest(manifest) {
  const target = manifestPath();
  const temp = `${target}.tmp`;
  await import_promises21.default.writeFile(temp, JSON.stringify(manifest, null, 2), "utf-8");
  await import_promises21.default.rename(temp, target);
}
function isSafeSegment(value) {
  return /^[A-Za-z0-9._-]+$/.test(value) && value !== "." && value !== ".." && !value.startsWith("-");
}
function parseGithubRepoInput(input) {
  const raw = input.trim();
  if (!raw) return null;
  const urlMatch = raw.match(
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/?#\s]+)/i
  );
  const shortMatch = urlMatch ? null : raw.match(/^([^/\s]+)\/([^/\s]+?)(?:\.git)?$/);
  const owner = (urlMatch?.[1] ?? shortMatch?.[1] ?? "").trim();
  let repo = (urlMatch?.[2] ?? shortMatch?.[2] ?? "").trim();
  if (repo.toLowerCase().endsWith(".git")) {
    repo = repo.slice(0, -4);
  }
  if (!owner || !repo) return null;
  if (!isSafeSegment(owner) || !isSafeSegment(repo)) return null;
  return { owner, repo };
}
async function githubHeaders() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "RIMU-Git-Mod-Downloader"
  };
  const cfg = await readConfig();
  const token = cfg.githubToken.trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}
async function lookupGithubRepo(input) {
  const parsed = parseGithubRepoInput(input);
  if (!parsed) {
    return {
      ok: false,
      error: "Enter a repository as owner/repo, or paste a https://github.com/owner/repo link."
    };
  }
  try {
    const res = await fetch(
      `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`,
      {
        headers: await githubHeaders(),
        signal: AbortSignal.timeout(15e3)
      }
    );
    if (res.status === 404) {
      return {
        ok: false,
        error: "Repository not found. Check the name, or add a GitHub token in Settings if it is private."
      };
    }
    if (res.status === 403) {
      return {
        ok: false,
        error: "GitHub API rate limit reached. Add a GitHub token in Settings to raise it."
      };
    }
    if (!res.ok) {
      return { ok: false, error: `GitHub API error ${res.status}.` };
    }
    const json = await res.json();
    const branch = (json.default_branch || "main").trim();
    return {
      ok: true,
      repo: {
        owner: parsed.owner,
        repo: json.name || parsed.repo,
        fullName: json.full_name || `${parsed.owner}/${parsed.repo}`,
        description: json.description || "",
        defaultBranch: branch,
        htmlUrl: json.html_url || `https://github.com/${parsed.owner}/${parsed.repo}`,
        sizeKb: typeof json.size === "number" ? json.size : 0,
        updatedAt: json.updated_at || "",
        archived: Boolean(json.archived)
      }
    };
  } catch (err) {
    return {
      ok: false,
      error: `Could not reach GitHub: ${err.message}`
    };
  }
}
function spawnGit(args, cwd, onLine) {
  return new Promise((resolve) => {
    let child;
    try {
      child = (0, import_node_child_process8.spawn)(resolveGitExecutable(), args, {
        cwd,
        windowsHide: true,
        shell: false,
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0" }
      });
    } catch (err) {
      onLine(`Error: ${err.message}`);
      resolve(1);
      return;
    }
    const handleChunk = (chunk) => {
      for (const line of chunk.toString("utf-8").split(/\r?\n|\r/)) {
        if (line.trim()) onLine(line.trim());
      }
    };
    child.stdout?.on("data", handleChunk);
    child.stderr?.on("data", handleChunk);
    child.on("error", (err) => {
      onLine(
        err.code === "ENOENT" ? "Git was not found. Install Git for Windows from https://git-scm.com/download/win and try again." : `Error: ${err.message}`
      );
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  });
}
function createLogger(emit) {
  return {
    log: (line) => emit({ type: "log", line }),
    done: (ok, message) => emit({ type: "done", ok, message })
  };
}
async function installGithubMod(input, emit) {
  const { log, done } = createLogger(emit);
  const lookup = await lookupGithubRepo(input);
  if (!lookup.ok || !lookup.repo) {
    const error = lookup.error || "Could not read that repository.";
    done(false, error);
    return { ok: false, error };
  }
  const repo = lookup.repo;
  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  await ensureDir(modsFolderPath);
  const folder = repo.repo;
  if (!isSafeSegment(folder)) {
    const error = "That repository name cannot be used as a mod folder.";
    done(false, error);
    return { ok: false, error };
  }
  const dest = isConfinedChild(modsFolderPath, folder);
  if (!dest) {
    const error = "Invalid destination folder.";
    done(false, error);
    return { ok: false, error };
  }
  if (import_node_fs23.default.existsSync(dest)) {
    const error = `A folder named "${folder}" already exists in the mods folder. Use Update (or remove it first).`;
    done(false, error);
    return { ok: false, error };
  }
  const stagingName = `.rimu-git-${folder}-${Date.now()}`;
  const staging = isConfinedChild(modsFolderPath, stagingName);
  if (!staging) {
    const error = "Invalid staging folder.";
    done(false, error);
    return { ok: false, error };
  }
  await import_promises21.default.rm(staging, { recursive: true, force: true });
  const cloneUrl = `${repo.htmlUrl}.git`;
  log(`Cloning ${repo.fullName} (${repo.defaultBranch})...`);
  const code = await spawnGit(
    [
      "clone",
      "--depth",
      "1",
      "--single-branch",
      "--branch",
      repo.defaultBranch,
      cloneUrl,
      staging
    ],
    modsFolderPath,
    log
  );
  if (code !== 0) {
    await import_promises21.default.rm(staging, { recursive: true, force: true }).catch(() => {
    });
    const error = "git clone failed \u2014 see the log above for the reason.";
    done(false, error);
    return { ok: false, error };
  }
  const about = await readModAboutXml(staging, folder);
  if (!about) {
    await import_promises21.default.rm(staging, { recursive: true, force: true }).catch(() => {
    });
    const error = "That repository has no About/About.xml at its root, so RimWorld cannot load it as a mod.";
    done(false, error);
    return { ok: false, error };
  }
  try {
    await import_promises21.default.rename(staging, dest);
  } catch (err) {
    await import_promises21.default.rm(staging, { recursive: true, force: true }).catch(() => {
    });
    const error = `Could not move the mod into place: ${err.message}`;
    done(false, error);
    return { ok: false, error };
  }
  const manifest = await readManifest();
  manifest[folder] = {
    owner: repo.owner,
    repo: repo.repo,
    branch: repo.defaultBranch,
    url: repo.htmlUrl,
    installedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  await writeManifest(manifest).catch(() => {
  });
  const message = `Installed ${about.name || folder} (${about.packageId}) from GitHub.`;
  log(message);
  done(true, message);
  return { ok: true, folder, packageId: about.packageId, name: about.name };
}
async function listGithubMods() {
  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  const manifest = await readManifest();
  const mods = [];
  for (const [folder, record] of Object.entries(manifest)) {
    if (!isSafeSegment(folder)) continue;
    const dir = isConfinedChild(modsFolderPath, folder);
    if (!dir) continue;
    const exists = import_node_fs23.default.existsSync(dir);
    mods.push({
      folder,
      owner: record.owner,
      repo: record.repo,
      branch: record.branch,
      url: record.url,
      installedAt: record.installedAt,
      exists,
      hasGit: exists && import_node_fs23.default.existsSync(import_node_path29.default.join(dir, ".git"))
    });
  }
  mods.sort((a, b) => a.folder.localeCompare(b.folder));
  return { modsFolderPath, mods };
}
async function updateGithubMod(folder, emit) {
  const { log, done } = createLogger(emit);
  if (!isSafeSegment(folder)) {
    const error = "Invalid mod folder.";
    done(false, error);
    return { ok: false, error };
  }
  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  const dir = isConfinedChild(modsFolderPath, folder);
  if (!dir || !import_node_fs23.default.existsSync(dir) || !import_node_fs23.default.existsSync(import_node_path29.default.join(dir, ".git"))) {
    const error = `"${folder}" is not a git checkout in the mods folder any more.`;
    done(false, error);
    return { ok: false, error };
  }
  log(`Updating ${folder}...`);
  const code = await spawnGit(["pull", "--ff-only"], dir, log);
  if (code !== 0) {
    const error = "git pull failed. Local edits or a diverged branch can cause this \u2014 see the log.";
    done(false, error);
    return { ok: false, error };
  }
  const message = `Updated ${folder}.`;
  log(message);
  done(true, message);
  return { ok: true, folder };
}

// electron/localMods.ts
var import_node_child_process9 = require("node:child_process");
var import_promises22 = __toESM(require("node:fs/promises"), 1);
var import_node_fs24 = __toESM(require("node:fs"), 1);
var import_node_path30 = __toESM(require("node:path"), 1);
var ZIP_MAGIC = [
  Buffer.from([80, 75, 3, 4]),
  Buffer.from([80, 75, 5, 6]),
  Buffer.from([80, 75, 7, 8])
];
function isZipArchive(buffer) {
  return ZIP_MAGIC.some((magic) => buffer.subarray(0, 4).equals(magic));
}
function sanitizeFolderName(raw) {
  const cleaned = raw.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").replace(/[. ]+$/g, "").trim();
  return cleaned.slice(0, 80) || "LocalMod";
}
async function fileExists2(target) {
  try {
    const stat = await import_promises22.default.stat(target);
    return stat.isFile();
  } catch {
    return false;
  }
}
async function findModRoot(dir) {
  if (await fileExists2(import_node_path30.default.join(dir, "About", "About.xml"))) return dir;
  let entries;
  try {
    entries = await import_promises22.default.readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  const candidates = entries.filter(
    (entry) => entry.isDirectory() && entry.name !== "__MACOSX" && !entry.name.startsWith(".")
  );
  for (const entry of candidates) {
    const nested = import_node_path30.default.join(dir, entry.name);
    if (await fileExists2(import_node_path30.default.join(nested, "About", "About.xml"))) {
      return nested;
    }
  }
  return null;
}
function runCommand2(command, args, onLine) {
  return new Promise((resolve) => {
    let child;
    try {
      child = (0, import_node_child_process9.spawn)(command, args, { windowsHide: true, shell: false });
    } catch (err) {
      onLine(err.message);
      resolve(127);
      return;
    }
    const handleChunk = (chunk) => {
      for (const line of chunk.toString("utf-8").split(/\r?\n|\r/)) {
        if (line.trim()) onLine(line.trim());
      }
    };
    child.stdout?.on("data", handleChunk);
    child.stderr?.on("data", handleChunk);
    child.on("error", (err) => {
      onLine(err.message);
      resolve(err.code === "ENOENT" ? 127 : 1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  });
}
async function extractZip2(archivePath, targetDir, log) {
  await ensureDir(targetDir);
  log("Extracting archive...");
  const unsafe = await unsafeArchiveReason(archivePath);
  if (unsafe) {
    log(unsafe);
    return false;
  }
  let code = await runCommand2("tar", ["-xf", archivePath, "-C", targetDir], log);
  if (code === 127 && process.platform === "win32") {
    log("tar was not available; using PowerShell Expand-Archive...");
    const escapedArchive = archivePath.replace(/'/g, "''");
    const escapedTarget = targetDir.replace(/'/g, "''");
    code = await runCommand2(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `Expand-Archive -LiteralPath '${escapedArchive}' -DestinationPath '${escapedTarget}' -Force`
      ],
      log
    );
  }
  if (code !== 0) {
    return false;
  }
  await import_promises22.default.rm(import_node_path30.default.join(targetDir, "__MACOSX"), { recursive: true, force: true }).catch(() => {
  });
  return true;
}
async function resolveInstallTarget(modRoot, extractedRoot, fallbackName) {
  const about = await readModAboutXml(modRoot, fallbackName);
  const nestedName = import_node_path30.default.resolve(modRoot) !== import_node_path30.default.resolve(extractedRoot) ? import_node_path30.default.basename(modRoot) : "";
  const folderName = sanitizeFolderName(
    nestedName || about?.name || fallbackName
  );
  return { folderName, stagingModDir: modRoot };
}
function emitLogger(emit) {
  return {
    log: (line) => emit({ type: "log", line }),
    done: (ok, message) => emit({ type: "done", ok, message })
  };
}
async function installLocalModArchive(archivePath, emit, options) {
  const { log, done } = emitLogger(emit);
  const trimmed = archivePath.trim();
  if (!trimmed || !import_node_path30.default.isAbsolute(trimmed)) {
    const error = "Choose a .zip archive to install.";
    done(false, error);
    return { ok: false, error };
  }
  let header;
  try {
    const handle = await import_promises22.default.open(trimmed, "r");
    try {
      header = Buffer.alloc(4);
      await handle.read(header, 0, 4, 0);
    } finally {
      await handle.close();
    }
  } catch (err) {
    const error = `Could not read the archive: ${err.message}`;
    done(false, error);
    return { ok: false, error };
  }
  if (!isZipArchive(header)) {
    const error = "Only .zip archives are supported. Extract .rar/.7z files first, or pick the mod folder instead.";
    done(false, error);
    return { ok: false, error };
  }
  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  await ensureDir(modsFolderPath);
  const stagingName = `.rimu-install-${Date.now()}`;
  const staging = isConfinedChild(modsFolderPath, stagingName);
  if (!staging) {
    const error = "Could not create a staging folder for the archive.";
    done(false, error);
    return { ok: false, error };
  }
  try {
    const extracted = await extractZip2(trimmed, staging, log);
    if (!extracted) {
      const error = "Could not extract the archive. It may be damaged, or a file inside it could not be written.";
      done(false, error);
      return { ok: false, error };
    }
    const modRoot = await findModRoot(staging);
    if (!modRoot) {
      const error = "No About/About.xml was found in that archive, so it is not a RimWorld mod.";
      done(false, error);
      return { ok: false, error };
    }
    const baseName = import_node_path30.default.basename(trimmed).replace(/\.zip$/i, "");
    const target = await resolveInstallTarget(modRoot, staging, baseName);
    const about = await readModAboutXml(target.stagingModDir, target.folderName);
    const dest = isConfinedChild(modsFolderPath, target.folderName);
    if (!dest) {
      const error = "That folder name cannot be used inside the mods folder.";
      done(false, error);
      return { ok: false, error };
    }
    if (import_node_fs24.default.existsSync(dest) && !options?.replaceExisting) {
      const message2 = `A folder named "${target.folderName}" already exists. Nothing was changed.`;
      log(message2);
      done(false, message2);
      return {
        ok: false,
        folder: target.folderName,
        needsReplace: true,
        error: message2
      };
    }
    log(`Installing into ${import_node_path30.default.join(modsFolderPath, target.folderName)}...`);
    const { backedUpPath } = await installStagingModToModsFolder({
      stagingModDir: target.stagingModDir,
      modsFolderPath,
      modId: target.folderName,
      backupUpdatedMods: cfg.backupUpdatedMods
    });
    const message = `${about?.name || target.folderName} installed as "${target.folderName}"${backedUpPath ? " (previous version backed up)" : ""}.`;
    log(message);
    done(true, message);
    return {
      ok: true,
      folder: target.folderName,
      packageId: about?.packageId,
      name: about?.name,
      replaced: Boolean(backedUpPath)
    };
  } catch (err) {
    const error = err.message;
    log(error);
    done(false, error);
    return { ok: false, error };
  } finally {
    await import_promises22.default.rm(staging, { recursive: true, force: true }).catch(() => {
    });
  }
}
async function installLocalModFolder(folderPath, emit, options) {
  const { log, done } = emitLogger(emit);
  const trimmed = folderPath.trim();
  if (!trimmed || !import_node_path30.default.isAbsolute(trimmed)) {
    const error = "Choose a mod folder to install.";
    done(false, error);
    return { ok: false, error };
  }
  const modRoot = await findModRoot(trimmed);
  if (!modRoot) {
    const error = `No About/About.xml was found in ${trimmed}, so it is not a RimWorld mod folder.`;
    done(false, error);
    return { ok: false, error };
  }
  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  await ensureDir(modsFolderPath);
  const baseName = import_node_path30.default.basename(import_node_path30.default.resolve(trimmed));
  const target = await resolveInstallTarget(modRoot, import_node_path30.default.resolve(trimmed), baseName);
  const dest = isConfinedChild(modsFolderPath, target.folderName);
  if (!dest) {
    const error = "That folder name cannot be used inside the mods folder.";
    done(false, error);
    return { ok: false, error };
  }
  if (import_node_path30.default.resolve(target.stagingModDir).toLowerCase() === dest.toLowerCase()) {
    const error = `"${target.folderName}" is already installed in the mods folder.`;
    done(false, error);
    return { ok: false, error };
  }
  if (import_node_fs24.default.existsSync(dest) && !options?.replaceExisting) {
    const message = `A folder named "${target.folderName}" already exists. Nothing was changed.`;
    log(message);
    done(false, message);
    return {
      ok: false,
      folder: target.folderName,
      needsReplace: true,
      error: message
    };
  }
  try {
    const about = await readModAboutXml(target.stagingModDir, target.folderName);
    log(`Copying into ${dest}...`);
    const { backedUpPath } = await installStagingModToModsFolder({
      stagingModDir: target.stagingModDir,
      modsFolderPath,
      modId: target.folderName,
      backupUpdatedMods: cfg.backupUpdatedMods
    });
    const message = `${about?.name || target.folderName} installed as "${target.folderName}"${backedUpPath ? " (previous version backed up)" : ""}.`;
    log(message);
    done(true, message);
    return {
      ok: true,
      folder: target.folderName,
      packageId: about?.packageId,
      name: about?.name,
      replaced: Boolean(backedUpPath)
    };
  } catch (err) {
    const error = err.message;
    log(error);
    done(false, error);
    return { ok: false, error };
  }
}

// electron/memoryWatch.ts
var import_electron3 = require("electron");
var POLL_INTERVAL_MS = 2e4;
var STARTUP_GRACE_MS = 8e3;
var MIN_AVAILABLE_MB = 1200;
var PRESSURE_RATIO = 0.1;
var CLEAR_RATIO = 0.22;
var CLEAR_MIN_AVAILABLE_MB = 2e3;
function readSystemMemory() {
  try {
    const info = process.getSystemMemoryInfo();
    const total = Number(info.total) || 0;
    if (!total) return null;
    const available = Number.isFinite(info.available) ? Number(info.available) : Number(info.free) || 0;
    return {
      totalMb: Math.round(total / 1024),
      availableMb: Math.round(available / 1024)
    };
  } catch {
    return null;
  }
}
function readAppMemoryMb() {
  try {
    const totalKb = import_electron3.app.getAppMetrics().reduce((sum, metric) => sum + (metric.memory?.workingSetSize ?? 0), 0);
    return Math.round(totalKb / 1024);
  } catch {
    return 0;
  }
}
function startMemoryWatch(send) {
  let pressured = false;
  let lastTripAt = 0;
  const evaluate = () => {
    const memory = readSystemMemory();
    if (!memory || memory.totalMb < 1024) return;
    const ratio = memory.availableMb / memory.totalMb;
    const appMb = readAppMemoryMb();
    if (!pressured) {
      const constrained = memory.availableMb < MIN_AVAILABLE_MB || ratio < PRESSURE_RATIO;
      if (!constrained) return;
      pressured = true;
      lastTripAt = Date.now();
      send({
        level: "high",
        totalMb: memory.totalMb,
        availableMb: memory.availableMb,
        appMb
      });
      return;
    }
    if (Date.now() - lastTripAt > 3e4 && ratio > CLEAR_RATIO && memory.availableMb > CLEAR_MIN_AVAILABLE_MB) {
      pressured = false;
      send({
        level: "cleared",
        totalMb: memory.totalMb,
        availableMb: memory.availableMb,
        appMb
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

// electron/diagnostics.ts
var import_electron4 = require("electron");
var import_node_child_process10 = require("node:child_process");
var import_promises23 = __toESM(require("node:fs/promises"), 1);
var import_node_fs25 = __toESM(require("node:fs"), 1);
var import_node_path31 = __toESM(require("node:path"), 1);
var import_node_util6 = require("node:util");
var execFileAsync6 = (0, import_node_util6.promisify)(import_node_child_process10.execFile);
var STAGING_PREFIXES = [".rimu-git-", ".rimu-install-"];
function check(status, id, label, detail, hint) {
  return hint ? { id, label, status, detail, hint } : { id, label, status, detail };
}
async function isDirectory3(target) {
  try {
    return (await import_promises23.default.stat(target)).isDirectory();
  } catch {
    return false;
  }
}
async function isFile2(target) {
  try {
    return (await import_promises23.default.stat(target)).isFile();
  } catch {
    return false;
  }
}
async function isWritable(target) {
  try {
    await import_promises23.default.access(target, import_node_fs25.default.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}
async function listStagingFolders(modsFolderPath) {
  try {
    const entries = await import_promises23.default.readdir(modsFolderPath, { withFileTypes: true });
    return entries.filter(
      (entry) => entry.isDirectory() && STAGING_PREFIXES.some((prefix) => entry.name.startsWith(prefix))
    ).map((entry) => entry.name);
  } catch {
    return [];
  }
}
async function gitCheck() {
  try {
    const { stdout } = await execFileAsync6(resolveGitExecutable(), ["--version"], {
      timeout: 5e3,
      windowsHide: true,
      shell: false
    });
    const version = stdout.trim().replace(/^git version\s*/i, "");
    return check("ok", "git", "Git", `git ${version}`);
  } catch {
    return check(
      "warn",
      "git",
      "Git",
      "Git was not found on PATH or in Program Files.",
      "FCP/ESCP updates, the GitHub mod downloader and git-based mods need it. Install Git for Windows from git-scm.com."
    );
  }
}
async function runDiagnostics() {
  const cfg = await readConfig();
  const effective = await resolveEffectivePaths(cfg);
  const userData = getUserDataDir();
  const gameFolder = detectDefaultRimWorldGameFolder();
  const gameExe = resolveRimWorldExePath(cfg.rimWorldExePath);
  const playerLog = findGameLogPath();
  const pathsFile = import_node_path31.default.join(userData, "paths.txt");
  const backups = import_node_path31.default.join(userData, "backups");
  const checks = [];
  const dataWritable = await isWritable(userData);
  checks.push(
    check(
      dataWritable ? "ok" : "fail",
      "app-data",
      "RIMU data folder",
      dataWritable ? userData : `${userData} cannot be written to.`,
      dataWritable ? void 0 : "RIMU cannot save settings, backups or logs there. Check folder permissions or antivirus protection."
    )
  );
  const modsFolderExists = await isDirectory3(effective.modsFolderPath);
  let mods = [];
  let scanError = "";
  if (modsFolderExists) {
    try {
      mods = await scanModsFolder(effective.modsFolderPath, effective.modsConfigPath);
    } catch (err) {
      scanError = err.message;
    }
  }
  checks.push(
    check(
      !modsFolderExists ? "fail" : scanError ? "warn" : "ok",
      "mods-folder",
      "Mods folder",
      !modsFolderExists ? `${effective.modsFolderPath} does not exist.` : scanError ? `Found the folder but could not read every mod: ${scanError}` : `${mods.length} mod folder${mods.length === 1 ? "" : "s"} in ${effective.modsFolderPath}`,
      !modsFolderExists ? "Point Settings \u2192 Paths at the folder that contains About/About.xml for your mods." : void 0
    )
  );
  const brokenMods = mods.filter((mod) => mod.brokenReason);
  checks.push(
    check(
      brokenMods.length === 0 ? "ok" : "warn",
      "broken-mods",
      "Broken mod folders",
      brokenMods.length === 0 ? "Every mod folder has an About.xml with a packageId." : `${brokenMods.length} folder${brokenMods.length === 1 ? "" : "s"} cannot load: ${brokenMods.map((mod) => mod.folder).join(", ")}`,
      brokenMods.length === 0 ? void 0 : "Re-download the mod or restore it from Backups. A folder without About/About.xml is ignored by the game and flagged by RimSort as a missing packageId."
    )
  );
  const active = await readActiveModPackageIds(effective.modsConfigPath);
  checks.push(
    check(
      active.found ? "ok" : "warn",
      "mods-config",
      "ModsConfig.xml",
      active.found ? `${active.activePackageIds.size} active mods \xB7 ${active.path}` : `Not found at ${active.path}. RimWorld writes it when the game starts with mods enabled.`,
      active.found ? void 0 : "Launch RimWorld once so it creates ModsConfig.xml, then re-run this check."
    )
  );
  const diskKeys = /* @__PURE__ */ new Set();
  for (const mod of mods) {
    diskKeys.add(mod.packageId.trim().toLowerCase());
    diskKeys.add(mod.folder.trim().toLowerCase());
  }
  const missingActive = [...active.activePackageIds].filter((id) => {
    const key = id.trim().toLowerCase();
    if (key.startsWith("ludeon.")) return false;
    return !diskKeys.has(key);
  });
  checks.push(
    check(
      missingActive.length === 0 ? "ok" : "warn",
      "active-missing",
      "Active mods missing from disk",
      missingActive.length === 0 ? "Every active packageId exists in the mods folder." : `${missingActive.length} active id${missingActive.length === 1 ? "" : "s"} not found: ${missingActive.slice(0, 6).join(", ")}${missingActive.length > 6 ? ", \u2026" : ""}`,
      missingActive.length === 0 ? void 0 : "RIMU prunes these on the next launch so the game does not hang on a missing mod. Re-download the mod in Updater if you still want it."
    )
  );
  const withoutAbout = mods.filter(
    (mod) => mod.packageId.trim().toLowerCase().startsWith("local.")
  );
  const byPackageId = /* @__PURE__ */ new Map();
  for (const mod of mods) {
    const key = mod.packageId.trim().toLowerCase();
    byPackageId.set(key, (byPackageId.get(key) ?? 0) + 1);
  }
  const duplicates = [...byPackageId.values()].filter((count) => count > 1).length;
  const metadataStatus = withoutAbout.length === 0 && duplicates === 0 ? "ok" : duplicates > 0 ? "warn" : "warn";
  checks.push(
    check(
      metadataStatus,
      "mod-metadata",
      "Mod manifests",
      [
        withoutAbout.length === 0 ? "Every mod has a readable About/About.xml." : `${withoutAbout.length} folder${withoutAbout.length === 1 ? "" : "s"} without About.xml (${withoutAbout.slice(0, 4).map((mod) => mod.folder).join(", ")}${withoutAbout.length > 4 ? ", \u2026" : ""})`,
        duplicates === 0 ? "" : `${duplicates} packageId${duplicates === 1 ? "" : "s"} installed twice`
      ].filter(Boolean).join(" \xB7 "),
      withoutAbout.length > 0 || duplicates > 0 ? "RimWorld ignores folders without About.xml, and two copies of one packageId can fail to load. Remove one of the copies in Installed Mods." : void 0
    )
  );
  const stagingFolders = await listStagingFolders(effective.modsFolderPath);
  checks.push(
    check(
      stagingFolders.length === 0 ? "ok" : "warn",
      "staging",
      "Interrupted installs",
      stagingFolders.length === 0 ? "No leftover RIMU staging folders." : `${stagingFolders.length} leftover staging folder${stagingFolders.length === 1 ? "" : "s"} from an install that did not finish.`,
      stagingFolders.length === 0 ? void 0 : "Safe to clean: these are hidden folders RIMU created itself, never a mod you installed."
    )
  );
  const exeFound = Boolean(gameExe) && await isFile2(gameExe);
  checks.push(
    check(
      exeFound ? "ok" : "warn",
      "game-exe",
      "RimWorld executable",
      exeFound ? gameExe : gameExe ? `The saved executable does not exist: ${gameExe}` : gameFolder ? `No executable was detected in ${gameFolder} (RIMU looks for RimWorld.exe or RimWorldWin64.exe there).` : "RimWorld was not found in any Steam library, and Settings \u2192 Paths has no executable saved.",
      exeFound ? void 0 : "Set the executable in Settings \u2192 Paths so Play and instance launches work."
    )
  );
  const steamCmdPath = cfg.steamCmdPath?.trim() ?? "";
  const steamCmdFound = Boolean(steamCmdPath) && await isFile2(steamCmdPath);
  checks.push(
    check(
      steamCmdFound ? "ok" : "warn",
      "steamcmd",
      "SteamCMD",
      steamCmdFound ? steamCmdPath : steamCmdPath ? `Configured path does not exist: ${steamCmdPath}` : "SteamCMD is not configured.",
      steamCmdFound ? void 0 : "Downloads from the Workshop browser need it. Settings \u2192 Paths can auto-detect and install SteamCMD."
    )
  );
  checks.push(await gitCheck());
  if (cfg.instanceMode && effective.activeInstance) {
    const instance = effective.activeInstance;
    const modsOk = await isDirectory3(instance.modsFolderPath);
    const configOk = await isFile2(instance.modsConfigPath);
    checks.push(
      check(
        modsOk && configOk ? "ok" : "fail",
        "instance",
        "Active instance",
        `"${instance.name}" \xB7 mods ${modsOk ? "ok" : "missing"} \xB7 ModsConfig ${configOk ? "ok" : "missing"}`,
        modsOk && configOk ? void 0 : `Expected folders under ${cfg.instancesFolder}. Restore them, or recreate the instance in the Instances tab.`
      )
    );
  } else {
    checks.push(
      check(
        "ok",
        "instance",
        "Active instance",
        "Single-install mode: RIMU is using the configured Mods folder directly."
      )
    );
  }
  const playerLogExists = await isFile2(playerLog);
  let logDetail = "No Player.log yet.";
  if (playerLogExists) {
    try {
      const stat = await import_promises23.default.stat(playerLog);
      logDetail = `${playerLog} \xB7 last written ${new Date(stat.mtimeMs).toLocaleString()}`;
    } catch {
      logDetail = playerLog;
    }
  }
  checks.push(
    check(
      playerLogExists ? "ok" : "warn",
      "player-log",
      "RimWorld Player.log",
      logDetail,
      playerLogExists ? void 0 : "Launch RimWorld once; the log is written on every start and is the fastest way to see a broken mod."
    )
  );
  const pathsDocExists = await isFile2(pathsFile);
  checks.push(
    check(
      pathsDocExists ? "ok" : "warn",
      "paths-doc",
      "Paths reference",
      pathsDocExists ? pathsFile : "paths.txt is missing from the RIMU data folder.",
      pathsDocExists ? void 0 : "Restart RIMU; it rewrites this file on every start so your folders and backups are always documented."
    )
  );
  const summary = { ok: 0, warn: 0, fail: 0 };
  for (const entry of checks) summary[entry.status] += 1;
  const portable = Boolean(
    process.env.PORTABLE_EXECUTABLE_FILE || process.env.PORTABLE_EXECUTABLE_DIR
  );
  return {
    generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    summary,
    checks,
    paths: {
      modsFolder: effective.modsFolderPath,
      modsConfig: effective.modsConfigPath,
      gameExe,
      userData,
      backups,
      instancesFolder: cfg.instancesFolder,
      playerLog,
      pathsFile
    },
    counts: {
      mods: mods.length,
      active: active.activePackageIds.size,
      activeMissingOnDisk: missingActive.length,
      duplicatePackageIds: duplicates,
      withoutAbout: withoutAbout.length
    },
    env: {
      appVersion: import_electron4.app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      installKind: portable ? "portable" : "setup",
      electron: process.versions.electron ?? "",
      node: process.versions.node
    },
    stagingFolders
  };
}
async function cleanStagingFolders() {
  const cfg = await readConfig();
  const { modsFolderPath } = await resolveEffectivePaths(cfg);
  const staging = await listStagingFolders(modsFolderPath);
  const removed = [];
  for (const name of staging) {
    const target = isConfinedChild(modsFolderPath, name);
    if (!target) continue;
    try {
      await import_promises23.default.rm(target, { recursive: true, force: true });
      removed.push(name);
    } catch (err) {
      return {
        ok: false,
        removed,
        error: err.message
      };
    }
  }
  return { ok: true, removed };
}
async function openDiagnosticPath(target) {
  const trimmed = target?.trim();
  if (!trimmed) return { ok: false, error: "No path given." };
  const cfg = await readConfig();
  const effective = await resolveEffectivePaths(cfg);
  const userData = getUserDataDir();
  const playerLog = findGameLogPath();
  const resolved = import_node_path31.default.resolve(trimmed);
  const allowed = [
    userData,
    effective.modsFolderPath,
    cfg.instancesFolder,
    import_node_path31.default.dirname(playerLog)
  ].filter(Boolean);
  const isAllowed = allowed.some((root) => {
    const rootResolved = import_node_path31.default.resolve(root);
    return resolved === rootResolved || resolved.startsWith(`${rootResolved}${import_node_path31.default.sep}`);
  });
  if (!isAllowed) {
    return { ok: false, error: "That path is outside the folders RIMU manages." };
  }
  const error = await import_electron4.shell.openPath(resolved);
  return error ? { ok: false, error } : { ok: true };
}

// electron/folderSizes.ts
var import_promises24 = __toESM(require("node:fs/promises"), 1);
var import_node_path32 = __toESM(require("node:path"), 1);
var cache = /* @__PURE__ */ new Map();
function toSize(bytes) {
  if (!(bytes > 0)) return { label: "", mb: 0 };
  const mb = Math.max(0.01, Number((bytes / (1024 * 1024)).toFixed(2)));
  return { label: `${mb.toFixed(2)} MB`, mb };
}
async function walk(dirPath) {
  let entries;
  try {
    entries = await import_promises24.default.readdir(dirPath, { withFileTypes: true });
  } catch {
    return 0;
  }
  const sizes = await Promise.all(
    entries.map(async (entry) => {
      if (entry.name === ".git") return 0;
      const full = import_node_path32.default.join(dirPath, entry.name);
      if (entry.isDirectory()) return walk(full);
      if (!entry.isFile()) return 0;
      try {
        return (await import_promises24.default.stat(full)).size;
      } catch {
        return 0;
      }
    })
  );
  return sizes.reduce((total, size) => total + size, 0);
}
async function folderSize(dirPath) {
  const stat = await import_promises24.default.stat(dirPath).catch(() => null);
  if (!stat?.isDirectory()) return toSize(0);
  const hit = cache.get(dirPath);
  if (hit && hit.mtimeMs === stat.mtimeMs) return toSize(hit.bytes);
  const bytes = await walk(dirPath);
  cache.set(dirPath, { mtimeMs: stat.mtimeMs, bytes });
  return toSize(bytes);
}
async function modFolderSizes(parentDir, folders) {
  const result = {};
  let next = 0;
  const workers = Array.from(
    { length: Math.min(6, folders.length) },
    async () => {
      while (next < folders.length) {
        const name = folders[next];
        next += 1;
        result[name] = await folderSize(import_node_path32.default.join(parentDir, name));
      }
    }
  );
  await Promise.all(workers);
  return result;
}

// electron/steamcmd.ts
var import_electron5 = require("electron");
var import_node_child_process11 = require("node:child_process");
var import_node_fs26 = __toESM(require("node:fs"), 1);
var import_promises25 = __toESM(require("node:fs/promises"), 1);
var import_node_path33 = __toESM(require("node:path"), 1);
var import_node_util7 = require("node:util");

// electron/dependencySkip.ts
async function buildDependencySkipResult(params) {
  const workshopId = params.workshopId.trim();
  const existing = await findInstalledWorkshopMod(
    params.modsFolderPath,
    workshopId
  );
  if (!existing) return null;
  const modName = await readModDisplayName(
    existing.modDir,
    `Workshop Mod ${workshopId}`
  );
  params.onProgress?.({
    queueItemId: params.queueItemId,
    workshopId,
    progress: 100,
    statusText: "Already installed",
    logLine: `${modName} (${workshopId}) is already installed in ${params.modsFolderPath}; skipped download.`,
    level: "info"
  });
  return {
    ok: true,
    workshopId,
    installedPath: existing.modDir,
    modName,
    aboutDependencies: [],
    skipped: true
  };
}

// electron/modFolderName.ts
var RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
var MAX_LENGTH = 80;
function sanitizeModFolderName(raw) {
  if (!raw) return "";
  let name = raw.replace(/[\u0000-\u001f]/g, " ").replace(/[<>:"/\\|?*]/g, " ").replace(/\s+/g, " ").trim().replace(/^[. ]+|[. ]+$/g, "");
  if (!name) return "";
  if (RESERVED.test(name)) name = `${name} mod`;
  if (name.length > MAX_LENGTH) {
    name = name.slice(0, MAX_LENGTH).replace(/[. ]+$/g, "");
  }
  return name;
}
function isNumericFolderName(name) {
  return /^\d{5,12}$/.test(name.trim());
}
function pickModFolderName(desired, taken) {
  const base = sanitizeModFolderName(desired);
  if (!base) return "";
  const used = new Set(taken.map((name) => name.trim().toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let index = 2; index < 100; index += 1) {
    const candidate = `${base} (${index})`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return `${base} (${taken.length + 1})`;
}

// electron/steamcmd.ts
var execFileAsync7 = (0, import_node_util7.promisify)(import_node_child_process11.execFile);
var steamCmdLock = Promise.resolve();
async function withSteamCmdLock(task) {
  const previous = steamCmdLock;
  let release = () => {
  };
  steamCmdLock = new Promise((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await task();
  } finally {
    release();
  }
}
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
  pushUnique(import_node_path33.default.join(import_electron5.app.getPath("userData"), "steamcmd", "steamcmd.exe"));
  const systemDrive = process.env.SystemDrive || "";
  if (systemDrive) {
    pushUnique(import_node_path33.default.join(systemDrive + import_node_path33.default.sep, "steamcmd", "steamcmd.exe"));
  }
  for (const root of [
    process.env.ProgramFiles,
    process.env["ProgramFiles(x86)"],
    process.env.ProgramW6432
  ]) {
    if (root) pushUnique(import_node_path33.default.join(root, "SteamCMD", "steamcmd.exe"));
  }
  if (process.env.LOCALAPPDATA) {
    pushUnique(import_node_path33.default.join(process.env.LOCALAPPDATA, "SteamCMD", "steamcmd.exe"));
  }
  return candidates;
}
async function detectExistingSteamCmd(savedPath) {
  const candidates = getSteamCmdCandidatePaths(savedPath);
  for (const candidate of candidates) {
    try {
      const st = await import_promises25.default.stat(candidate);
      if (st.isFile()) {
        return { foundPath: candidate, checkedPaths: candidates };
      }
    } catch {
    }
  }
  return { foundPath: null, checkedPaths: candidates };
}
async function resetStagingItem(stagingDir, contentDir) {
  await import_promises25.default.rm(contentDir, { recursive: true, force: true }).catch(() => {
  });
  await import_promises25.default.rm(import_node_path33.default.join(stagingDir, "steamapps", "workshop", "appworkshop_294100.acf"), {
    force: true
  }).catch(() => {
  });
  await import_promises25.default.rm(import_node_path33.default.join(stagingDir, "steamapps", "workshop", "temp"), {
    recursive: true,
    force: true
  }).catch(() => {
  });
}
async function isDirWritable(dirPath) {
  try {
    await ensureDir(dirPath);
    const probe = import_node_path33.default.join(dirPath, `.write-test-${Date.now()}`);
    await import_promises25.default.writeFile(probe, "ok", "utf-8");
    await import_promises25.default.rm(probe, { force: true });
    return true;
  } catch {
    return false;
  }
}
async function resolveSteamCmdInstallTarget() {
  const managedDir = import_node_path33.default.join(import_electron5.app.getPath("userData"), "steamcmd");
  if (await isDirWritable(managedDir)) {
    return {
      dir: managedDir,
      exe: import_node_path33.default.join(managedDir, "steamcmd.exe"),
      usedFallback: false
    };
  }
  const fallbackDir = import_node_path33.default.join(import_electron5.app.getPath("temp"), "rimu-steamcmd");
  await ensureDir(fallbackDir);
  return {
    dir: fallbackDir,
    exe: import_node_path33.default.join(fallbackDir, "steamcmd.exe"),
    usedFallback: true
  };
}
async function runSilentSteamCmdVerification(exePath) {
  try {
    await execFileAsync7(exePath, ["+quit"], {
      cwd: import_node_path33.default.dirname(exePath),
      timeout: 25e3,
      windowsHide: true,
      shell: false
    });
  } catch {
  }
}
async function extractSteamCmdZip(zipPath, destDir) {
  await ensureDir(destDir);
  await execFileAsync7(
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
        line: `The RIMU folder is not writable; installing SteamCMD in ${target.dir}`
      });
    }
    const zipPath = import_node_path33.default.join(target.dir, "steamcmd.zip");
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
    await import_promises25.default.writeFile(zipPath, zipBuffer);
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
    await import_promises25.default.rm(zipPath, { force: true });
    if (!import_node_fs26.default.existsSync(target.exe)) {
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
  const explicitTargetFolder = params.targetFolder?.trim() || "";
  if (params.skipIfInstalled && explicitTargetFolder) {
    const skipped = await buildDependencySkipResult({
      queueItemId,
      workshopId: cleanId,
      modsFolderPath: explicitTargetFolder,
      onProgress
    });
    if (skipped) return skipped;
  }
  const cfg = await readConfig();
  const effectivePaths = await resolveEffectivePaths(cfg);
  const modsFolderPath = explicitTargetFolder || effectivePaths.modsFolderPath;
  const backupUpdatedMods = typeof params.backupUpdatedMods === "boolean" ? params.backupUpdatedMods : cfg.backupUpdatedMods;
  if (params.skipIfInstalled) {
    const skipped = await buildDependencySkipResult({
      queueItemId,
      workshopId: cleanId,
      modsFolderPath,
      onProgress
    });
    if (skipped) return skipped;
  }
  let steamCmdExe = cfg.steamCmdPath;
  if (!steamCmdExe || !import_node_fs26.default.existsSync(steamCmdExe)) {
    const detected = await detectExistingSteamCmd(steamCmdExe);
    if (detected.foundPath) {
      steamCmdExe = detected.foundPath;
      await writeConfig({ ...cfg, steamCmdPath: steamCmdExe });
    } else {
      onProgress({
        queueItemId,
        workshopId: cleanId,
        progress: 5,
        statusText: "Setting up SteamCMD...",
        logLine: "SteamCMD was not found, so RIMU is installing its own copy.",
        level: "info"
      });
      const installedPath = await runSteamCmdAutoSetup((event) => {
        onProgress({
          queueItemId,
          workshopId: cleanId,
          progress: 5,
          logLine: event.type === "log" ? event.line : `${event.label ?? "Setting up SteamCMD"}...`,
          level: "info"
        });
      });
      if (!installedPath) {
        return {
          ok: false,
          workshopId: cleanId,
          error: "SteamCMD could not be installed automatically. Open Settings, then Auto-Detect or browse to steamcmd.exe."
        };
      }
      steamCmdExe = installedPath;
    }
  }
  const stagingDir = import_node_path33.default.join(import_electron5.app.getPath("userData"), "steamcmd-staging");
  await ensureDir(stagingDir);
  const expectedContentDir = import_node_path33.default.join(
    stagingDir,
    "steamapps",
    "workshop",
    "content",
    "294100",
    cleanId
  );
  await resetStagingItem(stagingDir, expectedContentDir);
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
  const runAttempt = () => new Promise((resolve) => {
    const outputLines = [];
    let currentProgress = 15;
    let sawSuccess = false;
    let sawFailure = "";
    let currentDownloadedBytes = 0;
    let currentTotalBytes = 0;
    const child = (0, import_node_child_process11.spawn)(steamCmdExe, args, {
      cwd: import_node_path33.default.dirname(steamCmdExe),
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
          sawSuccess = true;
        } else if (lower.includes("error! download item") || lower.includes("failed (failure)") || lower.includes("no connection") || lower.includes("failed to download")) {
          sawFailure = line;
        }
        const pctMatch = line.match(/progress:\s*(\d{1,3}(?:\.\d+)?)\s*(?:%|\()/i) ?? line.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
        if (pctMatch) {
          const parsedPct = Math.round(Number(pctMatch[1]));
          if (parsedPct > 0 && parsedPct <= 100) {
            currentProgress = Math.max(
              currentProgress,
              Math.min(85, Math.round(35 + parsedPct * 0.5))
            );
          }
        }
        const bytesMatch = line.match(/\((\d+)\s*\/\s*(\d+)\)/);
        if (bytesMatch) {
          const done = Number(bytesMatch[1]);
          const total = Number(bytesMatch[2]);
          if (Number.isFinite(done) && Number.isFinite(total) && total >= done) {
            currentDownloadedBytes = done;
            currentTotalBytes = total;
          }
        }
        onProgress({
          queueItemId,
          workshopId: cleanId,
          progress: currentProgress,
          statusText: "Downloading via SteamCMD...",
          logLine: line,
          level: lower.includes("error") || lower.includes("failed") ? "warn" : "info",
          downloadedBytes: currentDownloadedBytes || void 0,
          totalBytes: currentTotalBytes || void 0
        });
      }
    };
    child.stdout?.on("data", handleChunk);
    child.stderr?.on("data", handleChunk);
    child.on("error", (err) => {
      resolve({
        code: 1,
        errorMessage: err.message,
        outputLines,
        sawSuccess,
        sawFailure
      });
    });
    child.on("close", (code) => {
      resolve({ code, outputLines, sawSuccess, sawFailure });
    });
  });
  const execResult = await withSteamCmdLock(async () => {
    let attempt = await runAttempt();
    const retryDelays = [5e3, 2e4, 6e4];
    for (const [index, delayMs] of retryDelays.entries()) {
      if (attempt.errorMessage) break;
      if (attempt.sawSuccess && !attempt.sawFailure) break;
      onProgress({
        queueItemId,
        workshopId: cleanId,
        progress: 10,
        statusText: `Steam download failed \u2014 retrying in ${Math.round(
          delayMs / 1e3
        )}s (${index + 2}/${retryDelays.length + 1})...`,
        logLine: `SteamCMD reported "${attempt.sawFailure || "no successful download"}" for ${cleanId}; retrying in ${Math.round(delayMs / 1e3)}s...`,
        level: "warn"
      });
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      await resetStagingItem(stagingDir, expectedContentDir);
      attempt = await runAttempt();
    }
    return attempt;
  });
  if (execResult.errorMessage) {
    return {
      ok: false,
      workshopId: cleanId,
      error: `Failed to spawn SteamCMD: ${execResult.errorMessage}`
    };
  }
  const hasStagedAbout = import_node_fs26.default.existsSync(
    import_node_path33.default.join(expectedContentDir, "About", "About.xml")
  );
  if (!import_node_fs26.default.existsSync(expectedContentDir) || !execResult.sawSuccess || execResult.sawFailure) {
    const reason = execResult.sawFailure || (execResult.sawSuccess ? "Steam finished, but the downloaded folder is empty" : `SteamCMD exited with code ${execResult.code ?? "unknown"} before finishing`);
    return {
      ok: false,
      workshopId: cleanId,
      error: `Steam could not download ${cleanId} (${reason}) after 4 attempts. Nothing was changed \u2014 Steam's Workshop is usually back within a few minutes.`
    };
  }
  if (!hasStagedAbout) {
    return {
      ok: false,
      workshopId: cleanId,
      error: `Workshop item ${cleanId} downloaded, but it has no About/About.xml, so RimWorld would not load it as a mod. Nothing was changed.`
    };
  }
  const installed = await findInstalledWorkshopMod(modsFolderPath, cleanId);
  const stagedAbout = await readModAboutXml(expectedContentDir, cleanId);
  const packageId = (stagedAbout?.packageId ?? "").trim();
  const readableName = sanitizeModFolderName(stagedAbout?.name);
  const takenFolders = await import_promises25.default.readdir(modsFolderPath).catch(() => []);
  let installFolder = installed?.folder ?? (packageId ? await findModFolderByPackageId(modsFolderPath, packageId) : null) ?? "";
  if (!installFolder) {
    installFolder = pickModFolderName(readableName || cleanId, takenFolders);
    if (!installFolder) installFolder = cleanId;
  } else if (isNumericFolderName(installFolder) && readableName) {
    const nameIsFree = !takenFolders.some(
      (name) => name.toLowerCase() === readableName.toLowerCase()
    );
    if (nameIsFree) {
      try {
        await import_promises25.default.rename(
          import_node_path33.default.join(modsFolderPath, installFolder),
          import_node_path33.default.join(modsFolderPath, readableName)
        );
        onProgress({
          queueItemId,
          workshopId: cleanId,
          progress: 88,
          logLine: `Renamed mod folder ${installFolder} to ${readableName}`,
          level: "info"
        });
        installFolder = readableName;
      } catch {
      }
    }
  }
  onProgress({
    queueItemId,
    workshopId: cleanId,
    progress: 90,
    statusText: "Copying mod to RimWorld Mods folder...",
    logLine: `Copying ${expectedContentDir} -> ${import_node_path33.default.join(modsFolderPath, installFolder)}`,
    level: "info"
  });
  try {
    const { destDir, backedUpPath } = await installStagingModToModsFolder({
      stagingModDir: expectedContentDir,
      modsFolderPath,
      modId: installFolder,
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
    if (aboutInfo?.packageId) {
      try {
        const cfg2 = await readConfig();
        if (cfg2.autoProvisionInstances) {
          const paths = await resolveEffectivePaths(cfg2);
          if (paths.modsConfigPath) {
            const loadOrder = await writeModActiveToModsConfig(
              paths.modsConfigPath,
              aboutInfo.packageId,
              true
            );
            if (loadOrder.changed) {
              onProgress({
                queueItemId,
                workshopId: cleanId,
                progress: 99,
                logLine: `Added ${aboutInfo.packageId} to the load order (${loadOrder.path})`,
                level: "info"
              });
            }
          }
        }
      } catch (err) {
        onProgress({
          queueItemId,
          workshopId: cleanId,
          progress: 99,
          logLine: `Could not add ${aboutInfo.packageId} to the load order: ${err.message}`,
          level: "warn"
        });
      }
    }
    await resetStagingItem(stagingDir, expectedContentDir);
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

// electron/userDataMigration.ts
var import_promises26 = __toESM(require("node:fs/promises"), 1);
var import_node_path34 = __toESM(require("node:path"), 1);
function samePath2(a, b) {
  const left = import_node_path34.default.resolve(a);
  const right = import_node_path34.default.resolve(b);
  if (process.platform === "win32" || process.platform === "darwin") {
    return left.toLowerCase() === right.toLowerCase();
  }
  return left === right;
}
async function defaultExists(target) {
  try {
    await import_promises26.default.access(target);
    return true;
  } catch {
    return false;
  }
}
async function defaultCopy(from, to) {
  await import_promises26.default.cp(from, to, {
    recursive: true,
    force: false,
    errorOnExist: false,
    preserveTimestamps: true
  });
}
async function replaceTargetWithSource(from, to, deps) {
  const base = { from, to, removedSource: false };
  try {
    await deps.remove(to);
  } catch (err) {
    return {
      ...base,
      status: "failed",
      error: `Could not clear the newer settings folder: ${err.message}`
    };
  }
  try {
    await deps.rename(from, to);
    return { ...base, status: "moved", removedSource: true };
  } catch {
  }
  const staging = `${to}.migrating-${Date.now()}`;
  try {
    await deps.copy(from, staging);
    await deps.rename(staging, to);
  } catch (err) {
    await deps.remove(staging).catch(() => {
    });
    return { ...base, status: "failed", error: err.message };
  }
  let removedSource = false;
  try {
    await deps.remove(from);
    removedSource = true;
  } catch {
  }
  return { ...base, status: "copied", removedSource };
}
async function copyMissingEntries(from, to, deps) {
  const entries = await import_promises26.default.readdir(from, { withFileTypes: true });
  const created = [];
  try {
    for (const entry of entries) {
      const sourcePath = import_node_path34.default.join(from, entry.name);
      const targetPath = import_node_path34.default.join(to, entry.name);
      if (await deps.exists(targetPath)) continue;
      await deps.copy(sourcePath, targetPath);
      created.push(targetPath);
    }
  } catch (err) {
    for (const createdPath of created) {
      await deps.remove(createdPath).catch(() => {
      });
    }
    throw err;
  }
  return created.length;
}
async function migrateUserDataDir(from, to, deps = {}) {
  const exists = deps.exists ?? defaultExists;
  const rename = deps.rename ?? import_promises26.default.rename;
  const copy = deps.copy ?? defaultCopy;
  const remove = deps.remove ?? ((target) => import_promises26.default.rm(target, { recursive: true, force: true }));
  const base = { from, to, removedSource: false };
  if (samePath2(from, to)) {
    return { ...base, status: "same-path" };
  }
  if (!await exists(from)) {
    return { ...base, status: "no-source" };
  }
  if (await exists(to)) {
    const targetHasConfig = await exists(import_node_path34.default.join(to, "config.json"));
    const sourceHasConfig = await exists(import_node_path34.default.join(from, "config.json"));
    if (targetHasConfig && sourceHasConfig && deps.resolveConflict) {
      let choice = "skip";
      try {
        choice = await deps.resolveConflict({ from, to });
      } catch {
        choice = "skip";
      }
      if (choice === "source") {
        return replaceTargetWithSource(from, to, { rename, copy, remove });
      }
      if (choice === "target") {
        try {
          await remove(from);
          return { ...base, status: "kept-target", removedSource: true };
        } catch (err) {
          return {
            ...base,
            status: "kept-target",
            error: err.message
          };
        }
      }
    }
    if (targetHasConfig || !sourceHasConfig) {
      return { ...base, status: "target-exists" };
    }
    try {
      await copyMissingEntries(from, to, { exists, copy, remove });
      return { ...base, status: "merged" };
    } catch (err) {
      return { ...base, status: "failed", error: err.message };
    }
  }
  try {
    await rename(from, to);
    return { ...base, status: "moved", removedSource: true };
  } catch {
  }
  const staging = `${to}.migrating-${Date.now()}`;
  try {
    await copy(from, staging);
    await rename(staging, to);
  } catch (err) {
    await remove(staging).catch(() => {
    });
    return { ...base, status: "failed", error: err.message };
  }
  let removedSource = false;
  try {
    await remove(from);
    removedSource = true;
  } catch {
  }
  return { ...base, status: "copied", removedSource };
}

// electron/migrationPromptState.ts
var import_node_fs27 = __toESM(require("node:fs"), 1);
var import_node_path35 = __toESM(require("node:path"), 1);
var MAX_PROMPT_ATTEMPTS = 2;
function attemptsFrom(raw) {
  if (typeof raw !== "object" || raw === null) return 0;
  const value = raw.attempts;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}
function readPromptAttempts(file) {
  try {
    return attemptsFrom(JSON.parse(import_node_fs27.default.readFileSync(file, "utf8")));
  } catch {
    return 0;
  }
}
function recordPromptAttempt(file, attempts) {
  const previous = typeof attempts === "number" ? attempts : readPromptAttempts(file);
  const next = Math.max(0, Math.floor(previous)) + 1;
  try {
    import_node_fs27.default.mkdirSync(import_node_path35.default.dirname(file), { recursive: true });
    import_node_fs27.default.writeFileSync(file, JSON.stringify({ attempts: next }, null, 2) + "\n");
  } catch {
  }
  return next;
}
function clearPromptState(file) {
  try {
    import_node_fs27.default.rmSync(file, { force: true });
  } catch {
  }
}

// electron/unusedMods.ts
var import_node_fs28 = __toESM(require("node:fs"), 1);
var import_promises27 = __toESM(require("node:fs/promises"), 1);
var import_node_path36 = __toESM(require("node:path"), 1);
var import_electron6 = require("electron");
async function resolveGameModsFolder() {
  const cfg = await readConfig();
  const paths = await detectRimWorldPaths({
    modsFolderPath: cfg.modsFolderPath
  }).catch(() => null);
  const folder = paths?.gameFolder ? import_node_path36.default.join(paths.gameFolder, "Mods") : cfg.modsFolderPath;
  if (folder && import_node_fs28.default.existsSync(folder)) return folder;
  throw new Error(
    "RimWorld was not found, so there is no game Mods folder to clean up. Set it in Settings first."
  );
}
async function collectUsedPackageIds() {
  const cfg = await readConfig();
  const used = /* @__PURE__ */ new Set();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder).catch(
    () => []
  );
  for (const instance of instances) {
    for (const id of await collectPackageIdsFromModsFolder(
      instance.modsFolderPath
    )) {
      used.add(id.trim().toLowerCase());
    }
  }
  return used;
}
function normalize(value) {
  return value.trim().replace(/\\/g, "/").toLowerCase();
}
async function listUnusedGameMods() {
  const gameModsFolder = await resolveGameModsFolder();
  const used = await collectUsedPackageIds();
  let entries;
  try {
    entries = await import_promises27.default.readdir(gameModsFolder, { withFileTypes: true });
  } catch {
    return { gameModsFolder, mods: [], keptCount: 0 };
  }
  const mods = [];
  let keptCount = 0;
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const dir = import_node_path36.default.join(gameModsFolder, entry.name);
    if (!import_node_fs28.default.existsSync(import_node_path36.default.join(dir, "About", "About.xml"))) continue;
    const about = await readModAboutXml(dir, entry.name);
    const packageId = (about?.packageId ?? "").trim().toLowerCase();
    if (!packageId || packageId.startsWith("ludeon.")) {
      keptCount += 1;
      continue;
    }
    if (used.has(packageId)) {
      keptCount += 1;
      continue;
    }
    mods.push({
      folder: entry.name,
      path: dir,
      packageId,
      name: about?.name || entry.name
    });
  }
  mods.sort((a, b) => a.name.localeCompare(b.name));
  return { gameModsFolder, mods, keptCount };
}
async function removeUnusedGameMods(paths) {
  const scan = await listUnusedGameMods();
  const allowed = new Map(scan.mods.map((mod) => [normalize(mod.path), mod]));
  const trashFolder = import_node_path36.default.join(
    import_electron6.app.getPath("userData"),
    "removed-mods",
    (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")
  );
  const moved = [];
  const failed = [];
  for (const raw of paths) {
    const target = import_node_path36.default.resolve(String(raw));
    const match = allowed.get(normalize(target));
    if (!match) {
      failed.push({
        path: target,
        error: "Still used by an instance (or not a mod folder), so it was kept."
      });
      continue;
    }
    try {
      await import_promises27.default.mkdir(trashFolder, { recursive: true });
      await import_promises27.default.rename(target, import_node_path36.default.join(trashFolder, match.folder));
      moved.push(match);
    } catch (err) {
      failed.push({ path: target, error: err.message });
    }
  }
  return { gameModsFolder: scan.gameModsFolder, trashFolder, moved, failed };
}

// electron/sorterImport.ts
var import_node_fs29 = __toESM(require("node:fs"), 1);
var import_promises28 = __toESM(require("node:fs/promises"), 1);
var import_node_path37 = __toESM(require("node:path"), 1);
function countFolders(dir) {
  try {
    return import_node_fs29.default.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).length;
  } catch {
    return 0;
  }
}
function isDirectory4(target) {
  try {
    return import_node_fs29.default.statSync(target).isDirectory();
  } catch {
    return false;
  }
}
function normalizePath(value) {
  return value.trim().replace(/\\/g, "/").toLowerCase();
}
function isInside(parent, child) {
  const base = normalizePath(parent).replace(/\/+$/, "");
  const target = normalizePath(child);
  return target === base || target.startsWith(`${base}/`);
}
async function loadOwnInstances() {
  try {
    const cfg = await readConfig();
    return await loadInstancesFromFolder(cfg.instancesFolder);
  } catch {
    return [];
  }
}
async function detectSorterImport(ownInstances) {
  const [rimsort, rimpy, own, cfg] = await Promise.all([
    readRimSortInstancesSnapshot(),
    detectRimPy(),
    ownInstances ?? loadOwnInstances(),
    readConfig()
  ]);
  const gameSaveDataFolder = cfg.modsConfigPath ? import_node_path37.default.dirname(import_node_path37.default.dirname(cfg.modsConfigPath)) : getDefaultRimWorldSaveDataDir();
  const candidates = [];
  const oldInstances = [];
  const offeredPaths = /* @__PURE__ */ new Set();
  let alreadyImported = 0;
  for (const entry of rimsort?.instances ?? []) {
    const modsFolder = resolveRimSortModsFolder(entry.localFolder);
    if (!modsFolder || !isDirectory4(modsFolder)) continue;
    const instanceRoot = import_node_path37.default.dirname(modsFolder);
    const user = own.find(
      (instance) => isInside(instanceRoot, instance.modsFolderPath)
    );
    oldInstances.push({
      name: entry.name,
      path: instanceRoot,
      inUseBy: user?.name
    });
    const owned = own.some(
      (instance) => isInside(cfg.instancesFolder, instance.modsFolderPath) && (normalizePath(instance.modsFolderPath) === normalizePath(modsFolder) || instance.name.trim().toLowerCase() === entry.name.trim().toLowerCase())
    );
    if (owned) {
      alreadyImported += 1;
      continue;
    }
    const recordedSaveData = entry.saveDataFolder;
    const saveDataFolder = recordedSaveData && isDirectory4(recordedSaveData) ? recordedSaveData : gameSaveDataFolder;
    const configFolder = isDirectory4(import_node_path37.default.join(saveDataFolder, "Config")) ? import_node_path37.default.join(saveDataFolder, "Config") : entry.configFolder;
    offeredPaths.add(normalizePath(modsFolder));
    candidates.push({
      id: entry.name,
      name: entry.name,
      modsFolder,
      instanceRoot,
      saveDataFolder,
      configFolder,
      modCount: countFolders(modsFolder),
      hasSaves: isDirectory4(import_node_path37.default.join(saveDataFolder, "Saves")),
      hasScenarios: isDirectory4(import_node_path37.default.join(saveDataFolder, "Scenarios")),
      hasConfig: isDirectory4(configFolder)
    });
  }
  const rimpyFolders = rimpy.present ? await readRimPyFolders(rimpy.dataDir).catch(() => ({
    local: "",
    config: "",
    game: ""
  })) : { local: "", config: "", game: "" };
  const rimpyModsFolder = [rimpyFolders.local, cfg.modsFolderPath].find(
    (candidate) => candidate && isDirectory4(candidate)
  ) ?? "";
  if (rimpy.present && rimpyModsFolder) {
    const modsFolder = rimpyModsFolder;
    const modCount = countFolders(modsFolder);
    const samePath3 = offeredPaths.has(normalizePath(modsFolder));
    const alreadyOwned = own.some(
      (instance) => isInside(cfg.instancesFolder, instance.modsFolderPath) && normalizePath(instance.modsFolderPath) === normalizePath(modsFolder)
    );
    if (modCount > 0 && !samePath3 && !alreadyOwned) {
      const instanceRoot = import_node_path37.default.dirname(modsFolder);
      const rimPyConfigFolder = rimpyFolders.config;
      const configFolder = rimPyConfigFolder ? import_node_path37.default.basename(rimPyConfigFolder).toLowerCase() === "config" ? rimPyConfigFolder : import_node_path37.default.join(rimPyConfigFolder, "Config") : cfg.modsConfigPath ? import_node_path37.default.dirname(cfg.modsConfigPath) : "";
      const saveDataFolder = configFolder ? import_node_path37.default.dirname(configFolder) : instanceRoot;
      candidates.push({
        id: "RimPy game install",
        name: "RimPy \u2014 the game\u2019s own Mods folder",
        modsFolder,
        instanceRoot,
        saveDataFolder,
        configFolder,
        modCount,
        hasSaves: isDirectory4(import_node_path37.default.join(saveDataFolder, "Saves")),
        hasScenarios: isDirectory4(import_node_path37.default.join(saveDataFolder, "Scenarios")),
        hasConfig: Boolean(configFolder) && isDirectory4(configFolder)
      });
    }
  }
  return {
    rimSortPresent: Boolean(rimsort),
    rimPyPresent: rimpy.present,
    candidates,
    alreadyImported,
    oldInstances,
    rimPyNote: "RimPy keeps no instance folders of its own \u2014 it edits the game\u2019s Mods folder directly, so there is nothing of RimPy\u2019s to remove."
  };
}
async function importSorterSetup(names, onProgress) {
  const detection = await detectSorterImport();
  const wanted = new Set(names);
  const chosen = detection.candidates.filter((c) => wanted.has(c.id));
  const imported = [];
  const failed = [];
  for (const [index, candidate] of chosen.entries()) {
    const report = (done, total, current) => {
      const within = total > 0 ? done / total : 0;
      onProgress?.({
        percent: Math.round((index + within) / chosen.length * 100),
        label: done > 0 && total > 0 ? `Copying ${candidate.name}: ${current} (${done}/${total} mods)` : `Preparing ${candidate.name} (${index + 1}/${chosen.length})\u2026`
      });
    };
    try {
      report(0, 0, "");
      const result = await provisionInstance(
        {
          name: candidate.name,
          sourceModsFolder: candidate.modsFolder,
          copySourceMods: true,
          backend: "standalone",
          setActive: false
        },
        { onCopyProgress: report }
      );
      const targetSaveData = import_node_path37.default.dirname(result.savesDir);
      if (isDirectory4(candidate.saveDataFolder)) {
        await copyDirectoryContents(candidate.saveDataFolder, targetSaveData);
      }
      const targetConfig = import_node_path37.default.join(targetSaveData, "Config");
      if (isDirectory4(candidate.configFolder) && !import_node_fs29.default.existsSync(import_node_path37.default.join(targetConfig, "ModsConfig.xml"))) {
        await copyDirectoryContents(candidate.configFolder, targetConfig);
      }
      const extras = [
        {
          src: import_node_path37.default.join(candidate.instanceRoot, "Saves"),
          dest: import_node_path37.default.join(targetSaveData, "Saves")
        },
        {
          src: import_node_path37.default.join(candidate.instanceRoot, "Scenarios"),
          dest: import_node_path37.default.join(targetSaveData, "Scenarios")
        },
        {
          src: import_node_path37.default.join(candidate.instanceRoot, "Config"),
          dest: targetConfig
        }
      ];
      for (const extra of extras) {
        if (!isDirectory4(extra.src)) continue;
        await copyMissingDirectoryContents(extra.src, extra.dest);
      }
      const cfg = await readConfig();
      const all = await loadInstancesFromFolder(cfg.instancesFolder);
      const pointer = all.find(
        (instance) => instance.id !== result.instance.id && instance.name.trim().toLowerCase() === candidate.name.trim().toLowerCase() && !isInside(cfg.instancesFolder, instance.modsFolderPath)
      );
      let importedId = result.instance.id;
      if (pointer) {
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const next = all.filter((instance) => instance.id !== result.instance.id).map(
          (instance) => instance.id === pointer.id ? {
            ...instance,
            modsFolderPath: result.instance.modsFolderPath,
            modsConfigPath: result.instance.modsConfigPath,
            updatedAt: now
          } : instance
        );
        await saveInstancesToFolder(cfg.instancesFolder, next);
        if (cfg.activeInstanceId === result.instance.id) {
          await writeConfig({ ...cfg, activeInstanceId: pointer.id });
        }
        importedId = pointer.id;
      }
      imported.push({
        name: candidate.name,
        mods: candidate.modCount,
        instanceId: importedId
      });
    } catch (err) {
      failed.push({
        name: candidate.name,
        mods: 0,
        error: err.message
      });
    }
  }
  return { imported, failed };
}
async function deleteSorterInstances(paths) {
  const dataDir = getRimSortDataDir();
  const deleted = [];
  const failed = [];
  const own = await loadOwnInstances();
  for (const raw of paths) {
    const target = import_node_path37.default.resolve(String(raw));
    if (!isRimSortInstanceFolder(dataDir, target)) {
      failed.push({
        path: target,
        error: "Not a RimSort instance folder, so it was left alone."
      });
      continue;
    }
    const user = own.find((instance) => isInside(target, instance.modsFolderPath));
    if (user) {
      failed.push({
        path: target,
        error: `RIMU instance "${user.name}" still points at this folder, so it was left alone. Import that setup first.`
      });
      continue;
    }
    try {
      await import_promises28.default.rm(target, { recursive: true, force: true });
      deleted.push(target);
    } catch (err) {
      failed.push({ path: target, error: err.message });
    }
  }
  return { deleted, failed };
}

// electron/modpackFiles.ts
var import_electron7 = require("electron");
var import_node_fs30 = __toESM(require("node:fs"), 1);
var import_promises29 = __toESM(require("node:fs/promises"), 1);
var import_node_path38 = __toESM(require("node:path"), 1);

// electron/modpack.ts
var MODPACK_SCHEMA = "rimu.modpack/1";
var MODPACK_EXTENSION = ".rimu-modpack";
var MAX_MODPACK_MODS = 1e3;
var MAX_NAME = 120;
var MAX_DESCRIPTION = 8e3;
var MAX_VERSION = 32;
var PACKAGE_ID_PATTERN = /^[a-z0-9._-]+$/i;
var WORKSHOP_ID_PATTERN = /^\d{5,12}$/;
function normalizeLoadOrder(order) {
  const seen = /* @__PURE__ */ new Set();
  const result = [];
  for (const raw of order) {
    const id = String(raw ?? "").trim().toLowerCase();
    if (!id || !PACKAGE_ID_PATTERN.test(id) || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  const coreIndex = result.indexOf("ludeon.rimworld");
  if (coreIndex > 0) {
    result.splice(coreIndex, 1);
    result.unshift("ludeon.rimworld");
  }
  return result;
}
function gameLineOf(version) {
  const match = String(version ?? "").match(/(\d+)\.(\d+)/);
  return match ? `${match[1]}.${match[2]}` : "";
}
function modpackFileName(name, version) {
  const base = name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
  const suffix = version.trim() ? `-${version.trim().replace(/[^0-9A-Za-z._-]/g, "")}` : "";
  return `${base || "modpack"}${suffix}${MODPACK_EXTENSION}`;
}
function buildModpack(input) {
  const now = input.now ?? /* @__PURE__ */ new Date();
  const stamp = now.toISOString();
  const mods = input.mods.map((mod) => ({
    workshopId: String(mod.workshopId ?? "").trim(),
    packageId: String(mod.packageId ?? "").trim().toLowerCase(),
    name: String(mod.name ?? "").trim().slice(0, MAX_NAME)
  })).filter((mod) => PACKAGE_ID_PATTERN.test(mod.packageId)).slice(0, MAX_MODPACK_MODS);
  const name = input.name.trim().slice(0, MAX_NAME) || "Modpack";
  return {
    schema: MODPACK_SCHEMA,
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "modpack",
    name,
    version: (input.version ?? "").trim().slice(0, MAX_VERSION),
    gameVersion: (input.gameVersion ?? "").trim().slice(0, MAX_VERSION),
    description: (input.description ?? "").slice(0, MAX_DESCRIPTION),
    author: (input.author ?? "").trim().slice(0, MAX_NAME),
    mods,
    loadOrder: normalizeLoadOrder(input.loadOrder),
    createdAt: stamp,
    updatedAt: stamp
  };
}
function serializeModpack(pack) {
  return `${JSON.stringify(pack, null, 2)}
`;
}
function asText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function parseModpack(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("That file is not a RIMU modpack (it is not valid JSON).");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("That file is not a RIMU modpack.");
  }
  const doc = raw;
  const schema = asText(doc.schema, 64).toLowerCase();
  if (!schema) {
    throw new Error(
      'That file is not a RIMU modpack (it has no "schema" field).'
    );
  }
  if (schema !== MODPACK_SCHEMA) {
    throw new Error(
      `This modpack uses "${schema}", which this version of RIMU does not understand. Update RIMU and try again.`
    );
  }
  const name = asText(doc.name, MAX_NAME);
  if (!name) throw new Error("The modpack has no name.");
  const mods = [];
  const seen = /* @__PURE__ */ new Set();
  for (const entry of Array.isArray(doc.mods) ? doc.mods : []) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry;
    const packageId = asText(item.packageId, 200).toLowerCase();
    if (!packageId || !PACKAGE_ID_PATTERN.test(packageId)) continue;
    if (seen.has(packageId)) continue;
    seen.add(packageId);
    const workshopId = asText(item.workshopId, 12);
    mods.push({
      workshopId: WORKSHOP_ID_PATTERN.test(workshopId) ? workshopId : "",
      packageId,
      name: asText(item.name, MAX_NAME)
    });
    if (mods.length >= MAX_MODPACK_MODS) break;
  }
  if (mods.length === 0) {
    throw new Error("The modpack does not list any usable mods.");
  }
  return {
    schema: MODPACK_SCHEMA,
    id: asText(doc.id, 60) || "modpack",
    name,
    version: asText(doc.version, MAX_VERSION),
    gameVersion: asText(doc.gameVersion, MAX_VERSION),
    description: typeof doc.description === "string" ? doc.description.slice(0, MAX_DESCRIPTION) : "",
    author: asText(doc.author, MAX_NAME),
    mods,
    loadOrder: normalizeLoadOrder(
      Array.isArray(doc.loadOrder) ? doc.loadOrder.filter((item) => typeof item === "string") : []
    ),
    createdAt: asText(doc.createdAt, 40),
    updatedAt: asText(doc.updatedAt, 40)
  };
}
function orderForInstalled(loadOrder, installedPackageIds) {
  const installed = new Set(
    installedPackageIds.map((id) => id.trim().toLowerCase()).filter(Boolean)
  );
  const ordered = normalizeLoadOrder(loadOrder).filter((id) => installed.has(id));
  const extra = [...installed].filter((id) => !ordered.includes(id)).sort((a, b) => a.localeCompare(b));
  return normalizeLoadOrder([...ordered, ...extra]);
}

// src/utils/modpackCopyCompat.ts
function parseLine(raw) {
  const match = /(\d{1,2})\.(\d{1,2})/.exec(raw ?? "");
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  return { major, minor, key: major * 1e3 + minor, short: `${major}.${minor}` };
}
function isToleratedStepBack(from, to) {
  return from.short === "1.6" && to.short === "1.7";
}
function newestDeclaredLine(versions) {
  const parsed = (versions ?? []).map(parseLine).filter((line) => line !== null);
  if (parsed.length === 0) return "";
  return parsed.reduce((best, line) => line.key > best.key ? line : best).short;
}
function copyVerdict(declaredVersions, targetLine) {
  const target = parseLine(targetLine);
  if (!target) return "ok";
  const parsed = (declaredVersions ?? []).map(parseLine).filter((line) => line !== null);
  if (parsed.length === 0) return "ok";
  const newest = parsed.reduce(
    (best, line) => line.key > best.key ? line : best
  );
  if (newest.key === target.key) return "ok";
  if (newest.key > target.key) return "newer";
  if (isToleratedStepBack(newest, target)) return "ok";
  return "out-of-date";
}
function copyAction(sourceFound, verdict) {
  if (!sourceFound || verdict === "missing" || verdict === "newer") {
    return "download";
  }
  return verdict === "ok" ? "copy" : "hold";
}

// electron/modpackFiles.ts
async function exportInstanceModpack(instanceId) {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const instance = instances.find((item) => item.id === instanceId);
  if (!instance) return { ok: false, error: "Instance not found." };
  let scanned;
  try {
    scanned = await scanModsFolder(
      instance.modsFolderPath,
      instance.modsConfigPath
    );
  } catch (err) {
    return {
      ok: false,
      error: `Could not read this instance's Mods folder: ${err.message}`
    };
  }
  const mods = scanned.filter((mod) => !mod.isDlc && !mod.folder.startsWith(".")).map((mod) => ({
    workshopId: mod.workshopId ?? "",
    packageId: mod.packageId,
    name: mod.name
  }));
  if (mods.length === 0) {
    return {
      ok: false,
      error: "This instance has no mods to export yet. Download or copy mods into it first."
    };
  }
  let loadOrder = [];
  let gameVersion = "";
  if (instance.modsConfigPath && import_node_fs30.default.existsSync(instance.modsConfigPath)) {
    try {
      const xml = await import_promises29.default.readFile(instance.modsConfigPath, "utf-8");
      loadOrder = listActiveModIds(xml);
      gameVersion = xml.match(/<version>([^<]+)<\/version>/i)?.[1]?.trim() ?? "";
    } catch {
    }
  }
  if (loadOrder.length === 0) {
    loadOrder = scanned.filter((mod) => mod.enabled).map((mod) => mod.packageId);
  }
  const pack = buildModpack({
    name: instance.name,
    gameVersion,
    description: instance.description,
    mods,
    loadOrder
  });
  const target = await import_electron7.dialog.showSaveDialog({
    title: "Export modpack",
    defaultPath: import_node_path38.default.join(
      import_electron7.app.getPath("documents"),
      modpackFileName(instance.name, "")
    ),
    filters: [
      { name: "RIMU modpack", extensions: [MODPACK_EXTENSION.slice(1)] },
      { name: "JSON", extensions: ["json"] }
    ]
  });
  if (target.canceled || !target.filePath) return { ok: false, canceled: true };
  try {
    await import_promises29.default.writeFile(target.filePath, serializeModpack(pack), "utf-8");
  } catch (err) {
    return { ok: false, error: err.message };
  }
  return { ok: true, path: target.filePath, mods: pack.mods.length };
}
async function pickModpackFile() {
  const picked = await import_electron7.dialog.showOpenDialog({
    title: "Open modpack",
    properties: ["openFile"],
    filters: [
      { name: "RIMU modpack", extensions: [MODPACK_EXTENSION.slice(1)] },
      { name: "JSON", extensions: ["json"] }
    ]
  });
  const filePath = picked.filePaths[0];
  if (picked.canceled || !filePath) return { ok: false, canceled: true };
  try {
    const text = await import_promises29.default.readFile(filePath, "utf-8");
    return { ok: true, path: filePath, pack: parseModpack(text) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
async function findCopySource(folder, mod) {
  const byWorkshop = await findInstalledWorkshopMod(
    folder,
    mod.workshopId
  ).catch(() => null);
  if (byWorkshop) return { folder: byWorkshop.folder };
  if (!mod.packageId) return null;
  const byPackage = await findModFolderByPackageId(
    folder,
    mod.packageId
  ).catch(() => null);
  return byPackage ? { folder: byPackage } : null;
}
async function copyHeldBackMods(params) {
  const cfg = await readConfig();
  const instances = await loadInstancesFromFolder(cfg.instancesFolder);
  const instance = instances.find((item) => item.id === params.instanceId);
  if (!instance) {
    throw new Error("That instance no longer exists.");
  }
  const sourceFolder = params.sourceFolder.trim();
  const failed = [];
  let copied = 0;
  for (const rawFolder of params.folders) {
    const folder = String(rawFolder).trim();
    const from = isConfinedChild(sourceFolder, folder);
    if (!from || !import_node_fs30.default.existsSync(from)) {
      failed.push({ folder, error: "No longer present in that folder." });
      continue;
    }
    try {
      await import_promises29.default.cp(from, import_node_path38.default.join(instance.modsFolderPath, folder), {
        recursive: true,
        force: false,
        errorOnExist: false
      });
      copied += 1;
      const about = await readModAboutXml(
        import_node_path38.default.join(instance.modsFolderPath, folder),
        folder
      ).catch(() => null);
      if (about?.packageId && instance.modsConfigPath) {
        await writeModActiveToModsConfig(
          instance.modsConfigPath,
          about.packageId,
          true
        ).catch(() => {
        });
      }
    } catch (err) {
      failed.push({ folder, error: err.message });
    }
  }
  return { copied, failed };
}
async function installModpack(params) {
  const { importId, filePath, isCancelled, onProgress } = params;
  const copyFrom = params.copyFromModsFolder?.trim() || "";
  let pack;
  try {
    pack = parseModpack(await import_promises29.default.readFile(filePath, "utf-8"));
  } catch (err) {
    return { ok: false, error: err.message };
  }
  onProgress({
    importId,
    phase: "preparing",
    index: 0,
    total: pack.mods.length,
    percent: 0,
    log: `Creating instance "${pack.name}"...`
  });
  const gameLine = gameLineOf(pack.gameVersion);
  const instanceName = `${pack.name}${pack.version ? ` v${pack.version}` : ""}`.slice(
    0,
    120
  );
  let warning;
  let importedSetupName;
  if (params.importCurrentSetup) {
    const cfg = await readConfig();
    if (!cfg.instanceMode && cfg.modsFolderPath) {
      let currentModFolders = 0;
      try {
        currentModFolders = (await import_promises29.default.readdir(cfg.modsFolderPath, { withFileTypes: true })).filter((entry) => entry.isDirectory()).length;
      } catch {
        currentModFolders = 0;
      }
      if (currentModFolders > 0) {
        onProgress({
          importId,
          phase: "preparing",
          index: 0,
          total: pack.mods.length,
          percent: 0,
          log: "Copying your current mods into their own instance..."
        });
        try {
          const migrated = await migrateSingleInstallToInstance({
            name: "My current mods",
            backend: "standalone"
          });
          importedSetupName = migrated.instance.name;
        } catch (err) {
          warning = `Your current mods could not be copied into an instance (${err.message}). They are still in ${cfg.modsFolderPath}.`;
        }
      }
    }
  }
  let provisioned;
  try {
    provisioned = await provisionInstance({
      name: instanceName,
      description: pack.description || `Modpack${gameLine ? ` for RimWorld ${gameLine}` : ""}${pack.author ? ` by ${pack.author}` : ""}`,
      copySourceMods: false,
      backend: "standalone",
      setActive: true,
      activateInstanceMode: true
    });
  } catch (err) {
    return { ok: false, error: err.message };
  }
  const downloadList = pack.mods.filter((mod) => Boolean(mod.workshopId));
  const failed = [];
  const outOfDate = [];
  let installed = 0;
  let skipped = 0;
  let copied = 0;
  let cancelled = false;
  for (const [index, mod] of downloadList.entries()) {
    if (isCancelled()) {
      cancelled = true;
      break;
    }
    const label = mod.name || mod.packageId;
    onProgress({
      importId,
      phase: "downloading",
      index: index + 1,
      total: downloadList.length,
      percent: Math.round(index / downloadList.length * 100),
      modName: label,
      log: `Downloading ${label} (${mod.workshopId})...`
    });
    const alreadyThere = await findInstalledWorkshopMod(
      provisioned.modsDir,
      mod.workshopId
    ).catch(() => null);
    if (alreadyThere) {
      skipped += 1;
      continue;
    }
    const source = copyFrom ? await findCopySource(copyFrom, mod) : null;
    const sourceAbout = source ? await readModAboutXml(
      import_node_path38.default.join(copyFrom, source.folder),
      source.folder
    ).catch(() => null) : null;
    const verdict = source ? copyVerdict(sourceAbout?.supportedVersions ?? [], pack.gameVersion) : "missing";
    const action = copyAction(Boolean(source), verdict);
    const reportCopyLog = (log) => onProgress({
      importId,
      phase: "downloading",
      index: index + 1,
      total: downloadList.length,
      percent: Math.round(index / downloadList.length * 100),
      modName: label,
      log
    });
    if (action === "hold" && source) {
      outOfDate.push({
        name: label,
        folder: source.folder,
        packageId: mod.packageId ?? "",
        declared: newestDeclaredLine(sourceAbout?.supportedVersions ?? [])
      });
      reportCopyLog(
        `${label} is out of date for this pack, so it is set aside until the end.`
      );
      continue;
    }
    if (action === "copy" && source) {
      try {
        await import_promises29.default.cp(
          import_node_path38.default.join(copyFrom, source.folder),
          import_node_path38.default.join(provisioned.modsDir, source.folder),
          { recursive: true, force: false, errorOnExist: false }
        );
        copied += 1;
        reportCopyLog(`Copied ${label} from ${copyFrom} (no download needed).`);
        continue;
      } catch {
      }
    } else if (verdict === "newer") {
      reportCopyLog(
        `${label} in ${copyFrom} is built for a newer RimWorld version, so a fresh copy is downloaded.`
      );
    }
    const result = await downloadWorkshopModWithSteamCmd({
      queueItemId: `modpack-${importId}-${mod.workshopId}`,
      workshopId: mod.workshopId,
      targetFolder: provisioned.modsDir,
      backupUpdatedMods: false,
      onProgress: () => {
      }
    }).catch((err) => ({
      ok: false,
      workshopId: mod.workshopId,
      error: err.message
    }));
    if (result.ok) {
      installed += 1;
    } else {
      failed.push({ name: label, error: result.error ?? "Download failed." });
    }
  }
  onProgress({
    importId,
    phase: "finishing",
    index: downloadList.length,
    total: downloadList.length,
    percent: 100,
    log: "Writing the load order..."
  });
  try {
    const scanned = await scanModsFolder(
      provisioned.modsDir,
      provisioned.modsConfigPath
    );
    const installedIds = scanned.filter((mod) => !mod.isDlc).map((mod) => mod.packageId);
    const order = orderForInstalled(
      pack.loadOrder.length > 0 ? pack.loadOrder : pack.mods.map((mod) => mod.packageId),
      installedIds
    );
    const xml = buildModsConfigXml({
      version: provisioned.rimWorldVersion,
      packageIds: order
    });
    await import_promises29.default.writeFile(provisioned.modsConfigPath, xml, "utf-8");
  } catch (err) {
    return {
      ok: false,
      instanceId: provisioned.instance.id,
      error: `Mods were downloaded, but the load order could not be written: ${err.message}`
    };
  }
  return {
    ok: true,
    instanceId: provisioned.instance.id,
    instanceName: provisioned.instance.name,
    installed,
    skipped,
    copied,
    outOfDate,
    failed,
    cancelled,
    warning,
    importedSetupName
  };
}

// electron/sandbox.ts
var SANDBOX_ENV_VAR = "RIMU_SANDBOX";
function isSandboxMode(env = process.env, packaged = false) {
  return !packaged && env[SANDBOX_ENV_VAR] === "1";
}
var READ_ONLY_CHANNELS = /* @__PURE__ */ new Set([
  "config:get",
  "app:getVersion",
  "app:checkUpdate",
  "app:legacyMigration",
  "app:sorterImportDetect",
  "app:countModsInFolder",
  "app:checkRimWorldExePath",
  // Read-only game detection (Steam files plus registry/GOG probes).
  "app:detectGameInstall",
  "app:gameVersion",
  "workshop:planCollection",
  "settings:conflict",
  "mods:scan",
  // Measures folder sizes on disk; writes nothing.
  "mods:folderSizes",
  "mods:activeModIds",
  "mods:parseAbout",
  "mods:sortLoadOrder",
  "instances:list",
  "instances:listMods",
  "instances:scenariosRestored",
  "rimsort:detect",
  "rimpy:detect",
  "steam:status",
  "steamcmd:status",
  "fcp:getRepos",
  "fcp:checkUpdates",
  "escp:getRepos",
  "escp:checkUpdates",
  "github:listMods",
  "github:lookupRepo",
  "workshop:fetchDetails",
  // Reads Steam's published-file metadata only; writes nothing locally.
  "workshop:checkUpdates",
  "clipboard:writeText",
  "logs:readGameLog",
  "fs:browse",
  "localMods:pickArchive",
  "dialog:selectDirectory",
  "dialog:selectRimWorldExe",
  "dialog:selectSteamCmdFile"
]);
function isReadOnlyChannel(channel) {
  return READ_ONLY_CHANNELS.has(channel);
}
function sandboxRefusal(channel) {
  return {
    ok: false,
    sandbox: true,
    cancelled: true,
    error: `Sandbox mode: ${channel} would have changed files. Nothing was applied.`
  };
}

// electron/rimsortSortConfig.ts
var import_node_fs31 = __toESM(require("node:fs"), 1);
var import_promises30 = __toESM(require("node:fs/promises"), 1);
var import_node_path39 = __toESM(require("node:path"), 1);

// data/communityRules.json
var communityRules_default = {
  timestamp: 1789239946,
  rules: {
    "3tes.cgtwaa": {
      loadAfter: {
        "gt.sam.glittertech": {
          name: [
            "Glitter Tech"
          ]
        }
      }
    },
    "MOFSLBLECN209.rimfacehforhfacialhstuffh1v0": {
      loadBefore: {
        "killface.facialstuff.patchprepc": {
          name: [
            "Facial Stuff PrepC Patch"
          ]
        }
      },
      loadAfter: {
        "aelanna.eccentricextras.angelhairs": {
          name: [
            "Eccentric Extras - Angel Hairs"
          ]
        },
        "ameiro.animehairs": {
          name: [
            "Ameiro anime hairs"
          ]
        },
        "automatic.gradienthair": {
          name: [
            "Gradient Hair"
          ]
        },
        "cp.chicken.mitchell.hairstyles": {
          name: [
            "[CP] Chicken Mitchell - Hairstyles"
          ]
        },
        "dzw.rimhairstylesmerged": {
          name: [
            "RimHair Styles Merged"
          ]
        },
        "edb.preparecarefully": {
          name: [
            "EdB Prepare Carefully",
            "EdBPrepareCarefully_TH"
          ]
        },
        "edge.varietyhair": {
          name: [
            "Variety Hair 1.0+"
          ]
        },
        "gloomy.gloomyhairmk2": {
          name: [
            "Gloomy Hair mk2"
          ]
        },
        "gwhair.noface": {
          name: [
            "Gw hair mod [hair only]"
          ]
        },
        "killface.facialstuff": {
          name: [
            "Facial Stuff 1.1"
          ]
        },
        "lat.veehair": {
          name: [
            "Vee Hairs"
          ]
        },
        "lingluo.lovelyhairstyle": {
          name: [
            ""
          ]
        },
        "mengde.fe3h.ashenwolveshair": {
          name: [
            "FE3H Ashen Wolves Hair"
          ]
        },
        "mengde.fe3h.blackeagleshair": {
          name: [
            "FE3H Black Eagles Hair"
          ]
        },
        "mengde.fe3h.bluelionshair": {
          name: [
            "FE3H Blue Lions Hair"
          ]
        },
        "mengde.fe3h.goldendeerhair": {
          name: [
            "FE3H Golden Deer Hair"
          ]
        },
        "mengde.fe3h.mischair": {
          name: [
            "FE3H Misc Hair"
          ]
        },
        "nackbladinc.rimhair": {
          name: [
            "Nackblad Inc Rimhair"
          ]
        },
        "orion.xevarimhair": {
          name: [
            "Xeva's Rimhair"
          ]
        },
        "rimsenal.hair": {
          name: [
            "Rimsenal - Hair pack"
          ]
        },
        "riprusse.manhair": {
          name: [
            "Manly Hairstyles"
          ]
        },
        "rooboid.accessoryhair": {
          name: [
            "Roo's Accessory Hairstyles"
          ]
        },
        "rooboid.dreadlockhair": {
          name: [
            "Roo's Dreadlock Hairstyles"
          ]
        },
        "rooboid.glasseshair": {
          name: [
            "Roo's Glasses Hairstyles"
          ]
        },
        "showhair.kv.rw": {
          name: [
            "[KV] Show Hair With Hats or Hide All Hats"
          ]
        },
        "spoonshortage.spoonshairmod": {
          name: [
            "Spoons Hair Mod"
          ]
        },
        "thundercraft.lessdefaulthair": {
          name: [
            "Less Default Hair"
          ]
        },
        "vanillaexpanded.vhe": {
          name: [
            "Vanilla Hair Expanded"
          ]
        },
        "vanya.agent.lolidrophairshop": {
          name: [
            "Lolidrop's hairshop"
          ]
        },
        "won.hair": {
          name: [
            "Won hair_men"
          ]
        },
        "won2.hair": {
          name: [
            "Won hair_women "
          ]
        }
      }
    },
    "aaaaa.moretradeshipsdoublepop": {
      loadAfter: {
        "versengt.moretradeships": {
          name: [
            "More Trade Ships"
          ]
        }
      }
    },
    "aalnius.graddonfix": {
      loadBefore: {
        "vanillaexpanded.vtexgr": {
          name: [
            "Vanilla Textures Expanded - Genetic Rim"
          ]
        }
      },
      loadAfter: {
        "sarg.alphaanimals": {
          name: [
            "Alpha Animals"
          ]
        },
        "sarg.geneticrim": {
          name: [
            "Genetic Rim"
          ]
        },
        "sarg.geneticrimalphaanimals": {
          name: [
            "GeneticRim Alpha Animals Patch"
          ]
        },
        "sarg.geneticrimmegafauna": {
          name: [
            "GeneticRim Megafauna Patch"
          ]
        },
        "sarg.geneticrimrimbees": {
          name: [
            "RimBees - Genetic Rim Patch"
          ]
        }
      }
    },
    "abraxas.mserevived": {
      loadAfter: {
        "rah.rbse": {
          name: [
            "Rah's Bionics and Surgery Expansion"
          ]
        },
        "ykara.epoe": {
          name: [
            "Expanded Prosthetics and Organ Engineering"
          ]
        }
      }
    },
    "abraxas.rimflix.ramina": {
      loadAfter: {
        "jelly.rimflix": {
          comment: [
            "Works with jelly.rimflix but mod wants aznpluky's version. Still works either way. Still has to load after RimFlix, regardless of publisher."
          ],
          name: [
            "RimFlix"
          ]
        }
      }
    },
    "adjustabletradeships.kv.rw": {
      loadAfter: {
        "pinochemicali.moretradeships": {
          name: [
            "More Trade Ships"
          ]
        }
      }
    },
    "aelanna.betterpyromania": {
      loadAfter: {
        "syrchalis.individuality": {
          comment: [
            "BP author says Indiv should be loaded first"
          ],
          name: [
            "[SYR] Individuality"
          ]
        }
      }
    },
    "agentblac.makepawnsprisoners": {
      loadAfter: {
        "avius.locks": {
          name: [
            "Locks"
          ]
        },
        "krkr.locks2": {
          name: [
            "Locks 2: Lock Them Out!"
          ]
        }
      }
    },
    "airetexture.core": {
      loadBefore: {
        "neronix17.retexture.vanillabeards": {
          comment: [
            "Other textures should overwrite this."
          ],
          name: [
            "Vanilla Beards Retextured"
          ]
        },
        "neronix17.retexture.vanillahair": {
          comment: [
            "Other textures should overwrite this."
          ],
          name: [
            "Vanilla Hair Retextured"
          ]
        },
        "ryflamer.hdpawntextures": {
          comment: [
            "Other textures should overwrite this."
          ],
          name: [
            "[Ry]HD Pawn Textures"
          ]
        },
        "tenthwit.apparel": {
          comment: [
            "Other textures should overwrite this."
          ],
          name: [
            "Retextured Apparel"
          ]
        },
        "tenthwit.sculptures": {
          comment: [
            "Other textures should overwrite this."
          ],
          name: [
            "Retextured Sculptures"
          ]
        },
        "tidal.morevanilla.textures": {
          comment: [
            "Other textures should overwrite this."
          ],
          name: [
            "More Vanilla Textures"
          ]
        },
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        },
        "vanillaexpanded.vtexvariations": {
          comment: [
            "Other textures should overwrite this."
          ],
          name: [
            "Vanilla Textures Expanded - Variations"
          ]
        },
        "nals.compatiblebody2": {
          comment: "Other textures should overwrite this.",
          name: "[NL] Compatible Body 2"
        },
        "nals.facialanimation": {
          comment: "Other textures should overwrite this.",
          name: "[NL] Facial Animation - WIP"
        },
        "nals.realisticbody": {
          comment: "Other textures should overwrite this.",
          name: "[NL] Realistic Body"
        }
      }
    },
    "airetexture.mods": {
      loadBefore: {
        "vanillaexpanded.vieat": {
          comment: [
            "Avoid AIupscale overwritting VIE anima texture changes"
          ],
          name: [
            "Vanilla Ideology Expanded - Anima Theme"
          ]
        }
      },
      loadAfter: {
        "chjees.androids": {
          comment: [
            "Overrides low-res Textures"
          ],
          name: [
            "Androids"
          ]
        },
        "peptide.androidsexpanded": {
          comment: [
            "Overrides low-res Textures"
          ],
          name: [
            "Androids Expanded"
          ]
        }
      }
    },
    "albion.sparklingworlds.bmchardcore": {
      loadAfter: {
        "albion.sparklingworlds.full": {
          name: [
            "Sparkling Worlds - Full Mod"
          ]
        }
      }
    },
    "alexispopcorn.plague": {
      loadBefore: {
        "vanillaexpanded.vmemese": {
          comment: [
            "Plaguemonger has a bad patcher for Sick thoughtdef, and does not check for it existing, loading this after it fixes that issue"
          ],
          name: [
            "Vanilla Ideology Expanded - Memes and Structures"
          ]
        }
      }
    },
    "androidsos.patch": {
      loadAfter: {
        "chjees.androids": {
          name: [
            "Androids"
          ]
        },
        "kentington.saveourship2": {
          name: [
            "Save Our Ship 2"
          ]
        }
      }
    },
    "andross204.vanillahanimalshexpandedhuhpatchhpack": {
      loadAfter: {
        "ceteam.combatextended": {
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        },
        "oskarhpotocki141.vanillahanimalshexpandedhmhlivestock": {
          name: [
            "Vanilla Animals Expanded \u2014 Livestock"
          ]
        },
        "vanillaexpanded.vaeas": {
          name: [
            "Vanilla Animals Expanded \u2014 Arid Shrubland"
          ]
        },
        "vanillaexpanded.vaeau": {
          name: [
            "Vanilla Animals Expanded \u2014 Australia"
          ]
        },
        "vanillaexpanded.vaebf": {
          name: [
            "Vanilla Animals Expanded \u2014 Boreal Forest"
          ]
        },
        "vanillaexpanded.vaecd": {
          name: [
            "Vanilla Animals Expanded \u2014 Cats and Dogs"
          ]
        },
        "vanillaexpanded.vaed": {
          name: [
            "Vanilla Animals Expanded \u2014 Desert"
          ]
        },
        "vanillaexpanded.vaeed": {
          name: [
            "Vanilla Animals Expanded \u2014 Extreme Desert"
          ]
        },
        "vanillaexpanded.vaeis": {
          name: [
            "Vanilla Animals Expanded \u2014 Ice Sheet"
          ]
        },
        "vanillaexpanded.vaet": {
          name: [
            "Vanilla Animals Expanded \u2014 Tundra"
          ]
        },
        "vanillaexpanded.vaetr": {
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Rainforest"
          ]
        },
        "vanillaexpanded.vaets": {
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Swamp"
          ]
        }
      }
    },
    "animalgear.chinesepack": {
      loadBefore: {
        "dylan.animalgear": {
          name: [
            "Animal Gear"
          ]
        },
        "dylan.animalgearbasic": {
          name: [
            "Animal Gear Basic"
          ]
        },
        "ohgodspidersno.animalarmor.vanilla": {
          name: [
            "Animal Armor: Vanilla"
          ]
        }
      }
    },
    "anon.cleanve": {
      loadAfter: {
        "telkir.tmods.morebedsvanilla": {
          comment: [
            "[T]MoreBeds reverts one of CleanVE patches and generates reference errors"
          ],
          name: [
            "[T] MoreBedsVanilla"
          ]
        },
        "vanillaexpanded.vtexvariations": {
          name: [
            "Vanilla Textures Expanded - Variations"
          ]
        }
      }
    },
    "antaioz.tdiner": {
      loadAfter: {
        "venomancer777.forgelings": {
          comment: [
            "Errors result when Forgeling try to eat and Table Diner loaded first."
          ],
          name: [
            "Forgelings race"
          ]
        }
      }
    },
    "anubis.genetically.engineered.trait": {
      loadAfter: {
        "syrchalis.traitvalue": {
          comment: [
            "Mod should be loaded before trait mods for it to function"
          ],
          name: [
            "[SYR] Trait Value"
          ]
        }
      }
    },
    "anyone110.xevahfbhpack": {
      loadAfter: {
        "vanya.outsource.bodytypeextend": {
          name: [
            "[RF]Body Type Extend - \u4F53\u578B\u6269\u5C55\u6846\u67B6"
          ]
        },
        "xeva.xevafbpants.11": {
          name: [
            "Xeva FB Pants"
          ]
        }
      }
    },
    "aperturestaff.dragonianraceapparelpatch": {
      loadAfter: {
        "gloomylynx.dragonianrace": {
          name: [
            "Dragonian Race",
            "Dragonian Race 1.4(unofficial)"
          ]
        },
        "xyd.drgonianunofficial": {
          name: [
            "Dragonian V1.3(unofficial)"
          ]
        }
      }
    },
    "aperturestaff.dragonianraceweapons": {
      loadAfter: {
        "xyd.drgonianunofficial": {
          name: [
            "Dragonian V1.3(unofficial)"
          ]
        }
      }
    },
    "arandomkiwi.guardsforme": {
      loadAfter: {
        "shotgunfrenzy.prioritytreatment": {
          name: [
            "[SF] Priority treatment 1.1"
          ]
        }
      }
    },
    "arandomkiwi.killforme": {
      loadAfter: {
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "arandomkiwi.rimsaves": {
      loadAfter: {
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "arandomkiwi118.androidhtierssshexpansion": {
      loadAfter: {
        "verriganholmes.atgynoids.atgynoidssubmod": {
          name: [
            "[1.1] Android tiers - Gynoids"
          ]
        }
      }
    },
    "arcaneuchill122.basehrobots": {
      loadBefore: {
        "danielusa.arcticsecleaningbot": {
          name: [
            "Arctic SE Cleaning Bot"
          ]
        },
        "danielusa.arcticsehaulingbot": {
          name: [
            "Arctic SE Hauling Bot"
          ]
        },
        "danielusa.baserobotsexpansion": {
          name: [
            "Base Robots Expansion"
          ]
        },
        "danielusa.mmx6miningrobot": {
          name: [
            "MMX6 Mining Robot"
          ]
        },
        "danielusa.robojack": {
          name: [
            "RoboJack"
          ]
        }
      }
    },
    "archoran.utils.vpeautoplow": {
      loadAfter: {
        "vanillaexpanded.vplantsesucculents": {
          comment: [
            "Mod page uses this order"
          ],
          name: [
            "Vanilla Plants Expanded - Succulents"
          ]
        }
      }
    },
    "argon.expandedmaterials.stones": {
      loadBefore: {
        "argon.vmeu": {
          comment: [
            "Fixes"
          ],
          name: [
            "Expanded Materials - Metals"
          ]
        }
      }
    },
    "argon.saltedmeat": {
      loadAfter: {
        "vanillaexpanded.vbrewe": {
          name: [
            "Vanilla Brewing Expanded"
          ]
        },
        "vanillaexpanded.vcooke": {
          name: [
            "Vanilla Cooking Expanded"
          ]
        },
        "vanillaexpanded.vcookestews": {
          name: [
            "Vanilla Cooking Expanded - Stews"
          ]
        },
        "vanillaexpanded.vcookesushi": {
          name: [
            "Vanilla Cooking Expanded - Sushi"
          ]
        }
      }
    },
    "argon.tribalmed": {
      loadAfter: {
        "fluffy.pharmacist": {
          name: [
            "Pharmacist",
            "Pharmacist (Forked)",
            "Pharmacist Temporary 1.4 Update"
          ]
        },
        "regrowth.botr.core": {
          name: [
            "ReGrowth: Core"
          ]
        }
      }
    },
    "argon.vanillavgardendrinks": {
      loadAfter: {
        "dismarzero.vgp.vgpgardendrinksuf": {
          comment: [
            "The author of dismarzero.vgp.vgpgardendrinks discontinued it and released dismarzero.vgp.vgpgardendrinksuf in its place."
          ],
          name: [
            ""
          ]
        }
      }
    },
    "argon.vmeu": {
      loadBefore: {
        "ceteam.combatextended": {
          comment: [
            "prevents error log on launching"
          ],
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        }
      }
    },
    "armoredampharos.redwallracesfull": {
      loadAfter: {
        "erdelf.humanoidalienraces": {
          comment: [
            "A HAR mod should load after HAR"
          ],
          name: [
            "Humanoid Alien Races"
          ]
        }
      }
    },
    "armorguy1.fapatches": {
      loadBefore: {
        "daemon976.facialanimationplus": {
          name: [
            "Nals Facial Animation for HAR"
          ]
        },
        "vanillasky.astorielfa": {
          name: [
            "Facial Animation Astoriel Patch"
          ]
        }
      },
      loadAfter: {
        "daemon976.facialanimationplus": {
          name: [
            "Nals Facial Animation for HAR"
          ]
        },
        "nals.facialanimation": {
          name: [
            "[NL] Facial Animation - WIP"
          ]
        },
        "vanillasky.astorielfa": {
          name: [
            "Facial Animation Astoriel Patch"
          ]
        }
      }
    },
    "articanical.betterwallsandfloors": {
      loadAfter: {
        "laast.toonyterraintextures": {
          name: [
            "Toony Terrain Textures"
          ]
        }
      }
    },
    "ashilstraza.races.cute": {
      loadAfter: {
        "oskarpotocki.vanillafactionsexpanded.core": {
          comment: [
            "Fixes [Vanilla Framework Expanded] Transpiler on PawnRenderer:DrawHeadHair+DrawApparel failed."
          ],
          name: [
            "Vanilla Expanded Framework"
          ]
        }
      }
    },
    "atlas.androidtiers": {
      loadAfter: {
        "moloy559.moloytraits": {
          name: [
            "Moloy Traits"
          ]
        },
        "sierra.rtgt": {
          name: [
            ""
          ]
        },
        "vanillaexpanded.vanillatraitsexpanded": {
          name: [
            "Vanilla Traits Expanded"
          ]
        }
      }
    },
    "authorname.koreantestmod.specific": {
      loadBefore: {
        "authorname.koreantestmod2.specific": {
          name: [
            "RimWaldoRoyaltyKorean_1.2"
          ]
        },
        "destiny.rktm.mod": {
          name: [
            "[RKTM] Mod"
          ]
        }
      }
    },
    "authorname.koreantestmod2.specific": {
      loadBefore: {
        "destiny.rktm.mod": {
          name: [
            "[RKTM] Mod"
          ]
        }
      }
    },
    "automatic.gunplay": {
      loadBefore: {
        "com.yayo.combat3": {
          name: [
            "Yayo's Combat 3",
            "Yayo's Combat 3 [Adopted]"
          ]
        },
        "roolo.dualwield": {
          name: [
            "Dual Wield"
          ]
        }
      },
      loadAfter: {
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "automatic.recipeicons": {
      loadAfter: {
        "jaxe.rimhud": {
          name: [
            "RimHUD"
          ]
        }
      }
    },
    "automatic.startupimpact": {
      loadBefore: {
        "ludeon.rimworld.ideology": {
          comment: [
            "Statement from mod author that this mod should be below core and above any mod in the mod order list, including DLC"
          ],
          name: [
            ""
          ]
        },
        "ludeon.rimworld.royalty": {
          comment: [
            "Statement from mod author that this mod should be below core and above any mod in the mod order list, including DLC"
          ],
          name: [
            ""
          ]
        },
        "smashphil.neceros.srtsexpanded": {
          name: [
            "SRTS Expanded"
          ]
        },
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      },
      loadAfter: {
        "brrainz.harmony": {
          comment: [
            "Statement from mod author that this mod should be below core and below harmony"
          ],
          name: [
            "Harmony"
          ]
        },
        "ludeon.rimworld": {
          comment: [
            "Statement from mod author that this mod should be below core and below harmony"
          ],
          name: [
            ""
          ]
        },
        "me.samboycoding.betterloading": {
          name: [
            "BetterLoading"
          ]
        }
      }
    },
    "automatic.traderships": {
      loadBefore: {
        "rwzh.chinesepack.traderships": {
          name: [
            "Trader_ships_zh"
          ]
        }
      },
      loadAfter: {
        "earthyturtle.letstrade": {
          name: [
            "Let's Trade!"
          ]
        },
        "pelador.emporium": {
          name: [
            "Emporium"
          ]
        }
      }
    },
    "avilmask.researchwhatever": {
      loadBefore: {
        "petetimessix.researchreinvented": {
          comment: [
            "Research isn't selected if loaded before Research Whatever",
            "Research reinvented makes research whatever functionless if loaded first."
          ],
          name: [
            "Research Reinvented"
          ]
        },
        "petetimessix.researchreinvented.steppingstones": {
          comment: [
            "Research isn't selected if loaded before Research Whatever"
          ],
          name: [
            "Research Reinvented: Stepping Stones"
          ]
        }
      }
    },
    "avius.locks": {
      loadBefore: {
        "agentblac.makepawnsprisoners": {
          comment: [
            "Update: Incompatible with Locks if this mod is loaded before the Locks mod!"
          ],
          name: [
            "1.4 - Imprisonment On The Go! (Make Pawns Prisoners Without Beds)"
          ]
        }
      }
    },
    "awan.antisepsis.patch": {
      loadAfter: {
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          comment: [
            "It even says on the workshop that VFE Medieval is required."
          ],
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        }
      }
    },
    "ayameduki.haridhale": {
      loadBefore: {
        "sineswiper.xenobionicpatcher": {
          name: [
            "Xenobionic Patcher",
            "Xenobionic Patcher CONTINUED"
          ]
        }
      }
    },
    "ayameduki.harsilkiera": {
      loadBefore: {
        "sineswiper.xenobionicpatcher": {
          name: [
            "Xenobionic Patcher",
            "Xenobionic Patcher CONTINUED"
          ]
        }
      }
    },
    "ayameduki.harxenoorca": {
      loadBefore: {
        "sineswiper.xenobionicpatcher": {
          name: [
            "Xenobionic Patcher",
            "Xenobionic Patcher CONTINUED"
          ]
        }
      }
    },
    "bdew.restraints": {
      loadAfter: {
        "mlie.callofcthulhufactions": {
          name: [
            "Call of Cthulhu - Factions (Continued)"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.settlersmodule": {
          name: [
            "Vanilla Factions Expanded - Settlers"
          ]
        },
        "oskarpotocki.vfe.insectoid": {
          name: [
            "Vanilla Factions Expanded - Insectoids"
          ]
        },
        "oskarpotocki.vfe.mechanoid": {
          name: [
            "Vanilla Factions Expanded - Mechanoids"
          ]
        },
        "oskarpotocki.vfe.vikings": {
          name: [
            "Vanilla Factions Expanded - Vikings"
          ]
        }
      }
    },
    "beast.slowstarvation": {
      loadBefore: {
        "atlas.androidtiers": {
          name: [
            "Android tiers"
          ]
        },
        "haplo.miscellaneous.core": {
          name: [
            "Miscellaneous 'CORE'"
          ]
        },
        "kentington.saveourship2": {
          name: [
            "Save Our Ship 2"
          ]
        },
        "taranchuk.claysoldeirs": {
          name: [
            "Clay Soldier Race"
          ]
        }
      }
    },
    "beelzebelt.ikquan2": {
      loadAfter: {
        "mlie.pawnkindracediversification": {
          comment: [
            "mlie.pawnkindracediversification is a continued version of solidwires.pawnkindracediversification, which was discontinued by the author."
          ],
          name: [
            "Pawnkind Race Diversification (Continued)"
          ]
        }
      }
    },
    "beelzebelt.klickmala2": {
      loadAfter: {
        "mlie.pawnkindracediversification": {
          comment: [
            "mlie.pawnkindracediversification is a continued version of solidwires.pawnkindracediversification, which was discontinued by the author."
          ],
          name: [
            "Pawnkind Race Diversification (Continued)"
          ]
        }
      }
    },
    "beelzebelt.slither2": {
      loadAfter: {
        "mlie.pawnkindracediversification": {
          comment: [
            "mlie.pawnkindracediversification is a continued version of solidwires.pawnkindracediversification, which was discontinued by the author."
          ],
          name: [
            "Pawnkind Race Diversification (Continued)"
          ]
        }
      }
    },
    "ben.automaticnightowl": {
      loadAfter: {
        "jaxxa.ed.enhancedoptions": {
          name: [
            "ED-EnhancedOptions"
          ]
        }
      }
    },
    "bichang.frilleus": {
      loadBefore: {
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        }
      }
    },
    "bichang.huri": {
      loadBefore: {
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        }
      }
    },
    "bichang.kyulen": {
      loadBefore: {
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        }
      }
    },
    "bichang.whitefox": {
      loadBefore: {
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        }
      }
    },
    "biomesteam.biomescore": {
      loadAfter: {
        "odeum.wmbp": {
          name: [
            "World Map Beautification Project"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        }
      }
    },
    "biotexpans.mammalia": {
      loadAfter: {
        "ludeon.rimworld.biotech": {
          comment: [
            "Mammalia requires it as a master"
          ],
          name: [
            ""
          ]
        }
      }
    },
    "brat.linkpatch": {
      loadAfter: {
        "4loris4.morelinkables": {
          comment: [
            "Think this should go after because it adds linkables?"
          ],
          name: [
            "More Linkables"
          ]
        },
        "aelanna.eccentrictech.core": {
          comment: [
            "Supports/patches this mod's linkables, so should be loaded after it"
          ],
          name: [
            "Eccentric Tech - Core"
          ]
        },
        "kentington.saveourship2": {
          comment: [
            "Supports/patches this mod's linkables, so should be loaded after it"
          ],
          name: [
            "Save Our Ship 2"
          ]
        },
        "rimeffect.core": {
          comment: [
            "Supports/patches this mod's linkables, so should be loaded after it"
          ],
          name: [
            "Rim-Effect: Core"
          ]
        },
        "rimeffect.extendedcut": {
          comment: [
            "Supports/patches this mod's linkables, so should be loaded after it"
          ],
          name: [
            "Rim-Effect: Extended Cut"
          ]
        },
        "spdskatr.projectrimfactory": {
          comment: [
            "Supports/patches this mod's linkables, so should be loaded after it"
          ],
          name: [
            "Project RimFactory Revived"
          ]
        },
        "vanillaexpanded.vfemedical": {
          comment: [
            "Supports/patches this mod's linkables, so should be loaded after it"
          ],
          name: [
            "Vanilla Furniture Expanded - Medical Module"
          ]
        }
      }
    },
    "brkr.nobackstorylockedpsycastpaths": {
      loadAfter: {
        "sarg.alphaanimals": {
          comment: [
            "Required for patch for No Backstory-Locked Psycast Paths to work."
          ],
          name: [
            "Alpha Animals"
          ]
        }
      }
    },
    "brrainz.harmony": {
      loadBefore: {
        "edb.preparecarefully": {
          name: [
            "EdB Prepare Carefully",
            "EdBPrepareCarefully_TH"
          ]
        },
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        },
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "brucethemoose.optimizationmeats": {
      loadBefore: {
        "nightkosh.optimization": {
          name: [
            "Optimization: Meat and Leather"
          ]
        }
      }
    },
    "bs.betterlog": {
      loadBefore: {
        "unlimitedhugs.hugslib": {
          comment: [
            "Fix hardcoded issue - no mods before DLCs"
          ],
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "bs.mbifvte": {
      loadBefore: {
        "codyspring.vtexeme": {
          name: [
            "Vanilla Textures Expanded - Mod Expansion"
          ]
        }
      },
      loadAfter: {
        "orion.hospitality": {
          name: [
            "Hospitality"
          ]
        }
      }
    },
    "buddy1913.expandedstorageboxes": {
      loadAfter: {
        "argon.vmeu": {
          comment: [
            "Buddy's Extended Storage Boxes should be loaded after Expanded Materials - Metals"
          ],
          name: [
            "Expanded Materials - Metals"
          ]
        }
      }
    },
    "bustedbunny.animafruit": {
      loadAfter: {
        "vanillaexpanded.vieat": {
          comment: [
            "anima fruit destroying",
            "Anima Grass issues, see mod page comments",
            "grass resets and grows over fruit if not loaded after. mod author hasn't added sorting rules"
          ],
          name: [
            "Vanilla Ideology Expanded - Anima Theme"
          ]
        }
      }
    },
    "c0ffee.rjw.events": {
      loadBefore: {
        "rjw.dirtytalk": {
          name: [
            ""
          ]
        }
      }
    },
    "caninmyham.thogslandmines_copy": {
      loadAfter: {
        "com.distman.gastrap": {
          comment: [
            `Placing "Thog's Mines" after the similar mod "Gas Traps And Shells" prevents a large number of red errors.`
          ],
          name: [
            "Gas Traps And Shells"
          ]
        }
      }
    },
    "captainmuscles.callouts": {
      loadBefore: {
        "jaxe.bubbles": {
          name: [
            "Interaction Bubbles",
            "Interaction Bubbles [1.3]"
          ]
        },
        "nowano.calloutextension": {
          name: [
            "Callouts Extended!"
          ]
        }
      }
    },
    "cattleya.animatreereskin": {
      loadBefore: {
        "gloriousyuri.mcrretexture": {
          name: [
            "Misc. Craftable Robots Retexture"
          ]
        },
        "kura.extrastonecupro": {
          name: [
            "[K]Extra Stone(w/ Cupro's Textures)"
          ]
        },
        "vanillaexpanded.vtexgr": {
          name: [
            "Vanilla Textures Expanded - Genetic Rim"
          ]
        }
      },
      loadAfter: {
        "automatic.highqualitytextures": {
          name: [
            "High quality textures"
          ]
        },
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "cattleya.furniturereskin": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "cattleya.productionreskin": {
      loadAfter: {
        "vanillaexpanded.vfeproduction": {
          name: [
            "Vanilla Furniture Expanded - Production"
          ]
        }
      }
    },
    "caulaflower.cexd": {
      loadAfter: {
        "ceteam.combatextended": {
          comment: [
            "combat extended is a dependency of combat experience, but sort doesnt reflect this, dont know why"
          ],
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        }
      }
    },
    "caulaflower.hlcontainer.customammocontainer": {
      loadAfter: {
        "caulaflower.handloading.customammo": {
          name: [
            "Hand loads [Beta]"
          ]
        }
      }
    },
    "certainty.glittertech.polynerf": {
      loadBefore: {
        "brat.unstuffgt": {
          comment: [
            "Being sorted before Unoffical Glitter Tech 1.3"
          ],
          name: [
            "Stuff Off, GlitterTech"
          ]
        }
      },
      loadAfter: {
        "xavior.glittertech": {
          comment: [
            "Unoffical Glitter Tech 1.3 being sorted after dependent mods"
          ],
          name: [
            "Glitter Tech"
          ]
        }
      }
    },
    "chad.highqualitytextures1.5": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          comment: "Error during loading -> black screen",
          name: "Vanilla Textures Expanded"
        }
      }
    },
    "chaeren.sizedapparel": {
      loadAfter: {
        "rim.job.world": {
          name: [
            ""
          ]
        }
      }
    },
    "chanfana.withmalibody": {
      loadAfter: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        },
        "malistaticy.malibody": {
          name: [
            "MaliBody"
          ]
        }
      }
    },
    "clowncat.voee.ranch": {
      loadAfter: {
        "vanillaexpanded.outposts": {
          comment: [
            "its a patch"
          ],
          name: [
            "Vanilla Outposts Expanded"
          ]
        }
      }
    },
    "cnnuclear.modularizationweapon": {
      loadAfter: {
        "cnnuclear.tinkersconstruct": {
          name: [
            "Tinker's Construct"
          ]
        }
      }
    },
    "co.uk.epicguru.whatsthatmod": {
      loadBefore: {
        "krkr.rocketman": {
          name: [
            "RocketMan - Performance Mod"
          ]
        },
        "vr.missilegirl": {
          name: [
            "Missile Girl - Performance Mod"
          ]
        }
      },
      loadAfter: {
        "dracoix.zars.tribalism": {
          name: [
            "ZARS Tribalism"
          ]
        },
        "onyxae.dragonsdescent": {
          name: [
            "Dragons Descent"
          ]
        },
        "ravvy.dd.void.addon": {
          name: [
            "[RWY]Dragon's Descent: Void Dwellers"
          ]
        },
        "trahspanda.blood": {
          name: [
            "[TP]Blood"
          ]
        }
      }
    },
    "codeoptimist.jobsofopportunity": {
      loadAfter: {
        "mehni.pickupandhaul": {
          name: [
            "Pick Up And Haul"
          ]
        },
        "mlie.pickupandhaul": {
          name: [
            "Pick Up And Haul (Continued)"
          ]
        }
      }
    },
    "codyspring.vtexeme": {
      loadAfter: {
        "fluffy.pharmacist": {
          name: [
            "Pharmacist",
            "Pharmacist (Forked)",
            "Pharmacist Temporary 1.4 Update"
          ]
        }
      }
    },
    "com.github.alandariva.moreplanning": {
      loadBefore: {
        "mehni.4m": {
          name: [
            ""
          ]
        },
        "unlimitedhugs.allowtool": {
          comment: [
            `if you enable the "replace allow and forbid icons" in the "allow tool" mod settings, it takes over the planning tab and doesn't allow the "more planning" mod to show you the different colors available for planning`
          ],
          name: [
            "Allow Tool"
          ]
        }
      },
      loadAfter: {
        "malteschulze.rimmsqol": {
          comment: [
            "More planning update has caused issues when these mods are after it"
          ],
          name: [
            "RIMMSqol"
          ]
        }
      }
    },
    "com.lpprogramming.rimworld.cefixes": {
      loadAfter: {
        "ceteam.combatextended": {
          comment: [
            "Combat Extended fixes depends on Combat Extended and should be loaded after"
          ],
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        }
      }
    },
    "com.prostheticnomissingbodyparts.rimworld.mod": {
      loadAfter: {
        "sineswiper.xenobionicpatcher": {
          name: [
            "Xenobionic Patcher",
            "Xenobionic Patcher CONTINUED"
          ]
        }
      }
    },
    "com.rimworld.nales.expandedrims": {
      loadBefore: {
        "mlie.cyberneticwarfare": {
          name: [
            "Cybernetic Warfare and Special Weapons (Continued)"
          ]
        }
      }
    },
    "com.yayo.combat3": {
      loadBefore: {
        "daniledman.combatupdate": {
          name: [
            "Combat Update 1.4"
          ]
        },
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        }
      },
      loadAfter: {
        "automatic.gunplay": {
          name: [
            "Gunplay"
          ]
        },
        "roolo.dualwield": {
          name: [
            "Dual Wield"
          ]
        },
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "com.yayo.harfix_yayoani": {
      loadAfter: {
        "unlimitedhugs.hugslib": {
          comment: [
            "Har Fix Failed to load. Is dependent on Hugs Lib"
          ],
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "consolidatedtraits.kv.rw": {
      loadBefore: {
        "sierra.rt.vanillatraitcolors": {
          name: [
            "RimTraits - Vanilla Trait Colors"
          ]
        },
        "sierra.rtvtc": {
          name: [
            ""
          ]
        }
      }
    },
    "cozarkian.varietymattersdt": {
      loadAfter: {
        "imranfish.xmlextensions": {
          comment: [
            "VMDT supports XML extensions, if loaded after"
          ],
          name: [
            "XML Extensions"
          ]
        }
      }
    },
    "cp.get.to.the.chopper": {
      loadAfter: {
        "smashphil.neceros.srtsexpanded": {
          name: [
            "SRTS Expanded"
          ]
        }
      }
    },
    "cp.military.furniture": {
      loadAfter: {
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "craftedmutants.velcroboy333": {
      loadAfter: {
        "dimonsever000.diseasesplus.specific": {
          name: [
            "Diseases+"
          ]
        },
        "ogliss.mythos.diseasesoverhauled": {
          name: [
            "Diseases Overhauled"
          ]
        }
      }
    },
    "crashm.colorcodedmoodbar.11": {
      loadAfter: {
        "targhetti.showdrafteesweapon": {
          comment: [
            "removes error"
          ],
          name: [
            "Show Draftees Weapon"
          ]
        }
      }
    },
    "cucumpear.workbenches": {
      loadBefore: {
        "argon.vmeu": {
          comment: [
            "fixes patch operation fail originating in SWBCostPatches.txt"
          ],
          name: [
            "Expanded Materials - Metals"
          ]
        }
      }
    },
    "daemon976.facialanimationplus": {
      loadBefore: {
        "vanillasky.astorielfa": {
          comment: [
            "FAAP must go after Nal's FA HAR"
          ],
          name: [
            "Facial Animation Astoriel Patch"
          ]
        },
        "vanillasky.crystalloidfa": {
          comment: [
            "FACP must go after Nal's FA HAR"
          ],
          name: [
            "Facial Animation Crystalloids Patch"
          ]
        }
      },
      loadAfter: {
        "farmradish.nyaron": {
          comment: [
            "Patch for Nyaronian Eyes"
          ],
          name: [
            "Nyaron race"
          ]
        },
        "gloomylynx.dragonianrace": {
          comment: [
            "Patch for Dragonian Eyes"
          ],
          name: [
            "Dragonian Race",
            "Dragonian Race 1.4(unofficial)"
          ]
        },
        "lordoftherims.dwarves": {
          comment: [
            "Patch for Dwarven Eyes"
          ],
          name: [
            "Lord of the Rims - Dwarves"
          ]
        },
        "lordoftherims.elves": {
          comment: [
            "Patch for Elven Eyes"
          ],
          name: [
            "Lord of the Rims - Elves"
          ]
        },
        "lordoftherims.hobbits": {
          comment: [
            "Patch for Hobbit Eyes"
          ],
          name: [
            "Lord of the Rims - Hobbits"
          ]
        },
        "nals.facialanimation": {
          name: [
            "[NL] Facial Animation - WIP"
          ]
        },
        "rimeffect.asarireapers": {
          comment: [
            "Patch for Asari Eyes"
          ],
          name: [
            "Rim-Effect: Asari and Reapers"
          ]
        },
        "runnelatki.rabbieracemod": {
          comment: [
            "Patch for Rabbien Eyes"
          ],
          name: [
            "Rabbie The Moonrabbit race"
          ]
        },
        "runnelatki.rabbievanillafacepatch": {
          comment: [
            "requires removal of custom head."
          ],
          name: [
            "Rabbie Vanilla face patch"
          ]
        },
        "ssulunge.kijinrace2": {
          comment: [
            "Patch for Kijin Eyes"
          ],
          name: [
            "Kijin Race 2.0"
          ]
        }
      }
    },
    "dame.interestsframework": {
      loadBefore: {
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        }
      },
      loadAfter: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        }
      }
    },
    "dango.hardworkingnukos_copy": {
      loadAfter: {
        "vanya.agent.housemaidnukos": {
          name: [
            "[L] House Maid Nukos"
          ]
        }
      }
    },
    "daniledman.combatupdate": {
      loadBefore: {
        "oskarpotocki.vanillafactionsexpanded.core": {
          comment: [
            "fixes bad XML patching"
          ],
          name: [
            "Vanilla Expanded Framework"
          ]
        }
      },
      loadAfter: {
        "com.yayo.combat3": {
          name: [
            "Yayo's Combat 3",
            "Yayo's Combat 3 [Adopted]"
          ]
        }
      }
    },
    "dankpyon.medieval.overhaul": {
      loadBefore: {
        "vanillaexpanded.vfecore": {
          comment: [
            "Fixes Duplicate XML node name that causes Medieval Overhaul Bookcase to not connect to Simple Research Bench or be displayed as a build option for the bench"
          ],
          name: [
            "Vanilla Furniture Expanded"
          ]
        }
      },
      loadAfter: {
        "airetexture.core": {
          comment: [
            "Fixes Medieval Overhaul Simple Research Bench having incorrect textures on rotation"
          ],
          name: [
            "AI Upscaled Textures - Core"
          ]
        }
      }
    },
    "dark.jobinbar": {
      loadBefore: {
        "derekbickley.ltocolonygroupsfinal": {
          comment: [
            "Recommended by author"
          ],
          name: [
            "[LTO] Colony Groups"
          ]
        }
      }
    },
    "darthsergeant.priorityjobmanger": {
      loadAfter: {
        "frozensnowfox.complexjobs": {
          comment: [
            'Complex Jobs overrides the priority of the "manage" worktypes, this restores the function.'
          ],
          name: [
            "[FSF] Complex Jobs"
          ]
        }
      }
    },
    "debuuugggg.tdpack": {
      loadBefore: {
        "vinalx.researchpalforked": {
          name: [
            "ResearchPal - Forked"
          ]
        }
      }
    },
    "densevoid.onebedtosleepwithall": {
      loadAfter: {
        "vanillaexpanded.vfespacer": {
          comment: [
            "One Bed needs to load after mods that add beds"
          ],
          name: [
            "Vanilla Furniture Expanded - Spacer Module"
          ]
        }
      }
    },
    "deon.royaltytexturesexpanded": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "derekbickley.legacyterrainoverhaulfinal": {
      loadAfter: {
        "biomesteam.biomescore": {
          name: [
            "Biomes! Core"
          ]
        },
        "biomesteam.biomesislands": {
          name: [
            "Biomes! Islands"
          ]
        },
        "sarg.alphabiomes": {
          name: [
            "Alpha Biomes"
          ]
        }
      }
    },
    "dev.nullary.hylocal": {
      loadAfter: {
        "vanillaexpanded.vaeendandext": {
          name: [
            "Vanilla Animals Expanded \u2014 Endangered"
          ]
        }
      }
    },
    "devdesigner.rolesapparelunlocked": {
      loadAfter: {
        "vanillaexpanded.viehar": {
          comment: [
            'Hats and Rags just straight up adds "roleApparelRequirements" without any checks, so you need loadAfter to let Roles Apparel Unlocked add the requirements with good checks.'
          ],
          name: [
            "Vanilla Ideology Expanded - Hats and Rags"
          ]
        }
      }
    },
    "dimonsever000.rimcore.specific": {
      loadBefore: {
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        }
      },
      loadAfter: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        }
      }
    },
    "diseasesoverhauled.chinese": {
      loadAfter: {
        "ogliss.mythos.diseasesoverhauled": {
          name: [
            "Diseases Overhauled"
          ]
        }
      }
    },
    "dismarzero.vgp.vgpgardentools": {
      loadBefore: {
        "jamaicancastle.rf.fertilefields": {
          name: [
            "Fertile Fields [1.1]"
          ]
        }
      }
    },
    "dismarzero.vgp.vgpvegetablegarden": {
      loadBefore: {
        "dismarzero.vgp.vgpgardencanning": {
          name: [
            "VGP Garden Canning"
          ]
        },
        "dismarzero.vgp.vgpgardendrinks": {
          name: [
            "VGP Garden Drinks"
          ]
        },
        "dismarzero.vgp.vgpgardenfabrics": {
          name: [
            "VGP Garden Fabrics"
          ]
        },
        "dismarzero.vgp.vgpgardengourmet": {
          name: [
            "VGP Garden Gourmet"
          ]
        },
        "dismarzero.vgp.vgpgardenmedicine": {
          name: [
            "VGP Garden Medicine"
          ]
        },
        "dismarzero.vgp.vgpgardenresources": {
          name: [
            "VGP Garden Resources"
          ]
        },
        "dismarzero.vgp.vgpgardentools": {
          name: [
            "VGP Garden Tools"
          ]
        }
      }
    },
    "djeeshka.cmt.retexture": {
      loadAfter: {
        "vanillaexpanded.vieat": {
          comment: [
            "visual differences and errors",
            "fixes error and visual differences"
          ],
          name: [
            "Vanilla Ideology Expanded - Anima Theme"
          ]
        }
      }
    },
    "dninemfive.d9framework": {
      loadAfter: {
        "explodoboy.snsambitioncosmic": {
          name: [
            "Ambition of the Cosmic"
          ]
        },
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "dninemfive542.fertilehfieldshduboshhygienehcompat": {
      loadAfter: {
        "dubwise.dubsbadhygiene": {
          name: [
            "Dubs Bad Hygiene"
          ]
        },
        "rainbeauhflambe122.qrfshfertilehfieldshq1v0s": {
          name: [
            "[RF] Fertile Fields [1.0]"
          ]
        }
      }
    },
    "dolphin.arom": {
      loadAfter: {
        "kure.arom": {
          name: [
            "Kure's Rimworld of Magic Class Expansion Pack"
          ]
        }
      }
    },
    "drzhivago.docuniversalresources": {
      loadAfter: {
        "gamingtesh.emp": {
          name: [
            "Expanded Materials - Metals Mega Patches"
          ]
        }
      }
    },
    "drzhivago.docworld": {
      loadAfter: {
        "dninemfive.d9framework": {
          name: [
            "D9 Framework"
          ]
        },
        "jamaicancastle.rf.fertilefields": {
          name: [
            "Fertile Fields [1.1]"
          ]
        },
        "mlie.sdpillowsandbeanbags": {
          name: [
            "[sd] Pillows and Beanbags (Continued)"
          ]
        },
        "vanillaexpanded.vfefarming": {
          name: [
            "Vanilla Furniture Expanded - Farming"
          ]
        }
      }
    },
    "dubwise.dubsappareltweaks": {
      loadAfter: {
        "oskarpotocki.vanillafactionsexpanded.core": {
          comment: [
            "Vanilla Expanded Framework Transpiller breaking Dubs aparel tweaks P one "
          ],
          name: [
            "Vanilla Expanded Framework"
          ]
        }
      }
    },
    "dubwise.dubsbreakmod": {
      loadAfter: {
        "avilmask.commonsense": {
          name: [
            "Common Sense"
          ]
        }
      }
    },
    "dubwise.dubsmintmenus": {
      loadBefore: {
        "fluffykittens.billcategories": {
          name: [
            "Categorized Bill Dropdown"
          ]
        }
      }
    },
    "dubwise.quickfast": {
      loadAfter: {
        "oskarpotocki.vanillafactionsexpanded.core": {
          comment: [
            "The original Dubs Apparel has this rule, so I am copying it."
          ],
          name: [
            "Vanilla Expanded Framework"
          ]
        }
      }
    },
    "ducks.noideologylimits": {
      loadAfter: {
        "kentington.saveloadideo": {
          name: [
            "Save/Load Ideos"
          ]
        }
      }
    },
    "dwarf.skaveninsectoidinfestation": {
      loadBefore: {
        "machine.betterinfestations": {
          name: [
            "Better Infestations 1.4"
          ]
        }
      },
      loadAfter: {
        "sickboywi.theendtimes.dwarfs": {
          name: [
            "Rimhammer - The End Times - Dwarfs"
          ]
        }
      }
    },
    "dylan.alienchildrencompatibility": {
      loadAfter: {
        "dylan.csl": {
          name: [
            "Children, school and learning"
          ]
        },
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        },
        "foggymorning.starwarsraces": {
          name: [
            "Star Wars Races"
          ]
        },
        "neronix17.starwars.culture.chiss": {
          name: [
            "[O21] Outer Rim - Csilla"
          ]
        },
        "neronix17.starwars.culture.moncala": {
          name: [
            "[O21] Outer Rim - Mon Cala"
          ]
        },
        "xen659.zabrakhrace": {
          name: [
            "Zabrak Race"
          ]
        }
      }
    },
    "dylan.animalgear": {
      loadBefore: {
        "dylan.animalgearbasic": {
          name: [
            "Animal Gear Basic"
          ]
        },
        "dylan224.animalhgearhhorse": {
          name: [
            "Animal Gear Horse"
          ]
        },
        "ohgodspidersno.animalarmor.vanilla": {
          name: [
            "Animal Armor: Vanilla"
          ]
        },
        "spidercamp445.spidercamposhhorses": {
          name: [
            "Spidercamp's Horses"
          ]
        }
      },
      loadAfter: {
        "ceteam.combatextended": {
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        }
      }
    },
    "dylan224.animalhgearhhorse": {
      loadAfter: {
        "spidercamp445.spidercamposhhorses": {
          name: [
            "Spidercamp's Horses"
          ]
        }
      }
    },
    "ed86.rjw.whorebeds": {
      loadAfter: {
        "rjw.whoring": {
          comment: [
            "RJW - Whorebeds requires RimJobWorld - Whoring to work as intended."
          ],
          name: [
            ""
          ]
        }
      }
    },
    "edb.preparecarefully": {
      loadAfter: {
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        },
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "erdelf.humanoidalienraces": {
      loadBefore: {
        "chaosknight.kilhnrace": {
          name: [
            "Kilhn Race"
          ]
        },
        "kentington.saveourship2": {
          comment: [
            "fixes a bug where you cant meals with human meat (pawn tries interaction fails and they drop it for the cycle to start again)"
          ],
          name: [
            "Save Our Ship 2"
          ]
        }
      },
      loadAfter: {
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        },
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "erin.body.texture": {
      loadAfter: {
        "tenthwit.apparel": {
          comment: [
            "Allows Erin's Body Retexture to take priority"
          ],
          name: [
            "Retextured Apparel"
          ]
        }
      }
    },
    "erin.decorations": {
      loadBefore: {
        "drzhivago.docworld": {
          name: [
            "DocWorld"
          ]
        }
      }
    },
    "erin.japanesefurniture": {
      loadBefore: {
        "vanillaexpanded.vfeart": {
          name: [
            "Vanilla Furniture Expanded - Art"
          ]
        },
        "vanillaexpanded.vfefarming": {
          name: [
            "Vanilla Furniture Expanded - Farming"
          ]
        },
        "vanillaexpanded.vfespacer": {
          name: [
            "Vanilla Furniture Expanded - Spacer Module"
          ]
        }
      },
      loadAfter: {
        "vanillaexpanded.vfecore": {
          name: [
            "Vanilla Furniture Expanded"
          ]
        }
      }
    },
    "erinandchowder.forestcritters": {
      loadAfter: {
        "vanillaexpanded.vaeas": {
          name: [
            "Vanilla Animals Expanded \u2014 Arid Shrubland"
          ]
        },
        "vanillaexpanded.vaeau": {
          name: [
            "Vanilla Animals Expanded \u2014 Australia"
          ]
        },
        "vanillaexpanded.vaebf": {
          name: [
            "Vanilla Animals Expanded \u2014 Boreal Forest"
          ]
        },
        "vanillaexpanded.vaecd": {
          name: [
            "Vanilla Animals Expanded \u2014 Cats and Dogs"
          ]
        },
        "vanillaexpanded.vaed": {
          name: [
            "Vanilla Animals Expanded \u2014 Desert"
          ]
        },
        "vanillaexpanded.vaeed": {
          name: [
            "Vanilla Animals Expanded \u2014 Extreme Desert"
          ]
        },
        "vanillaexpanded.vaeis": {
          name: [
            "Vanilla Animals Expanded \u2014 Ice Sheet"
          ]
        },
        "vanillaexpanded.vaet": {
          name: [
            "Vanilla Animals Expanded \u2014 Tundra"
          ]
        },
        "vanillaexpanded.vaetr": {
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Rainforest"
          ]
        },
        "vanillaexpanded.vaets": {
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Swamp"
          ]
        }
      }
    },
    "es.rc2.patch": {
      loadAfter: {
        "crustypeanut135.q1v0shrimcuisineh2hmealshandhmunchieshexpansion": {
          name: [
            "[1.0] RimCuisine 2 Meals and Munchies Expansion"
          ]
        },
        "crustypeanut159.q1v0shrimcuisineh2ihbottlinghandhboozehexpansion": {
          name: [
            "[1.0] RimCuisine 2: Bottling and Booze Expansion"
          ]
        },
        "crustypeanut191.q1v0shrimcuisineh2ihsmokeshandhshroomshexpansion": {
          name: [
            "[1.0] RimCuisine 2: Smokes and Shrooms Expansion"
          ]
        }
      }
    },
    "falconelaris.preceptsplusplus": {
      loadBefore: {
        "vanillaexpanded.vmemese": {
          comment: [
            "Precept++ Patcher is stupid, have VIE do it instead"
          ],
          name: [
            "Vanilla Ideology Expanded - Memes and Structures"
          ]
        }
      }
    },
    "farmradish.nyaronvf": {
      loadAfter: {
        "farmradish.nyaron": {
          name: [
            "Nyaron race"
          ]
        }
      }
    },
    "firefoxpdm.researchablestatupgrades": {
      loadBefore: {
        "flashpoint55.rpgstylelevelupmod": {
          name: [
            "RPG Style Level Up Mod"
          ]
        }
      }
    },
    "fluffy.stuffedfloors": {
      loadAfter: {
        "linafromsweden.simplymorefloors": {
          name: [
            "SimplyMoreFloors"
          ]
        },
        "lionelcg.acp.morefloors.woolpatch": {
          name: [
            "1.X - ACP - More Floors Wool Patch"
          ]
        },
        "mlie.fencesandfloors": {
          name: [
            "Fences And Floors (Continued)"
          ]
        },
        "telkir.tmods.morefloors": {
          name: [
            "[T] MoreFloors",
            "[T] MoreFloors 1.4"
          ]
        },
        "wemd.expandedfloors": {
          name: [
            "[WD] Expanded Floors"
          ]
        },
        "wemd.expfloorsdropdownmenuaddon": {
          name: [
            "[WD] Expanded Floors (Dropdown Menu)"
          ]
        },
        "wemd.simpleconcrete": {
          name: [
            "[WD] Simple Concrete"
          ]
        }
      }
    },
    "fluffy.thebirdsandthebees": {
      loadAfter: {
        "dylan.csl": {
          name: [
            "Children, school and learning"
          ]
        }
      }
    },
    "flyfire2002.rpgstyleinventoryce": {
      loadAfter: {
        "ceteam.combatextended": {
          comment: [
            "About a million red errors for loading a patch to a mod before the mod itself."
          ],
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        }
      }
    },
    "flyingstar.automortarsunofficial": {
      loadAfter: {
        "jaxxa.ed.enhancedoptions": {
          name: [
            "ED-EnhancedOptions"
          ]
        }
      }
    },
    "forestfey.germanshepherdcaravan": {
      loadBefore: {
        "forestfey.germanshepherdwyred": {
          name: [
            "FFGermanShepherd_wyred"
          ]
        }
      }
    },
    "forestfey.germanshepherdwyred": {
      loadAfter: {
        "forestfey.germanshepherd": {
          name: [
            "FFGermanShepherd"
          ]
        },
        "forestfey.germanshepherdcaravan": {
          name: [
            "FFGermanShepherd Caravaneer re-upload"
          ]
        }
      }
    },
    "fozzy107.deconstructhfirst": {
      loadBefore: {
        "fozzy107.repairlast": {
          comment: [
            "to get this working properly make sure that my mods are loaded in the following order :\n\n\ndeconstruct first - Butcher First - Smooth Walls First - RepairLast"
          ],
          name: [
            "RepairLast"
          ]
        },
        "fozzy421.butcherhfirst": {
          comment: [
            "to get this working properly make sure that my mods are loaded in the following order :\n\n\ndeconstruct first - Butcher First - Smooth Walls First - RepairLast"
          ],
          name: [
            "Butcher First"
          ]
        },
        "fozzy422.smoothwallsfirst": {
          comment: [
            "to get this working properly make sure that my mods are loaded in the following order :\n\n\ndeconstruct first - Butcher First - Smooth Walls First - RepairLast"
          ],
          name: [
            "Smooth First"
          ]
        }
      }
    },
    "fozzy107.repairlast": {
      loadAfter: {
        "fozzy107.deconstructhfirst": {
          comment: [
            "to get this working properly make sure that my mods are loaded in the following order :\n\n\ndeconstruct first - Butcher First - Smooth Walls First - RepairLast"
          ],
          name: [
            "Deconstruct First"
          ]
        },
        "fozzy421.butcherhfirst": {
          comment: [
            "to get this working properly make sure that my mods are loaded in the following order :\n\n\ndeconstruct first - Butcher First - Smooth Walls First - RepairLast"
          ],
          name: [
            "Butcher First"
          ]
        },
        "fozzy422.smoothwallsfirst": {
          comment: [
            "to get this working properly make sure that my mods are loaded in the following order :\n\n\ndeconstruct first - Butcher First - Smooth Walls First - RepairLast"
          ],
          name: [
            "Smooth First"
          ]
        }
      }
    },
    "fozzy421.butcherhfirst": {
      loadBefore: {
        "fozzy107.repairlast": {
          comment: [
            "to get this working properly make sure that my mods are loaded in the following order :\n\n\ndeconstruct first - Butcher First - Smooth Walls First - RepairLast"
          ],
          name: [
            "RepairLast"
          ]
        },
        "fozzy422.smoothwallsfirst": {
          comment: [
            "to get this working properly make sure that my mods are loaded in the following order :\n\n\ndeconstruct first - Butcher First - Smooth Walls First - RepairLast"
          ],
          name: [
            "Smooth First"
          ]
        }
      },
      loadAfter: {
        "fozzy107.deconstructhfirst": {
          comment: [
            "to get this working properly make sure that my mods are loaded in the following order :\n\n\ndeconstruct first - Butcher First - Smooth Walls First - RepairLast"
          ],
          name: [
            "Deconstruct First"
          ]
        }
      }
    },
    "fozzy422.smoothwallsfirst": {
      loadBefore: {
        "fozzy107.repairlast": {
          comment: [
            "to get this working properly make sure that my mods are loaded in the following order :\n\n\ndeconstruct first - Butcher First - Smooth Walls First - RepairLast"
          ],
          name: [
            "RepairLast"
          ]
        }
      },
      loadAfter: {
        "fozzy107.deconstructhfirst": {
          comment: [
            "to get this working properly make sure that my mods are loaded in the following order :\n\n\ndeconstruct first - Butcher First - Smooth Walls First - RepairLast"
          ],
          name: [
            "Deconstruct First"
          ]
        },
        "fozzy421.butcherhfirst": {
          comment: [
            "to get this working properly make sure that my mods are loaded in the following order :\n\n\ndeconstruct first - Butcher First - Smooth Walls First - RepairLast"
          ],
          name: [
            "Butcher First"
          ]
        }
      }
    },
    "freefolk.ammunition.remastered": {
      loadAfter: {
        "vanillaexpanded.vwec": {
          comment: [
            "Simple Ammunition Remastered patches content from this, and will log an error if this is after it in the load order."
          ],
          name: [
            "Vanilla Weapons Expanded - Coilguns"
          ]
        },
        "vanillaexpanded.vweft": {
          comment: [
            "Simple Ammunition Remastered patches content from this, and will log an error if this is after it in the load order."
          ],
          name: [
            "Vanilla Weapons Expanded - Frontier"
          ]
        },
        "vanillaexpanded.vwel": {
          comment: [
            "Simple Ammunition Remastered patches content from this, and will log an error if this is after it in the load order."
          ],
          name: [
            "Vanilla Weapons Expanded - Laser"
          ]
        },
        "vanillaexpanded.vweq": {
          comment: [
            "Simple Ammunition Remastered patches content from this, and will log an error if this is after it in the load order."
          ],
          name: [
            "Vanilla Weapons Expanded - Quickdraw"
          ]
        }
      }
    },
    "freefolk.combatbionics": {
      loadAfter: {
        "oskarpotocki.vanillafactionsexpanded.core": {
          name: [
            "Vanilla Expanded Framework"
          ]
        },
        "vanillaexpanded.vwehw": {
          name: [
            "Vanilla Weapons Expanded - Heavy Weapons"
          ]
        },
        "vanillaexpanded.vwel": {
          name: [
            "Vanilla Weapons Expanded - Laser"
          ]
        }
      }
    },
    "freemapa.freewill": {
      loadBefore: {
        "fluffy.worktab": {
          name: [
            "Work Tab"
          ]
        }
      }
    },
    "frozensnowfox.complexjobs": {
      loadAfter: {
        "dubwise.dubsrimkit": {
          name: [
            "Dubs Rimkit"
          ]
        }
      }
    },
    "frozensnowfox.nodefaultshelfstorage": {
      loadAfter: {
        "rimfridge.kv.rw": {
          name: [
            "[KV] RimFridge",
            "RimFridge Updated"
          ]
        }
      }
    },
    "fs.reviarace": {
      loadBefore: {
        "sineswiper.xenobionicpatcher": {
          name: [
            "Xenobionic Patcher",
            "Xenobionic Patcher CONTINUED"
          ]
        }
      }
    },
    "fuglypump.fallouttraits": {
      loadAfter: {
        "tachyonite.pawnmorpherpublic": {
          comment: [
            "Prevents duplicate node error"
          ],
          name: [
            "Pawnmorpher"
          ]
        }
      }
    },
    "fuji.srts.rimheli": {
      loadAfter: {
        "smashphil.neceros.srtsexpanded.combatextendedfork": {
          comment: [
            "should be loaded after srts CE fork"
          ],
          name: [
            ""
          ]
        }
      }
    },
    "funkyshit.rimoverhaul.armorcore": {
      loadAfter: {
        "funkyshit.rimoverhaul.main": {
          name: [
            "RimOverhaul"
          ]
        }
      }
    },
    "funkyshit.rimoverhaul.darknet": {
      loadAfter: {
        "funkyshit.rimoverhaul.main": {
          name: [
            "RimOverhaul"
          ]
        }
      }
    },
    "funkyshit.rimoverhaul.stopthespam": {
      loadAfter: {
        "funkyshit.rimoverhaul.main": {
          name: [
            "RimOverhaul"
          ]
        }
      }
    },
    "funkyshit.rimoverhaul.trytofindit": {
      loadAfter: {
        "funkyshit.rimoverhaul.main": {
          name: [
            "RimOverhaul"
          ]
        }
      }
    },
    "gamgi.rimmod.kr": {
      loadAfter: {
        "destiny.rktm.mod": {
          comment: [
            "should be placed after RKTM ( said in mod desc )"
          ],
          name: [
            "[RKTM] Mod"
          ]
        }
      }
    },
    "gewen.additionaltraits": {
      loadAfter: {
        "alias.degeneralizework": {
          name: [
            "De-generalize Work"
          ]
        }
      }
    },
    "ggfirst.wthexcore": {
      loadAfter: {
        "roolo.whatthehack": {
          comment: [
            "Requirement"
          ],
          name: [
            "What the hack?!"
          ]
        }
      }
    },
    "gguake.ui.simplesearchbar": {
      loadAfter: {
        "sirkota.inventorytab": {
          name: [
            "InventoryTab"
          ]
        },
        "storage.search.rsa": {
          name: [
            "Rimworld Search Agency"
          ]
        },
        "valcrafto.rimsearch": {
          name: [
            "RimSearch"
          ]
        }
      }
    },
    "gloomy.gloomyfacemk2": {
      loadBefore: {
        "mengde.fe3h.accessories": {
          name: [
            "FE3H Accessories"
          ]
        },
        "mengde.fe3h.blackeagleshair": {
          name: [
            "FE3H Black Eagles Hair"
          ]
        },
        "mengde.fe3h.bluelionshair": {
          name: [
            "FE3H Blue Lions Hair"
          ]
        },
        "mengde.fe3h.goldendeerhair": {
          name: [
            "FE3H Golden Deer Hair"
          ]
        },
        "mengde.fe3h.mischair": {
          name: [
            "FE3H Misc Hair"
          ]
        }
      },
      loadAfter: {
        "gloomy.gloomyface": {
          name: [
            "gloomy_face"
          ]
        },
        "neronix17.hd.pawns": {
          name: [
            "Vanilla Pawns Retextured"
          ]
        }
      }
    },
    "gloriousyuri.mcrretexture": {
      loadAfter: {
        "haplo.miscellaneous.robots": {
          name: [
            "Misc. Robots"
          ]
        },
        "leion247658.miscvhcraftablehrobots": {
          name: [
            "Misc. Craftable Robots"
          ]
        },
        "shadow.mcraddon": {
          name: [
            "Misc. Craftable Robots Addon"
          ]
        }
      }
    },
    "gokufix.rimflix.dragon.x.maiden": {
      loadAfter: {
        "jelly.rimflix": {
          name: [
            "RimFlix"
          ]
        }
      }
    },
    "gondragon.uinotincluded": {
      loadAfter: {
        "bodlosh.weaponstats": {
          comment: [
            "UI Not Included should be loaded after any mod that adds buttons to the main bar."
          ],
          name: [
            "WeaponStats"
          ]
        },
        "dubwise.dubsmintmenus": {
          comment: [
            "UI Not Included should be loaded after any mod that adds buttons to the main bar."
          ],
          name: [
            "Dubs Mint Menus"
          ]
        },
        "fluffy.colonymanager": {
          comment: [
            "UI Not Included should be loaded after any mod that adds buttons to the main bar."
          ],
          name: [
            "Colony Manager"
          ]
        },
        "fluffy.medicaltab": {
          comment: [
            "UI Not Included should be loaded after any mod that adds buttons to the main bar."
          ],
          name: [
            "Medical Tab"
          ]
        },
        "kota.inventorytab": {
          comment: [
            "UI Not Included should be loaded after any mod that adds buttons to the main bar."
          ],
          name: [
            "InventoryTab"
          ]
        },
        "malteschulze.rimmsqol": {
          comment: [
            "UI Not Included should be loaded after any mod that adds buttons to the main bar."
          ],
          name: [
            "RIMMSqol"
          ]
        },
        "mlie.gizmobegone": {
          comment: [
            "UI Not Included should be loaded after any mod that adds buttons to the main bar."
          ],
          name: [
            "Gizmo Begone! (Continued)"
          ]
        },
        "orion.hospitality": {
          comment: [
            "UI Not Included should be loaded after any mod that adds buttons to the main bar."
          ],
          name: [
            "Hospitality"
          ]
        },
        "sarg.smartspeed": {
          comment: [
            "UI Not included has built in compatibility for Smart Speed.  Loaded after Smart speed for logic."
          ],
          name: [
            "Smart Speed"
          ]
        }
      }
    },
    "goudaquiche.crystalrace": {
      loadAfter: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        },
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        }
      }
    },
    "goudaquiche.ltfengirace": {
      loadAfter: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        }
      }
    },
    "goudaquiche.ltfrockmenrace": {
      loadAfter: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        }
      }
    },
    "goudaquiche.ltfzoltanrace": {
      loadBefore: {
        "sineswiper.xenobionicpatcher": {
          name: [
            "Xenobionic Patcher",
            "Xenobionic Patcher CONTINUED"
          ]
        }
      },
      loadAfter: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        }
      }
    },
    "goudaquiche.moharframework": {
      loadBefore: {
        "hauvega.equiumsseries.equiumsii": {
          comment: [
            "Need for loading Mohar defs before Equiums II"
          ],
          name: [
            "Equiums_II"
          ]
        }
      }
    },
    "haplo.powerswitch": {
      loadAfter: {
        "ratys.rtpowerswitch": {
          name: [
            "RT Power Switch"
          ]
        }
      }
    },
    "hc.animal.1": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "hc.animalreskins.1": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "hc.animalreskins.10": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "hc.animalreskins.3": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "hc.animalreskins.4": {
      loadAfter: {
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        },
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "hc.animalreskins.7.1": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "hc.animalreskins.8": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "hc.animalreskins.9": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "hc.animalreskins.complete": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "hc.thrumboreskin": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "hh.citadel.errors": {
      loadAfter: {
        "erin.mountain": {
          name: [
            "Erin's Mountain Animals"
          ]
        }
      }
    },
    "historic.industrialrollers": {
      loadBefore: {
        "mlie.simplymorebridges": {
          name: [
            "Simply More Bridges (Continued)"
          ]
        }
      }
    },
    "hive.armory.geminingen": {
      loadAfter: {
        "vexedtrees980.rimuhiversi": {
          name: [
            "Rim-Hivers!"
          ]
        }
      }
    },
    "hlx.ultratechalteredcarbon": {
      loadBefore: {
        "community.psychology.unofficialupdate": {
          name: [
            "Psychology (unofficial) v1.1-1.4"
          ]
        }
      }
    },
    "hol.mhrwe": {
      loadAfter: {
        "asgalligator.mhrw": {
          comment: [
            "only requierment as old one is obsolete"
          ],
          name: [
            "Monster Hunter RimWorld"
          ]
        }
      }
    },
    "icc.tov.dryad.bb": {
      loadAfter: {
        "icc.tov.dryad": {
          comment: [
            "Optional mod loads after to replace original retexture"
          ],
          name: [
            "TasteOfVanilla-ish Dryad Retexture"
          ]
        }
      }
    },
    "icc.tov.zhthyhl.bb": {
      loadAfter: {
        "icc.tov.zhthyhl": {
          comment: [
            "Optional mod loads after to replace original retexture"
          ],
          name: [
            "TasteOfVanilla-ish Zhthy'hl Retexture"
          ]
        }
      }
    },
    "ih.clean.textures": {
      loadAfter: {
        "regrowth.botr.core": {
          comment: [
            "Overwrite terrain textures of Regrowth:Core"
          ],
          name: [
            "ReGrowth: Core"
          ]
        }
      }
    },
    "iluvsilicon.basicmedicine2": {
      loadAfter: {
        "petetimessix.researchreinvented.steppingstones": {
          comment: [
            "Patch replaces research prerequisites for Medicine Production so Basic Medican needs to adds its changes after"
          ],
          name: [
            "Research Reinvented: Stepping Stones"
          ]
        }
      }
    },
    "inoshishi3.androidsupscaled": {
      loadAfter: {
        "airetexture.mods": {
          comment: [
            "Should Overwrite General Upscaled Textures"
          ],
          name: [
            "AI Upscaled Textures - Mods"
          ]
        }
      }
    },
    "irrish.pawnbadgeassortedjobicons": {
      loadAfter: {
        "saucypigeon.pawnbadge": {
          name: [
            "Pawn Badge Fan Fork",
            "Pawn Badge Fan Fork [Adopted]"
          ]
        }
      }
    },
    "itzal.fortuna.laser": {
      loadAfter: {
        "vanillaexpanded.vwel": {
          name: [
            "Vanilla Weapons Expanded - Laser"
          ]
        }
      }
    },
    "iworosiak.holsters": {
      loadBefore: {
        "drzhivago.docpawnoverhaul": {
          comment: [
            "To avoid errors, Holsters needs to be loaded before Doc Pawn Overhaul (credits to phurgawtin)"
          ],
          name: [
            "DocPawnOverhaul"
          ]
        }
      }
    },
    "jabbamonkey600.jabbamonkeyoshgraphichoverhaul": {
      loadAfter: {
        "vat.epoeforked": {
          name: [
            "Expanded Prosthetics and Organ Engineering - Forked"
          ]
        }
      }
    },
    "jamaicancastle.rf.fertilefields": {
      loadBefore: {
        "drzhivago.docworld": {
          name: [
            "DocWorld"
          ]
        }
      }
    },
    "jangodsoul.simplestorage": {
      loadAfter: {
        "lwm.deepstorage": {
          name: [
            "LWM's Deep Storage"
          ]
        }
      }
    },
    "jaxe.foodrestrictions": {
      loadBefore: {
        "hatti.animalfoodrestrictionintab": {
          name: [
            "AnimalFoodRestrictionInTab"
          ]
        }
      }
    },
    "jaxe.rimhud": {
      loadAfter: {
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        },
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        },
        "vanillaexpanded.ui": {
          comment: [
            "RimHUD has better Pawn Overview"
          ],
          name: [
            "Vanilla UI Expanded"
          ]
        }
      }
    },
    "jbloodthorn.nocarriedfood": {
      loadAfter: {
        "avilmask.commonsense": {
          comment: [
            "Common Sense tries to have pawns pick up a meal during Rec time, No Carried Food can only work if loaded after Common Sense."
          ],
          name: [
            "Common Sense"
          ]
        }
      }
    },
    "jecrell.doorsexpanded": {
      loadBefore: {
        "avius.locksdoorsexpanded": {
          name: [
            "Locks (DoorsExpanded)"
          ]
        },
        "jecrell156.industrialhagehuhobjectshandhfurniture": {
          name: [
            "Industrial Age - Objects and Furniture"
          ]
        },
        "jecrell166.lordhofhthehrimshuhdwarves": {
          name: [
            ""
          ]
        },
        "jecrell171.lordhofhthehrimshuhelves": {
          name: [
            ""
          ]
        },
        "jecrell496.callhofhcthulhuhuhstraitjackets": {
          name: [
            "Call of Cthulhu - Straitjackets"
          ]
        },
        "rimofmadness.callofcthulhu.cosmichorrors": {
          name: [
            ""
          ]
        },
        "rimofmadness.callofcthulhu.cults": {
          name: [
            ""
          ]
        },
        "rimofmadness.callofcthulhu.elderthings": {
          name: [
            "Call of Cthulhu - Elder Things"
          ]
        },
        "rimofmadness.callofcthulhu.factions": {
          name: [
            "Call of Cthulhu - Factions"
          ]
        }
      },
      loadAfter: {
        "jecrell720.rimquest": {
          name: [
            "RimQuest"
          ]
        }
      }
    },
    "jecrell.jecstools": {
      loadBefore: {
        "avius.locks": {
          name: [
            "Locks"
          ]
        },
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        },
        "itzal.pi.bg": {
          name: [
            "Project Itzal - Bonus Guns"
          ]
        },
        "mlie.starwarsfullyfunctionallightsabers": {
          name: [
            "Star Wars - Fully Functional Lightsabers (Continued)"
          ]
        },
        "neronix17.toolbox": {
          name: [
            "Tabula Rasa"
          ]
        },
        "roolo.whatthehack": {
          name: [
            "What the hack?!"
          ]
        },
        "torann.arimworldofmagic": {
          name: [
            "A RimWorld of Magic"
          ]
        }
      },
      loadAfter: {
        "brrainz.harmony": {
          name: [
            "Harmony"
          ]
        },
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "jecrell166.lordhofhthehrimshuhdwarves": {
      loadAfter: {
        "jecrell.doorsexpanded": {
          name: [
            "Doors Expanded",
            "Doors Expanded (Dev)"
          ]
        }
      }
    },
    "jecrell171.lordhofhthehrimshuhelves": {
      loadAfter: {
        "jecrell.doorsexpanded": {
          name: [
            "Doors Expanded",
            "Doors Expanded (Dev)"
          ]
        }
      }
    },
    "jecrell720.rimquest": {
      loadBefore: {
        "jecrell.doorsexpanded": {
          name: [
            "Doors Expanded",
            "Doors Expanded (Dev)"
          ]
        },
        "jecrell156.industrialhagehuhobjectshandhfurniture": {
          name: [
            "Industrial Age - Objects and Furniture"
          ]
        },
        "rimofmadness.callofcthulhu.cosmichorrors": {
          name: [
            ""
          ]
        },
        "rimofmadness.callofcthulhu.cults": {
          name: [
            ""
          ]
        },
        "rimofmadness.callofcthulhu.elderthings": {
          name: [
            "Call of Cthulhu - Elder Things"
          ]
        },
        "rimofmadness.callofcthulhu.factions": {
          name: [
            "Call of Cthulhu - Factions"
          ]
        }
      }
    },
    "jgh.cmr": {
      loadAfter: {
        "fluffy.colonymanager": {
          name: [
            "Colony Manager"
          ]
        }
      }
    },
    "jgh.door": {
      loadAfter: {
        "jecrell.doorsexpanded": {
          comment: [
            "retexture"
          ],
          name: [
            "Doors Expanded",
            "Doors Expanded (Dev)"
          ]
        }
      }
    },
    "jgh.genesisretexture": {
      loadAfter: {
        "smashphil.srtsexpanded": {
          comment: [
            "Old Genesis retexture depends on SRTS Expanded (This is the new packageID for 1.4)"
          ],
          name: [
            "SRTS Expanded"
          ]
        }
      }
    },
    "jgh.qeeretexture": {
      loadAfter: {
        "kongmd.qee": {
          comment: [
            "Must be loaded before QEE retexture"
          ],
          name: [
            "Questionable Ethics Enhanced"
          ]
        },
        "mario.qee": {
          comment: [
            "Must be loaded before QEE retexture"
          ],
          name: [
            "Questionable Ethics Enhanced"
          ]
        },
        "mario55770.qee": {
          name: [
            ""
          ]
        },
        "mlie.questionableethicsenhanced": {
          comment: [
            "Must go below for textures to apply",
            "Must be loaded before QEE retexture",
            "A retexture mod should load after what it is retexturing",
            "QEE retexture should override QEE textures"
          ],
          name: [
            "Questionable Ethics Enhanced (Continued)"
          ]
        }
      }
    },
    "jgh.repairworkbench": {
      loadAfter: {
        "notfood.mendandrecycle": {
          name: [
            "MendAndRecycle"
          ]
        }
      }
    },
    "jgh.retexturepack": {
      loadAfter: {
        "acruid.repairbench": {
          comment: [
            "retexture pack should be placed below corresponding mods to replace textures"
          ],
          name: [
            "Repair Workbench"
          ]
        },
        "alaestor.miscrobots.plusplus": {
          comment: [
            "RETEXTURE",
            "a retexture"
          ],
          name: [
            "Misc. Robots++",
            "Misc. Robots++ (Forked)"
          ]
        },
        "atlas.androidtiers": {
          comment: [
            "retexture pack should be placed below corresponding mods to replace textures",
            "a retexture"
          ],
          name: [
            "Android tiers"
          ]
        },
        "ceteam.combatextended": {
          comment: [
            "retexture pack should be placed below corresponding mods to replace textures"
          ],
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        },
        "flashpoint55.humanpowergeneratormod": {
          comment: [
            "a retexture"
          ],
          name: [
            "Human Power Generator Mod"
          ]
        },
        "fluffy.colonymanager": {
          comment: [
            "RETEXTURE",
            "a retexture"
          ],
          name: [
            "Colony Manager"
          ]
        },
        "haplo.miscellaneous.robots": {
          comment: [
            "RETEXTURE",
            "a retexture"
          ],
          name: [
            "Misc. Robots"
          ]
        },
        "haplo.miscellaneous.training": {
          comment: [
            "retexture pack should be placed below corresponding mods to replace textures",
            "RETEXTURE"
          ],
          name: [
            "Misc. Training"
          ]
        },
        "hatti.qualitybuilder": {
          comment: [
            "retexture pack should be placed below corresponding mods to replace textures",
            "a retexture"
          ],
          name: [
            "QualityBuilder"
          ]
        },
        "jecrell.doorsexpanded": {
          comment: [
            "RETEXTURE",
            "a retexture"
          ],
          name: [
            "Doors Expanded",
            "Doors Expanded (Dev)"
          ]
        },
        "jelly.mcraddon": {
          comment: [
            "a retexture"
          ],
          name: [
            "Misc. Craftable Robots Addon"
          ]
        },
        "leion247658.miscvhcraftablehrobots": {
          comment: [
            "a retexture",
            "existing rule not working. Different Mod ID?"
          ],
          name: [
            "Misc. Craftable Robots"
          ]
        },
        "mario.qee": {
          comment: [
            "retexture pack should be placed below corresponding mods to replace textures",
            "RETEXTURE",
            "a retexture"
          ],
          name: [
            "Questionable Ethics Enhanced"
          ]
        },
        "notfood.mendandrecycle": {
          comment: [
            "RETEXTURE",
            "a retexture"
          ],
          name: [
            "MendAndRecycle"
          ]
        },
        "ogliss.thewhitecrayon.quarry": {
          comment: [
            "makes sure JGH Quarry retextures are loaded properly",
            "Texture override"
          ],
          name: [
            "Quarry"
          ]
        },
        "rah.rbse": {
          comment: [
            "a retexture"
          ],
          name: [
            "Rah's Bionics and Surgery Expansion"
          ]
        },
        "rimsenal.core": {
          comment: [
            "RETEXTURE"
          ],
          name: [
            "Rimsenal - Core"
          ]
        },
        "roolo.whatthehack": {
          comment: [
            "RETEXTURE",
            "a retexture"
          ],
          name: [
            "What the hack?!"
          ]
        },
        "smashphil.neceros.srtsexpanded": {
          comment: [
            "RETEXTURE",
            "a retexture"
          ],
          name: [
            "SRTS Expanded"
          ]
        },
        "smashphil.neceros.srtsexpanded.combatextendedfork": {
          comment: [
            "retexture pack should be placed below corresponding mods to replace textures"
          ],
          name: [
            ""
          ]
        },
        "solaris.bioreactor": {
          comment: [
            "RETEXTURE"
          ],
          name: [
            "BioReactor"
          ]
        },
        "tgo.mcraddon": {
          comment: [
            "existing rule not working. Different Mod ID?"
          ],
          name: [
            "Misc. Craftable Robots Addon"
          ]
        },
        "vat.epoeforked": {
          comment: [
            "retexture pack should be placed below corresponding mods to replace textures",
            "RETEXTURE"
          ],
          name: [
            "Expanded Prosthetics and Organ Engineering - Forked"
          ]
        }
      }
    },
    "jgh.srtsretexture": {
      loadAfter: {
        "smashphil.neceros.srtsexpanded": {
          comment: [
            "Patches SRTS"
          ],
          name: [
            "SRTS Expanded"
          ]
        }
      }
    },
    "jgh.wthretexture": {
      loadAfter: {
        "roolo.whatthehack": {
          name: [
            "What the hack?!"
          ]
        }
      }
    },
    "jintuzilamian.hairstyle.afuwomenshairstyles": {
      loadBefore: {
        "beta.animehair": {
          name: [
            "[Beta]Anime Hair"
          ]
        }
      },
      loadAfter: {
        "won.hair": {
          name: [
            "Won hair_men"
          ]
        },
        "won2.hair": {
          name: [
            "Won hair_women "
          ]
        }
      }
    },
    "joeyjoejoeshabidoo.evaporationpond": {
      loadAfter: {
        "vanillaexpanded.vcooke": {
          name: [
            "Vanilla Cooking Expanded"
          ]
        }
      }
    },
    "jpt.burnitforfuel": {
      loadBefore: {
        "roolo.whatthehack": {
          name: [
            "What the hack?!"
          ]
        }
      }
    },
    "jpt.softwarmbeds": {
      loadAfter: {
        "ogre.nanorepairtech": {
          name: [
            "Nano Repair Tech"
          ]
        },
        "orion.hospitality": {
          name: [
            "Hospitality"
          ]
        },
        "vanillaexpanded.vfeart": {
          name: [
            "Vanilla Furniture Expanded - Art"
          ]
        },
        "vanillaexpanded.vfecore": {
          name: [
            "Vanilla Furniture Expanded"
          ]
        },
        "vanillaexpanded.vfefarming": {
          name: [
            "Vanilla Furniture Expanded - Farming"
          ]
        },
        "vanillaexpanded.vfemedical": {
          name: [
            "Vanilla Furniture Expanded - Medical Module"
          ]
        },
        "vanillaexpanded.vfeproduction": {
          name: [
            "Vanilla Furniture Expanded - Production"
          ]
        },
        "vanillaexpanded.vfesecurity": {
          name: [
            "Vanilla Furniture Expanded - Security"
          ]
        },
        "vanillaexpanded.vfespacer": {
          name: [
            "Vanilla Furniture Expanded - Spacer Module"
          ]
        }
      }
    },
    "kentington.saveourship2": {
      loadAfter: {
        "albion.sparklingworlds.addon.events": {
          name: [
            "Sparkling Worlds Addon - More Events - Standalone Addon"
          ]
        },
        "vanillaexpanded.vee": {
          name: [
            "Vanilla Events Expanded",
            "Russian version Vanilla Events Expanded"
          ]
        }
      }
    },
    "kirby.morereligiousorigins": {
      loadBefore: {
        "trickity.samurai.faction.morereligiousoriginspatch": {
          comment: [
            "Loadorder according to this Patch"
          ],
          name: [
            "T's Samurai Faction More Religious Origins Patch"
          ]
        }
      },
      loadAfter: {
        "trickity.samurai.faction": {
          comment: [
            `Loadorder according to the "T's Samurai Faction More Religious Origins Patch"`
          ],
          name: [
            "T's Samurai Faction"
          ]
        }
      }
    },
    "knight.infiniteturrets": {
      loadBefore: {
        "paradox.morevanillaturrets": {
          name: [
            "More Vanilla Turrets 1.1+"
          ]
        },
        "qx.astramilitarum": {
          name: [
            "Astra Militarum Imperial Guard Core Mod v2.41"
          ]
        },
        "xeonovadan.turretextensions.turretexpansion": {
          name: [
            "[XND] TE Turret Expansion"
          ]
        }
      }
    },
    "kongmd.qee": {
      loadAfter: {
        "erdelf.humanoidalienraces": {
          comment: [
            "QEE author comment"
          ],
          name: [
            "Humanoid Alien Races"
          ]
        },
        "rah.rbsehc": {
          comment: [
            "QEE author comment"
          ],
          name: [
            "RBSE Hardcore Edition"
          ]
        }
      }
    },
    "krkr.locks2": {
      loadAfter: {
        "dankpyon.medieval.overhaul": {
          comment: [
            "Locks doesn't patch mods loaded after it with the door access management, so mods adding doors need to be loaded before it"
          ],
          name: [
            "Medieval Overhaul",
            "Medieval Overhaul (unofficial)"
          ]
        },
        "derekbickley.prisonwalls": {
          comment: [
            "Locks doesn't patch mods loaded after it with the door access management, so mods adding doors need to be loaded before it"
          ],
          name: [
            "[JAIL] Prison Walls"
          ]
        },
        "erin.japanesefurniture": {
          comment: [
            "Locks doesn't patch mods loaded after it with the door access management, so mods adding doors need to be loaded before it"
          ],
          name: [
            "Erin's Japanese Furniture"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          comment: [
            "Locks doesn't patch mods loaded after it with the door access management, so mods adding doors need to be loaded before it"
          ],
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.settlersmodule": {
          comment: [
            "Locks doesn't patch mods loaded after it with the door access management, so mods adding doors need to be loaded before it"
          ],
          name: [
            "Vanilla Factions Expanded - Settlers"
          ]
        },
        "vanillaexpanded.vfearchitect": {
          comment: [
            "Locks doesn't patch mods loaded after it with the door access management, so mods adding doors need to be loaded before it"
          ],
          name: [
            "Vanilla Furniture Expanded - Architect"
          ]
        }
      }
    },
    "krkr.rocketman": {
      loadAfter: {
        "chaeren.sizedapparel": {
          name: [
            ""
          ]
        }
      },
      loadBottom: {
        comment: "RocketMan should always be loaded last. It is known.",
        value: true
      }
    },
    "kure.arom": {
      loadAfter: {
        "torann.arimworldofmagic": {
          name: [
            "A RimWorld of Magic"
          ]
        }
      }
    },
    "kurtusmob.boscompendium": {
      loadAfter: {
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        }
      }
    },
    "kurtusmob.gunplayboscompendium": {
      loadAfter: {
        "automatic.gunplay": {
          name: [
            "Gunplay"
          ]
        },
        "kurtusmob.boscompendium": {
          name: [
            "The Brotherhood Compendium"
          ]
        }
      }
    },
    "ladycookie.vteexpansion": {
      loadAfter: {
        "vanillaexpanded.vanillatraitsexpanded": {
          comment: [
            "dependancy"
          ],
          name: [
            "Vanilla Traits Expanded"
          ]
        }
      }
    },
    "lanilor108.loothboxes": {
      loadBefore: {
        "paladin899.loothboxeshpatch": {
          name: [
            "Loot Boxes Patch"
          ]
        }
      }
    },
    "lanilor150.simplyhmorehbridges": {
      loadBefore: {
        "smashphil.boats": {
          name: [
            "Boats"
          ]
        }
      }
    },
    "lark.chocobos": {
      loadBefore: {
        "sineswiper.xenobionicpatcher": {
          name: [
            "Xenobionic Patcher",
            "Xenobionic Patcher CONTINUED"
          ]
        }
      }
    },
    "latta.fsharp.core": {
      loadBefore: {
        "brrainz.achtung": {
          name: [
            "Achtung!"
          ]
        }
      },
      loadAfter: {
        "brrainz.harmony": {
          name: [
            "Harmony"
          ]
        }
      }
    },
    "lazywhalehwhbenbenrabbithwhbiscuitminer192.animalcollabprojhNQNSLCRT": {
      loadAfter: {
        "acpteam.acp": {
          name: [
            "AnimalCollabProj"
          ]
        }
      }
    },
    "lbeaston.adogsaideasypatcher": {
      loadAfter: {
        "spoonshortage.adogsaidanimalprosthetics": {
          name: [
            "A Dog Said... Animal Prosthetics"
          ]
        }
      }
    },
    "leafzxg.deerextension": {
      loadBefore: {
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        }
      }
    },
    "legodude17.legobricks": {
      loadBefore: {
        "oskarpotocki.vanillafactionsexpanded.core": {
          name: [
            "Vanilla Expanded Framework"
          ]
        }
      }
    },
    "limetreesnake.community.ammunition": {
      loadAfter: {
        "arandomkiwi.androidtierstxserie": {
          name: [
            "Android tiers - TX Series"
          ]
        },
        "atlas.androidtiers": {
          name: [
            "Android tiers"
          ]
        },
        "joethetech.sm7overhaul": {
          name: [
            "Android Tiers SM7 Overhaul"
          ]
        },
        "vanillaexpanded.vwe": {
          name: [
            "Vanilla Weapons Expanded"
          ]
        }
      }
    },
    "lingluo.animalcaps": {
      loadAfter: {
        "ar13s.animalcaps": {
          name: [
            "Animal Caps!"
          ]
        }
      }
    },
    "lingluo.guyb": {
      loadBefore: {
        "neceros.giveupyourbuildingnomenupatch": {
          name: [
            "Give up your building [No Menu Patch]"
          ]
        }
      }
    },
    "linq615.psychology": {
      loadBefore: {
        "dninemfive864.psychologyhimprisonmenthpatch": {
          name: [
            "Psychology Imprisonment Patch"
          ]
        }
      },
      loadAfter: {
        "roolo.whatthehack": {
          name: [
            "What the hack?!"
          ]
        }
      }
    },
    "ludeon.rimworld.ideology": {
      loadAfter: {
        "ludeon.rimworld": {
          name: [
            ""
          ]
        },
        "ludeon.rimworld.royalty": {
          name: [
            ""
          ]
        }
      }
    },
    "ludeon.rimworld.royalty": {
      loadBefore: {
        "ludeon.rimworld.ideology": {
          name: [
            ""
          ]
        }
      }
    },
    "lwm.deepstorage": {
      loadBefore: {
        "com.github.alandariva.moreplanning": {
          comment: [
            "fix loading issues of LWM's Deep Storage - Harmony patches don't work otherwise"
          ],
          name: [
            "More Planning",
            "More Planning [1.4]"
          ]
        },
        "mehni.pickupandhaul": {
          name: [
            "Pick Up And Haul"
          ]
        },
        "oskarpotocki.vfe.mechanoid": {
          comment: [
            "mod isse",
            "This has a reference to the LWM Deep storage",
            "Allows patch to apply properly.",
            "Solves Red Error with Deep Storage below Mechanoids",
            "On December 10th, VFE Mechanoids recieved an update that causes an error when loaded before Deep Storage, loading it after Deep Storage fixes the issue",
            "Deep Storage Settings Reset if After VFE Mechanoidsd",
            'from owlchemsit: "The <loadAfter> in the about.xml should probably include deep storage because it uses a base layer from it, btw."'
          ],
          name: [
            "Vanilla Factions Expanded - Mechanoids"
          ]
        }
      },
      loadAfter: {
        "storage.search.rsa": {
          name: [
            "Rimworld Search Agency"
          ]
        }
      }
    },
    "lym666.apparelpatchforaya": {
      loadAfter: {
        "ayameduki.haridhale": {
          comment: [
            "Dependency"
          ],
          name: [
            "[1.4]Idhale Race",
            "Idhale Race 1.4(unofficial)"
          ]
        },
        "ayameduki.harlittluna": {
          comment: [
            "Dependency"
          ],
          name: [
            "[1.4]Littluna Race"
          ]
        },
        "ayameduki.harnearmare": {
          comment: [
            "Dependency"
          ],
          name: [
            "[1.4]Nearmare Race",
            "Nearmare Race 1.4(unofficial)"
          ]
        },
        "ayameduki.harsilkiera": {
          comment: [
            "Dependency"
          ],
          name: [
            "[1.4]Silkiera Race"
          ]
        },
        "ayameduki.harsolark": {
          comment: [
            "Dependency"
          ],
          name: [
            "[1.4]Solark Race",
            "Solark Race 1.4(unofficial)"
          ]
        },
        "ayameduki.harxenoorca": {
          comment: [
            "Dependency"
          ],
          name: [
            "[1.4]Xenoorca Race"
          ]
        }
      }
    },
    "m00nl1ght.mappreview": {
      loadAfter: {
        "brrainz.harmony": {
          comment: [
            "Dependancy"
          ],
          name: [
            "Harmony"
          ]
        },
        "unlimitedhugs.hugslib": {
          comment: [
            "Dependancy"
          ],
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "maaxar.dubsskylights.glasslights.patch": {
      loadAfter: {
        "spoden.justglass": {
          name: [
            "Just Glass"
          ]
        }
      }
    },
    "maaxar.dubsskylights.tmaterialsglass.patch": {
      loadAfter: {
        "carnap2.tmaterials.glass": {
          comment: [
            "Fixes red loading errors"
          ],
          name: [
            "TMaterials - Glass"
          ]
        },
        "dubwise.dubsskylights": {
          comment: [
            "Fixes red loading errors"
          ],
          name: [
            "Dubs Skylights"
          ]
        }
      }
    },
    "maaxar.nutrientpasteproduction": {
      loadAfter: {
        "spdskatr.projectrimfactory": {
          name: [
            "Project RimFactory Revived"
          ]
        }
      }
    },
    "macklord222.harsilkiera": {
      loadAfter: {
        "ayameduki.harsilkiera": {
          name: [
            "[1.4]Silkiera Race"
          ]
        }
      }
    },
    "maddmugsy.patches.thewitchertrials.apothecary": {
      loadAfter: {
        "mlie.apothecary": {
          name: [
            "Apothecary (Continued)"
          ]
        },
        "mlie.thewitchertrials": {
          name: [
            "The Witcher Trials (Continued)"
          ]
        }
      }
    },
    "majorhoff.rimthreaded": {
      loadBottom: {
        value: true
      }
    },
    "majorhoff.rimthreaded.experimental": {
      loadBottom: {
        value: true
      }
    },
    "malistaticy.malibody": {
      loadBefore: {
        "chanfana.withmalibody": {
          name: [
            ""
          ]
        }
      },
      loadAfter: {
        "otyoty.nudepatchforrimnudeworld.unofficialupdate": {
          name: [
            ""
          ]
        },
        "shauaputa.rimnudeworld": {
          name: [
            ""
          ]
        },
        "ssulunge.bbbodyalienraces": {
          name: [
            "FemaleBB BodyType for Alien Races "
          ]
        },
        "ssulunge.bbbodyhuman": {
          name: [
            "FemaleBB BodyType for Human"
          ]
        },
        "ssulunge.bbbodysupport": {
          name: [
            "FemaleBB BodyType Support"
          ]
        }
      }
    },
    "malteschulze.rimmsqol": {
      loadAfter: {
        "rim.job.world": {
          comment: "this fixes rjw backstories resetting after restarting the game",
          name: [
            ""
          ]
        }
      }
    },
    "manofgod413.lostforestenglishtranslation": {
      loadBefore: {
        "igni.lostforest": {
          comment: [
            "Mod Author states that the translation must be above the Lost Forest mod"
          ],
          name: [
            ""
          ]
        }
      }
    },
    "mario.qee": {
      loadBefore: {
        "jgh.qeeretexture": {
          name: [
            "QEE retexture"
          ]
        }
      },
      loadAfter: {
        "erdelf.humanoidalienraces": {
          comment: [
            "QEE author comment"
          ],
          name: [
            "Humanoid Alien Races"
          ]
        },
        "rah.rbse": {
          comment: [
            "The In game mod manager says this should be loaded after Rahs Bionics and Surgery Expansion",
            "QEE adds organ cloning and Rah's adds organs"
          ],
          name: [
            "Rah's Bionics and Surgery Expansion"
          ]
        },
        "rah.rbsehc": {
          comment: [
            "QEE author comment"
          ],
          name: [
            "RBSE Hardcore Edition"
          ]
        }
      }
    },
    "mario55770.qee": {
      loadAfter: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        }
      }
    },
    "mckay.colonyleadership.11": {
      loadBefore: {
        "babies.and.children.continued": {
          name: [
            "Babies and Children"
          ]
        },
        "dylan.csl": {
          name: [
            "Children, school and learning"
          ]
        }
      }
    },
    "me.samboycoding.betterloading": {
      loadBefore: {
        "automatic.startupimpact": {
          name: [
            "Startup impact"
          ]
        },
        "nightinggale159.modcheck": {
          name: [
            "ModCheck"
          ]
        }
      },
      loadAfter: {
        "brrainz.harmony": {
          name: [
            "Harmony"
          ]
        }
      }
    },
    "medievalcoins.mod": {
      loadAfter: {
        "dankpyon.medieval.overhaul": {
          comment: [
            "Medival Coins is dependent on Medical Overhaul"
          ],
          name: [
            "Medieval Overhaul",
            "Medieval Overhaul (unofficial)"
          ]
        }
      }
    },
    "mehni.misc.modifications": {
      loadAfter: {
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        },
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "mehni.pickupandhaul": {
      loadAfter: {
        "jangodsoul.simplestorage": {
          name: [
            "[JDS] Simple Storage"
          ]
        },
        "jangodsoul.simplestorage.ref": {
          name: [
            "[JDS] Simple Storage - Refrigeration"
          ]
        },
        "lwm.deepstorage": {
          name: [
            "LWM's Deep Storage"
          ]
        },
        "sixdd.littlestorage": {
          name: [
            "Little Storage for LWM's Deep Storage"
          ]
        }
      }
    },
    "meltup.polyamorybeds.vanilla": {
      loadAfter: {
        "oskarpotocki.vanillaexpanded.royaltypatches": {
          name: [
            "Vanilla Expanded - Royalty Patches"
          ]
        }
      }
    },
    "mengde.fe3h.accessories": {
      loadAfter: {
        "gloomy.gloomyface": {
          name: [
            "gloomy_face"
          ]
        },
        "mengde.fe3h.blackeagleshair": {
          name: [
            "FE3H Black Eagles Hair"
          ]
        },
        "mengde.fe3h.bluelionshair": {
          name: [
            "FE3H Blue Lions Hair"
          ]
        },
        "mengde.fe3h.goldendeerhair": {
          name: [
            "FE3H Golden Deer Hair"
          ]
        },
        "mengde.fe3h.mischair": {
          name: [
            "FE3H Misc Hair"
          ]
        }
      }
    },
    "merthsoft.expandedcontextmenus": {
      loadAfter: {
        "brrainz.reversecommands": {
          name: [
            "Reverse Commands"
          ]
        }
      }
    },
    "merthsoft.expandozone": {
      loadBefore: {
        "vendan.legodude17.bsd.update": {
          comment: [
            "If you use Better Stockpile Designator , you need to put Expando Zone before it in the load order, or the button won't be available. Expando Zones won't inherit the handling that BSD provides, but it'll at least work as it would with an otherwise vanilla game."
          ],
          name: [
            "Better Stockpile Designator 1.3+"
          ]
        }
      }
    },
    "milknoggins114.milkhretexture": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          comment: [
            "texture conflict"
          ],
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "mireia.bodies": {
      loadAfter: {
        "ryflamer.hdpawntextures": {
          name: [
            "[Ry]HD Pawn Textures"
          ]
        },
        "ryflamer.hdpawntextures.har": {
          name: [
            "[Ry]HD Pawn Textures(HAR Edition)"
          ]
        },
        "tenthwit.apparel": {
          comment: [
            "beautiful bodies, no is working"
          ],
          name: [
            "Retextured Apparel"
          ]
        }
      }
    },
    "mlie.10xcarryingcapacity": {
      loadAfter: {
        "smashphil.carrycapacityfixed": {
          name: [
            "Carry Capacity Fixed"
          ]
        },
        "vanya.tools.bulkcarrier": {
          name: [
            "Bulk Carrier"
          ]
        }
      }
    },
    "mlie.apothecary": {
      loadAfter: {
        "dizzy.seedsplease": {
          name: [
            "SeedsPlease: Dizzy Fork"
          ]
        }
      }
    },
    "mlie.askbeforeenter": {
      loadAfter: {
        "iforgotmysocks.caravanadventures": {
          comment: [
            '"Ask before enter"-popup not appearing'
          ],
          name: [
            "Caravan Adventures"
          ]
        },
        "mlie.morefactioninteraction": {
          comment: [
            '"Ask before enter"-popup not appearing'
          ],
          name: [
            "More Faction Interaction (Continued)"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          comment: [
            '"Ask before enter"-popup not appearing'
          ],
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.settlersmodule": {
          comment: [
            '"Ask before enter"-popup not appearing'
          ],
          name: [
            "Vanilla Factions Expanded - Settlers"
          ]
        },
        "oskarpotocki.vfe.classical": {
          comment: [
            '"Ask before enter"-popup not appearing'
          ],
          name: [
            "Vanilla Factions Expanded - Classical"
          ]
        },
        "oskarpotocki.vfe.pirates": {
          comment: [
            '"Ask before enter"-popup not appearing'
          ],
          name: [
            "Vanilla Factions Expanded - Pirates"
          ]
        },
        "oskarpotocki.vfe.vikings": {
          comment: [
            '"Ask before enter"-popup not appearing'
          ],
          name: [
            "Vanilla Factions Expanded - Vikings"
          ]
        },
        "sjaak31367.zoologicaltradercaravans": {
          comment: [
            '"Ask before enter"-popup not appearing'
          ],
          name: [
            "Zoological Trader Caravans"
          ]
        },
        "vanillaexpanded.vfea": {
          comment: [
            '"Ask before enter"-popup not appearing'
          ],
          name: [
            "Vanilla Factions Expanded - Ancients"
          ]
        }
      }
    },
    "mlie.badleathercategory": {
      loadAfter: {
        "scorpio.optimizationleathers": {
          comment: [
            "Otherwise Bad leather tries to count non-existent leather that optimisation removes"
          ],
          name: [
            "Optimization: Leathers - C# Edition"
          ]
        }
      }
    },
    "mlie.badmeatcategory": {
      loadAfter: {
        "seohyeon.optimizationmeats": {
          comment: [
            'Spams "Looked for nonexistent key Meat_[ANY_ALIEN_MEAT]" in counted resources otherwise, because Optimization removes them'
          ],
          name: [
            "Optimization: Meats - C# Edition"
          ]
        }
      }
    },
    "mlie.bettermessageplacement": {
      loadAfter: {
        "gondragon.uinotincluded": {
          comment: [
            "For correct message placement"
          ],
          name: [
            "UI Not Included: Customizable UI Overhaul"
          ]
        }
      }
    },
    "mlie.concrete": {
      loadAfter: {
        "ceteam.combatextended": {
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        }
      }
    },
    "mlie.customprisonerinteractions": {
      loadAfter: {
        "crazedmonkey231.spread.the.word": {
          comment: [
            "Load before CPI or extra options are missing"
          ],
          name: [
            "Spread The Word"
          ]
        }
      }
    },
    "mlie.cyberneticwarfare": {
      loadBefore: {
        "ykara.epoe": {
          name: [
            "Expanded Prosthetics and Organ Engineering"
          ]
        }
      },
      loadAfter: {
        "ceteam.combatextended": {
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        },
        "vanillaexpanded.vappe": {
          name: [
            "Vanilla Apparel Expanded"
          ]
        },
        "vanillaexpanded.vwe": {
          name: [
            "Vanilla Weapons Expanded"
          ]
        },
        "vanillaexpanded.vweq": {
          name: [
            "Vanilla Weapons Expanded - Quickdraw"
          ]
        }
      }
    },
    "mlie.desynchronized": {
      loadAfter: {
        "orion.hospitality": {
          name: [
            "Hospitality"
          ]
        }
      }
    },
    "mlie.lessarbitrarysurgery": {
      loadAfter: {
        "com.prostheticnomissingbodyparts.rimworld.mod": {
          comment: [
            "Mod works best when loaded after prosthetic mods"
          ],
          name: [
            "Prosthetic No Missing Body Parts"
          ]
        },
        "tarojun.epoeforked.alienexpansionpatcher": {
          comment: [
            "Mod works best when loaded after prosthetic mods"
          ],
          name: [
            "EPOE-Forked: Alien expansion + patcher"
          ]
        },
        "vat.epoeforked": {
          comment: [
            "Mod works best when loaded after prosthetic mods"
          ],
          name: [
            "Expanded Prosthetics and Organ Engineering - Forked"
          ]
        }
      }
    },
    "mlie.modcheck": {
      loadBefore: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        }
      },
      loadAfter: {
        "brrainz.harmony": {
          name: [
            "Harmony"
          ]
        },
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "mlie.npcbonus": {
      loadAfter: {
        "albion.sparklingworlds.full": {
          comment: [
            "Faction mod should be placed above NPC Bonus"
          ],
          name: [
            "Sparkling Worlds - Full Mod"
          ]
        },
        "com.yayo.racequestpawn": {
          name: [
            "Real Faction Guest"
          ]
        },
        "factioncontrol.kv.rw": {
          name: [
            "[KV] Faction Control"
          ]
        },
        "mlie.callofcthulhufactions": {
          name: [
            "Call of Cthulhu - Factions (Continued)"
          ]
        },
        "mlie.pirates": {
          name: [
            "Pirates! (Continued)"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.settlersmodule": {
          name: [
            "Vanilla Factions Expanded - Settlers"
          ]
        },
        "oskarpotocki.vfe.insectoid": {
          name: [
            "Vanilla Factions Expanded - Insectoids"
          ]
        },
        "oskarpotocki.vfe.mechanoid": {
          name: [
            "Vanilla Factions Expanded - Mechanoids"
          ]
        },
        "oskarpotocki.vfe.vikings": {
          name: [
            "Vanilla Factions Expanded - Vikings"
          ]
        },
        "sharpedo.kenshishek": {
          name: [
            "Kenshi Shek Race"
          ]
        },
        "sharpedo.kenshiskeletons": {
          name: [
            "Kenshi Skeleton Race"
          ]
        }
      }
    },
    "mlie.npdtiers": {
      loadBefore: {
        "rimfridge.kv.rw": {
          name: [
            "[KV] RimFridge",
            "RimFridge Updated"
          ]
        }
      }
    },
    "mlie.pickupandhaul": {
      loadBefore: {
        "mlie.stockpilestacklimit": {
          name: [
            "Stockpile Stack Limit (Continued)"
          ]
        }
      }
    },
    "mlie.regrowthexpandedworldgeneration": {
      loadAfter: {
        "mlie.roadsoftherim": {
          comment: [
            "When used with both these mods at the same time, EWG needs to be put last"
          ],
          name: [
            "Roads of the Rim (Continued)"
          ]
        },
        "oblitus.mylittleplanet": {
          comment: [
            "When used with both these mods at the same time, EWG needs to be put last"
          ],
          name: [
            "My Little Planet"
          ]
        }
      }
    },
    "mlie.rftribalpawnnames": {
      loadAfter: {
        "hol.words": {
          name: [
            "More Descriptive Words and Names"
          ]
        }
      }
    },
    "mlie.rimquest": {
      loadAfter: {
        "orion.hospitality": {
          name: [
            "Hospitality"
          ]
        }
      }
    },
    "mlie.somelikeitrotten": {
      loadBefore: {
        "spdskatr.projectrimfactory": {
          name: [
            "Project RimFactory Revived"
          ]
        }
      }
    },
    "mlie.swords": {
      loadAfter: {
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        }
      }
    },
    "mlie.thewitchertrials": {
      loadAfter: {
        "mlie.apothecary": {
          name: [
            "Apothecary (Continued)"
          ]
        }
      }
    },
    "mlie.tradeableaipersonacore": {
      loadBefore: {
        "earthyturtle.letstrade": {
          name: [
            "Let's Trade!"
          ]
        }
      }
    },
    "mlie.variousspaceshipchunk": {
      loadAfter: {
        "shavius.variousspaceshipchunk.zh": {
          name: [
            "Various Space Ship Chunk \u66F4\u591A\u98DE\u8239\u6B8B\u9AB8\u7B80\u7E41\u6C49\u5316\u5305"
          ]
        }
      }
    },
    "mlie.xndcarpentertables": {
      loadBefore: {
        "yrtwof.everythingtable": {
          comment: [
            "EverythingTable first makes Carpenter Table have no bills"
          ],
          name: [
            "EverythingTable"
          ]
        }
      }
    },
    "mlie.xndnocturnalanimals": {
      loadBefore: {
        "oskarpotocki.vanillafactionsexpanded.core": {
          comment: [
            "Fix a bug where all the animals are set to diurnal"
          ],
          name: [
            "Vanilla Expanded Framework"
          ]
        }
      },
      loadAfter: {
        "ludeon.rimworld": {
          comment: "Always Load After Game",
          name: "RimWorld"
        },
        "ludeon.rimworld.anomaly": {
          comment: "Always Load After DLC",
          name: "RimWorld - Anomaly"
        },
        "ludeon.rimworld.biotech": {
          comment: "Always Load After DLC",
          name: "RimWorld - Biotech"
        },
        "ludeon.rimworld.ideology": {
          comment: "Always Load After DLC",
          name: "RimWorld - Ideology"
        },
        "ludeon.rimworld.odyssey": {
          comment: "Always Load After DLC",
          name: "RimWorld - Odyssey"
        },
        "ludeon.rimworld.royalty": {
          comment: "Always Load After DLC",
          name: "RimWorld - Royalty"
        }
      }
    },
    "mlie.xndtinytweaks": {
      loadBefore: {
        "cozarkian.varietymattersimproved": {
          comment: [
            "fixes missing variety bar and no mood change"
          ],
          name: [
            "Variety Matters Improved"
          ]
        }
      }
    },
    "mlie.yayoscombat3": {
      loadBefore: {
        "daniledman.combatupdate": {
          comment: [
            "Overrides some of the settings of Yayo's Combat"
          ],
          name: [
            "Combat Update 1.4"
          ]
        },
        "dra.yayocombatwarcaskets": {
          comment: [
            "Dependant on Yayo's Combat 3"
          ],
          name: [
            "Yayo's Combat Warcaskets"
          ]
        }
      },
      loadAfter: {
        "owlchemist.tacticowl": {
          comment: "Should be loaded after Dual wield Mods.",
          name: "Tacticowl (temporary beta)"
        }
      }
    },
    "mrkociak.archoart": {
      loadAfter: {
        "teok25.archotechexpanded": {
          name: [
            "Archotech Expanded"
          ]
        },
        "vanillaexpanded.vfeart": {
          name: [
            "Vanilla Furniture Expanded - Art"
          ]
        }
      }
    },
    "mrkociak.ishipthose2archomods": {
      loadAfter: {
        "biscuit.archotechplus.20": {
          name: [
            "Archotech+"
          ]
        },
        "mlie.archotechplus": {
          name: [
            "Archotech+ (Continued)"
          ]
        },
        "teok25.archotechexpanded": {
          name: [
            "Archotech Expanded"
          ]
        }
      }
    },
    "mrkociak.morearchotechstuffandthingsreupload": {
      loadAfter: {
        "mse2.core": {
          name: [
            "Medical System Expansion 2"
          ]
        }
      }
    },
    "mrkociak.morewthmechimplants": {
      loadBefore: {
        "rimsenal.federation": {
          name: [
            "Rimsenal - Federation Faction Pack"
          ]
        }
      }
    },
    "mrkociak.stargateretexture": {
      loadAfter: {
        "ccyt.stargatesmod": {
          comment: [
            "Retexture should be loaded after the mod that it retextures"
          ],
          name: [
            "Stargates!"
          ]
        }
      }
    },
    "mrkociak.yetanotherprostheticexpansionmodcore": {
      loadAfter: {
        "kentington.saveourship2": {
          comment: [
            "Autothor recommends that  you load after "
          ],
          name: [
            "Save Our Ship 2"
          ]
        }
      }
    },
    "mse2.core": {
      loadAfter: {
        "vat.epoeforked": {
          name: [
            "Expanded Prosthetics and Organ Engineering - Forked"
          ]
        }
      }
    },
    "n7huntsman.ceramics": {
      loadAfter: {
        "nanoce.glasslights": {
          name: [
            "Glass+Lights"
          ]
        },
        "rainbeauhflambe898.qrfshconcretehq1v0s": {
          name: [
            "[RF] Concrete [1.0]"
          ]
        }
      }
    },
    "nals.compatiblebody2": {
      loadBefore: {
        "nals.realisticbody": {
          comment: [
            "Order recommended by mod author"
          ],
          name: [
            "[NL] Realistic Body"
          ]
        }
      },
      loadAfter: {
        "nals.facialanimation": {
          comment: [
            "Order recommended by mod author"
          ],
          name: [
            "[NL] Facial Animation - WIP"
          ]
        },
        "nals.facialanimationexperimentals": {
          comment: [
            "Order recommended by mod author"
          ],
          name: [
            "[NL] Facial Animation - Experimentals"
          ]
        }
      }
    },
    "nals.facialanimation": {
      loadBefore: {
        "daemon976.facialanimationplus": {
          name: [
            "Nals Facial Animation for HAR"
          ]
        },
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        },
        "velc.hatsdisplayselection": {
          name: [
            "Hats Display Selection"
          ]
        }
      },
      loadAfter: {
        "killface.facialstuff": {
          name: [
            "Facial Stuff 1.1"
          ]
        },
        "psychodoser.rimface.reuploadedby.ohgodspidersno": {
          name: [
            "RimFace for Facial Stuff 1.1"
          ]
        }
      }
    },
    "nals.facialanimationexperimentals": {
      loadBefore: {
        "erdelf.humanoidalienraces": {
          comment: [
            "Per mod author this needs to be before to work correctly"
          ],
          name: [
            "Humanoid Alien Races"
          ]
        }
      },
      loadAfter: {
        "nals.facialanimation": {
          comment: [
            "Per mod author this needs to be after to work correctly"
          ],
          name: [
            "[NL] Facial Animation - WIP"
          ]
        }
      }
    },
    "nalsnoir.apparelpaperpattern": {
      loadBefore: {
        "nalsnoir.appcompatiblebody2": {
          comment: [
            "mod author recommendation from the steam page"
          ],
          name: [
            "[NL] Apparel Paper Pattern for Compatible Body 2"
          ]
        }
      },
      loadAfter: {
        "nals.compatiblebody2": {
          comment: [
            "mod author recommendation from the steam page"
          ],
          name: [
            "[NL] Compatible Body 2"
          ]
        },
        "nals.realisticbody": {
          comment: [
            "mod author recommendation from the steam page"
          ],
          name: [
            "[NL] Realistic Body"
          ]
        }
      }
    },
    "namsan199.thehbirdshandhthehbeeshrbsehedition": {
      loadAfter: {
        "dylan.alienchildrencompatibility": {
          name: [
            "Alien Children Compatibility"
          ]
        },
        "dylan.csl": {
          name: [
            "Children, school and learning"
          ]
        },
        "rah.rbse": {
          name: [
            "Rah's Bionics and Surgery Expansion"
          ]
        }
      }
    },
    "neceros.androidsexpanded": {
      loadAfter: {
        "chjees.androids": {
          name: [
            "Androids"
          ]
        }
      }
    },
    "neceros.badcanbegood": {
      loadBefore: {
        "moloy559.moloytraits": {
          name: [
            "Moloy Traits"
          ]
        }
      },
      loadAfter: {
        "individuality.cnlangpack": {
          name: [
            "[SYR] Individuality \u7B80\u4E2D\u7FFB\u8BD1"
          ]
        },
        "syrchalis.individuality": {
          name: [
            "[SYR] Individuality"
          ]
        },
        "vanillaexpanded.vanillatraitsexpanded": {
          name: [
            "Vanilla Traits Expanded"
          ]
        }
      }
    },
    "neceros.srtserealismpatch": {
      loadBefore: {
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      },
      loadAfter: {
        "smashphil.neceros.srtsexpanded": {
          name: [
            "SRTS Expanded"
          ]
        }
      }
    },
    "neceros.srtsesimplematerials": {
      loadAfter: {
        "neceros.srtserealismpatch": {
          name: [
            "SRTS Expanded Realism Patch"
          ]
        },
        "smashphil.neceros.srtsexpanded": {
          name: [
            "SRTS Expanded"
          ]
        }
      }
    },
    "neronix17.halo": {
      loadAfter: {
        "saucypigeon.pawnbadge": {
          name: [
            "Pawn Badge Fan Fork",
            "Pawn Badge Fan Fork [Adopted]"
          ]
        }
      }
    },
    "neronix17.retexture.charactereditor": {
      loadAfter: {
        "void.charactereditor.unofficial": {
          comment: [
            "Dependency on original character editor"
          ],
          name: [
            "Character Editor v1.4 (unofficial)"
          ]
        }
      }
    },
    "neronix17.toolbox": {
      loadBefore: {
        "brrainz.achtung": {
          name: [
            "Achtung!"
          ]
        },
        "neronix17.halo": {
          name: [
            "[O21] Halo"
          ]
        },
        "neronix17.stargate.core": {
          name: [
            "[O21] Stargate"
          ]
        },
        "neronix17.starwars.core": {
          name: [
            "[O21] Outer Rim - Core"
          ]
        },
        "neronix17.starwars.culture.chiss": {
          name: [
            "[O21] Outer Rim - Csilla"
          ]
        },
        "neronix17.starwars.culture.mandalore": {
          name: [
            "[O21] Outer Rim - Mandalore"
          ]
        },
        "neronix17.starwars.culture.moncala": {
          name: [
            "[O21] Outer Rim - Mon Cala"
          ]
        },
        "neronix17.starwars.era.clonewars": {
          name: [
            "[O21] Outer Rim - Clone Wars"
          ]
        },
        "neronix17.starwars.era.oldrepublic": {
          name: [
            "[O21] Outer Rim - Old Republic"
          ]
        },
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        }
      },
      loadAfter: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        },
        "latta.fsharp.core": {
          name: [
            "FSharp.Core"
          ]
        }
      }
    },
    "neronix17.tweaksgalore": {
      loadBefore: {
        "vanillaexpanded.vmemese": {
          comment: [
            'Incompatible with the "No Meme Limit" tweak'
          ],
          name: [
            "Vanilla Ideology Expanded - Memes and Structures"
          ]
        }
      },
      loadAfter: {
        "avilmask.commonsense": {
          comment: [
            `Fix "Colonists Don't Carry Food"`,
            `Lets "Colonists Don't Carry Food" option function.`
          ],
          name: [
            "Common Sense"
          ]
        },
        "yoann.commonsenseopportunisticcleaningpatch": {
          comment: [
            `Lets "Colonists Don't Carry Food" option function.`
          ],
          name: [
            "Common Sense - opportunistic cleaning patch"
          ]
        }
      }
    },
    "netzachsloth.arimworldofmagic.dreadnecromancerclass_copy": {
      loadBefore: {
        "zh.arimworldofmagic.dreadnecromancerclass": {
          name: [
            "A RimWorld of Magic - Dread Necromancer Class\u7B80\u7E41\u4E2D\u6587\u6C49\u5316\u5305"
          ]
        }
      }
    },
    "nif.nearmare.engtranslation": {
      loadAfter: {
        "ayameduki.harnearmare": {
          name: [
            "[1.4]Nearmare Race",
            "Nearmare Race 1.4(unofficial)"
          ]
        }
      }
    },
    "niilo007.niilosqol": {
      loadAfter: {
        "blues.shortcircuit": {
          comment: [
            "Needs to be loaded before Niilo's QOL else an error pops up when used with RT fuse"
          ],
          name: [
            "Short Circuit Blues"
          ]
        }
      }
    },
    "nilchei.personalitytrait": {
      loadAfter: {
        "syrchalis.traitvalue": {
          comment: [
            "as instructed on steam "
          ],
          name: [
            "[SYR] Trait Value"
          ]
        }
      }
    },
    "notfood.seedsplease": {
      loadBefore: {
        "blazenclaw.seedspleasempp": {
          name: [
            "SeedsPlease: Megapatch Project"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        },
        "shadow.spaiomegapatch": {
          name: [
            "SeedsPlease: All-In-One Megapatch"
          ]
        }
      }
    },
    "notooshabby.awesomeinventory": {
      loadAfter: {
        "vanillaexpanded.vappe": {
          name: [
            "Vanilla Apparel Expanded"
          ]
        },
        "vanillaexpanded.varme": {
          name: [
            "Vanilla Armour Expanded"
          ]
        },
        "vanillaexpanded.vhe": {
          name: [
            "Vanilla Hair Expanded"
          ]
        },
        "vanillaexpanded.vwe": {
          name: [
            "Vanilla Weapons Expanded"
          ]
        }
      }
    },
    "notooshabby.awesomeinventoryforked": {
      loadAfter: {
        "sandy.rpgstyleinventory.avilmask.revamped": {
          comment: [
            "If RPG Style Inventory Revamped is not installed - AI 1.3 Forked will instead use the code from the now obsolete (Sep 2020) custom fork of RPG Style Inventory that NotooShabby used."
          ],
          name: [
            "RPG Style Inventory Revamped"
          ]
        }
      }
    },
    "notooshabby.rocketman": {
      loadBottom: {
        value: true
      }
    },
    "notooshabby166.vanillahanimalshexpandedhuhpatchhpackqces": {
      loadAfter: {
        "ceteam.combatextended": {
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        }
      }
    },
    "nowano.calloutextension": {
      loadAfter: {
        "captainmuscles.callouts": {
          name: [
            "Callouts"
          ]
        },
        "jaxe.bubbles": {
          name: [
            "Interaction Bubbles",
            "Interaction Bubbles [1.3]"
          ]
        }
      }
    },
    "nugerumon.iwantincest": {
      loadAfter: {
        "nugerumon.romancetweaksmoreoptions": {
          name: [
            ""
          ]
        },
        "rim.job.world": {
          name: [
            ""
          ]
        }
      }
    },
    "nugerumon.justpolyamory": {
      loadAfter: {
        "simple.polygamy": {
          name: [
            ""
          ]
        }
      }
    },
    "nunahuralshamikh.medmed": {
      loadAfter: {
        "fluffy.pharmacist": {
          name: [
            "Pharmacist",
            "Pharmacist (Forked)",
            "Pharmacist Temporary 1.4 Update"
          ]
        }
      }
    },
    "odeum.biomeskit": {
      loadBefore: {
        "biomesteam.biomescore": {
          name: [
            "Biomes! Core"
          ]
        }
      }
    },
    "odeum.wmbp": {
      loadBefore: {
        "biomesteam.biomescore": {
          name: [
            "Biomes! Core"
          ]
        }
      }
    },
    "ogliss.admech.armoury": {
      loadAfter: {
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        },
        "qx.astramilitarum": {
          name: [
            "Astra Militarum Imperial Guard Core Mod v2.41"
          ]
        },
        "qx.astramilitarum.factions": {
          name: [
            "Astra Militarum Imperial Guard Factions Mod v2.3"
          ]
        },
        "qx.astramilitarum.servoskull": {
          name: [
            "Astra Militarum Imperial Guard ServoSkull Addon Mod v1.6"
          ]
        },
        "qx.astramilitarum.turrets": {
          name: [
            "Astra Militarum Imperial Guard Turret Addon Mod v2.0"
          ]
        }
      }
    },
    "ogliss.easyextraapparellayers": {
      loadBefore: {
        "vanillaexpanded.vappe": {
          name: [
            "Vanilla Apparel Expanded"
          ]
        },
        "vanillaexpanded.varme": {
          name: [
            "Vanilla Armour Expanded"
          ]
        },
        "vanillaexpanded.vhe.beards": {
          name: [
            "Vanilla Hair Expanded - Beards"
          ]
        }
      }
    },
    "ogliss.mythos.diseasesoverhauled": {
      loadAfter: {
        "ogliss.mythos.extendedhumanbodysimulation": {
          name: [
            "Extended Human Body Simulation"
          ]
        },
        "vat.epoeforked": {
          name: [
            "Expanded Prosthetics and Organ Engineering - Forked"
          ]
        }
      }
    },
    "ogliss.mythos.extendedhumanbodysimulation": {
      loadAfter: {
        "ykara.epoe": {
          name: [
            "Expanded Prosthetics and Organ Engineering"
          ]
        }
      }
    },
    "ogliss.thewhitecrayon.quarry": {
      loadAfter: {
        "sarg.alphabiomes": {
          comment: [
            "Reference error for TerrainDef GU_RedQuartzBase."
          ],
          name: [
            "Alpha Biomes"
          ]
        }
      }
    },
    "ogliss.ykara.harvesteverything": {
      loadBefore: {
        "smuffle.harvestorganspostmortem": {
          name: [
            "Harvest Organs Post Mortem"
          ]
        }
      }
    },
    "oldking.multibedroyaltypatch": {
      loadAfter: {
        "meltup.polyamorybeds.vanilla": {
          name: [
            "Polyamory Beds (Vanilla Edition)",
            "\u041F\u043E\u043B\u0438\u0430\u043C\u0443\u0440\u043D\u044B\u0435 \u043A\u0440\u043E\u0432\u0430\u0442\u0438 (\u0412\u0430\u043D\u0438\u043B\u044C\u043D\u0430\u044F \u0432\u0435\u0440\u0441\u0438\u044F)"
          ]
        }
      }
    },
    "onyxae.dragonsdescent": {
      loadAfter: {
        "roolo.giddyupcore": {
          comment: [
            "Load after"
          ],
          name: [
            "Giddy-up! Core"
          ]
        }
      }
    },
    "opa.allspecialistscanwork": {
      loadAfter: {
        "sarg.alphamemes": {
          comment: [
            "Must be placed after Alpha Memes to apply to Alpha Memes memes."
          ],
          name: [
            "Alpha Memes"
          ]
        },
        "vanillaexpanded.vmemese": {
          comment: [
            "Must be placed after VIE: Memes and Structures to apply to VIE: Memes and Structures memes."
          ],
          name: [
            "Vanilla Ideology Expanded - Memes and Structures"
          ]
        }
      }
    },
    "oreo.revampavali": {
      loadAfter: {
        "erisss.ksisa.avali": {
          name: [
            "Avali Continued [1.1]",
            "Avali Continued [1.2]"
          ]
        }
      }
    },
    "orion.hospitality": {
      loadAfter: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        },
        "mlie.morefactioninteraction": {
          name: [
            "More Faction Interaction (Continued)"
          ]
        }
      }
    },
    "orion.therapy": {
      loadBefore: {
        "weilbyte.snapout": {
          name: [
            "Snap Out!"
          ]
        }
      }
    },
    "oskarpotocki.vanillaexpanded.royaltypatches": {
      loadBefore: {
        "teok25.dark.braziers": {
          name: [
            "Dark Braziers"
          ]
        }
      }
    },
    "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
      loadAfter: {
        "codyspring.vtexeme": {
          name: [
            "Vanilla Textures Expanded - Mod Expansion"
          ]
        },
        "deon.royaltytexturesexpanded": {
          name: [
            "Royalty Textures Expanded"
          ]
        },
        "vanillaexpanded.vwe": {
          comment: [
            "rule from mod's Manifest.xml",
            "The in-game mod manager says it needs to load after.",
            "Use Weapons from V.W.E."
          ],
          name: [
            "Vanilla Weapons Expanded"
          ]
        }
      }
    },
    "oskarpotocki.vfe.pirates": {
      loadAfter: {
        "vanillaexpanded.vwel": {
          comment: [
            "Needs to be after Laser"
          ],
          name: [
            "Vanilla Weapons Expanded - Laser"
          ]
        }
      }
    },
    "otyoty.nudepatchforrimnudeworld.unofficialupdate": {
      loadAfter: {
        "shauaputa.rimnudeworld": {
          name: [
            ""
          ]
        }
      }
    },
    "overlordsos.rabbieenglishpatch": {
      loadBefore: {
        "runnelatki.rabbieracemod": {
          name: [
            "Rabbie The Moonrabbit race"
          ]
        }
      }
    },
    "owlchemist.badhygienelite": {
      loadAfter: {
        "dubwise.dubsbadhygiene": {
          name: [
            "Dubs Bad Hygiene"
          ]
        }
      }
    },
    "owlchemist.barelyvisiblespots": {
      loadAfter: {
        "tradingcontrol.common.core": {
          name: [
            "Trading Control"
          ]
        },
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "owlchemist.bettervanillamasking": {
      loadBefore: {
        "airetexture.core": {
          comment: [
            "AI Upscaled Textures overrides some mask textures. Loading it after prevents warning saying that texture size doesn't match mask size"
          ],
          name: [
            "AI Upscaled Textures - Core"
          ]
        }
      }
    },
    "owlchemist.fridgeutilities": {
      loadBefore: {
        "jangodsoul.simplestorage.ref": {
          comment: [
            "Owlchemist's Fridge can also be used as [JDS]Refrigeration dependency as stated in workshop description"
          ],
          name: [
            "[JDS] Simple Storage - Refrigeration"
          ]
        }
      }
    },
    "owlchemist.optimizationmeats": {
      loadAfter: {
        "sarg.alphaanimals": {
          name: [
            "Alpha Animals"
          ]
        },
        "sarg.geneticrimalphaanimals": {
          name: [
            "GeneticRim Alpha Animals Patch"
          ]
        },
        "sarg.magicalmenagerie": {
          name: [
            "Alpha Mythology"
          ]
        },
        "vanillaexpanded.vaeas": {
          name: [
            "Vanilla Animals Expanded \u2014 Arid Shrubland"
          ]
        },
        "vanillaexpanded.vaeau": {
          name: [
            "Vanilla Animals Expanded \u2014 Australia"
          ]
        },
        "vanillaexpanded.vaebf": {
          name: [
            "Vanilla Animals Expanded \u2014 Boreal Forest"
          ]
        },
        "vanillaexpanded.vaecd": {
          name: [
            "Vanilla Animals Expanded \u2014 Cats and Dogs"
          ]
        },
        "vanillaexpanded.vaed": {
          name: [
            "Vanilla Animals Expanded \u2014 Desert"
          ]
        },
        "vanillaexpanded.vaeed": {
          name: [
            "Vanilla Animals Expanded \u2014 Extreme Desert"
          ]
        },
        "vanillaexpanded.vaeis": {
          name: [
            "Vanilla Animals Expanded \u2014 Ice Sheet"
          ]
        },
        "vanillaexpanded.vaet": {
          name: [
            "Vanilla Animals Expanded \u2014 Tundra"
          ]
        },
        "vanillaexpanded.vaetr": {
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Rainforest"
          ]
        },
        "vanillaexpanded.vaets": {
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Swamp"
          ]
        }
      }
    },
    "owlchemist.perspectivedoors": {
      loadAfter: {
        "aoba.fortress.neolithic": {
          comment: [
            "Load P:D aftert to patch weird door prespectives"
          ],
          name: [
            "Fortifications - Neolithic"
          ]
        },
        "dubwise.dubsbadhygiene": {
          comment: [
            "Load P:D aftert to patch weird door prespectives"
          ],
          name: [
            "Dubs Bad Hygiene"
          ]
        },
        "heis.edo.themed.expansion": {
          comment: [
            "Load P:D aftert to patch weird door prespectives"
          ],
          name: [
            "Edo Themed Expansion"
          ]
        },
        "jecrell.doorsexpanded": {
          comment: [
            "Load P:D aftert to patch weird door prespectives"
          ],
          name: [
            "Doors Expanded",
            "Doors Expanded (Dev)"
          ]
        },
        "jgh.door": {
          comment: [
            "Load P:D aftert to patch weird door prespectives"
          ],
          name: [
            "Doors Expanded retexture"
          ]
        },
        "nanoce.glasslights": {
          comment: [
            "Load P:D aftert to patch weird door prespectives"
          ],
          name: [
            "Glass+Lights"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.settlersmodule": {
          comment: [
            "Load P:D aftert to patch weird door prespectives"
          ],
          name: [
            "Vanilla Factions Expanded - Settlers"
          ]
        },
        "rimeffect.core": {
          comment: [
            "Load P:D aftert to patch weird door prespectives"
          ],
          name: [
            "Rim-Effect: Core"
          ]
        },
        "vanillaexpanded.vfearchitect": {
          comment: [
            "Load P:D aftert to patch weird door prespectives"
          ],
          name: [
            "Vanilla Furniture Expanded - Architect"
          ]
        },
        "vanillaexpanded.vtexvariations": {
          comment: [
            "Load P:D aftert to patch weird door prespectives"
          ],
          name: [
            "Vanilla Textures Expanded - Variations"
          ]
        },
        "wemd.reinforceddoors": {
          comment: [
            "Load P:D aftert to patch weird door prespectives"
          ],
          name: [
            "[WD] Reinforced Doors"
          ]
        }
      }
    },
    "owlchemist.seedspleaselite": {
      loadAfter: {
        "regrowth.botr.aspenforest": {
          name: [
            "ReGrowth: Aspen"
          ]
        },
        "regrowth.botr.borealforestexpansion": {
          name: [
            "ReGrowth: Boreal"
          ]
        },
        "regrowth.botr.coldbogexpansion": {
          name: [
            ""
          ]
        },
        "regrowth.botr.core": {
          name: [
            "ReGrowth: Core"
          ]
        },
        "regrowth.botr.desertexpansion": {
          name: [
            "ReGrowth: Desert Expansion"
          ]
        },
        "regrowth.botr.temperateforestexpansion": {
          name: [
            "ReGrowth: Temperate"
          ]
        },
        "regrowth.botr.tundraexpansion": {
          name: [
            "ReGrowth: Tundra"
          ]
        },
        "regrowth.botr.wastelands": {
          name: [
            "ReGrowth: Wastelands"
          ]
        },
        "yoann.regrowthungrowablepatch": {
          name: [
            "ReGrowth Ungrowable Patch"
          ]
        }
      }
    },
    "p0xmod.advbionicproduction": {
      loadAfter: {
        "gt.sam.glittertech.unofficial": {
          name: [
            ""
          ]
        }
      }
    },
    "paladin128.trhbrewinghandhalcoholhexpandedhpcehpatchq": {
      loadAfter: {
        "tr239.q1v0shtrhbrewinghandhalcoholhexpanded": {
          name: [
            "[1.0] TR brewing and alcohol expanded"
          ]
        }
      }
    },
    "paladin149.trhpatchhforhseedsplease": {
      loadAfter: {
        "tr125.q1v0shtrhcottonhandhdevilstrandhreworked": {
          name: [
            "[1.0] TR Cotton and Devilstrand reworked"
          ]
        }
      }
    },
    "paladin165.qjdsshsimplyhstoragehpnerfhpatchq": {
      loadAfter: {
        "jangodsoul.simplestorage": {
          name: [
            "[JDS] Simple Storage"
          ]
        }
      }
    },
    "paladin363.qzscustomhpatches": {
      loadAfter: {
        "dubwise.rimatomics": {
          name: [
            "Dubs Rimatomics"
          ]
        },
        "haplo.miscellaneous.beesnhoney": {
          name: [
            "Misc. Bees'n'Honey"
          ]
        },
        "heremeus.medicaldissection": {
          name: [
            "Medical Dissection"
          ]
        },
        "knight.medicalivs": {
          name: [
            "Medical IVs"
          ]
        },
        "rikiki.miningco.alertspeaker": {
          name: [
            "MiningCo. Alert speaker"
          ]
        }
      }
    },
    "paladin403.sshresearchablehstathupgradeshpcehpatchq": {
      loadAfter: {
        "firefoxpdm.researchablestatupgrades": {
          name: [
            "SS Researchable Stat Upgrades (Reupload)",
            "Researchable Stat Upgrades Rewritten"
          ]
        }
      }
    },
    "patchesix.meatpackages": {
      loadAfter: {
        "derekbickley.legacytextureoverhaulfinal": {
          name: [
            "[LTO] Texture Overhaul"
          ]
        },
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "pelador.firewarden": {
      loadAfter: {
        "mlie.fireextinguisher": {
          name: [
            "Fire Extinguisher (Continued)"
          ]
        }
      }
    },
    "pelador143.jetpack": {
      loadBefore: {
        "jangodsoul.starwars.ddapvas": {
          name: [
            "[JDS] Star Wars The Mando and Paz Vizla Armor Set"
          ]
        },
        "jangodsoul.starwars.jabfas": {
          name: [
            "[JDS] Star Wars Jango and Boba Fett"
          ]
        }
      }
    },
    "peppsen.pmusic": {
      loadBefore: {
        "peppsen103.farhaway": {
          name: [
            "Far Away"
          ]
        },
        "peppsen104.stayhstrong": {
          name: [
            "Stay Strong"
          ]
        },
        "peppsen126.rise": {
          name: [
            "Rise"
          ]
        },
        "peppsen180.lovelyhday": {
          name: [
            "Lovely Day"
          ]
        },
        "peppsen190.longhwayhhome": {
          name: [
            "Long Way Home"
          ]
        },
        "peppsen214.neverhforgotten": {
          name: [
            "Never Forgotten"
          ]
        }
      }
    },
    "petetimessix.simplesidearms": {
      loadAfter: {
        "brrainz.harmony": {
          comment: [
            "Still Requires Harmon does NOT require HugsLib anymore though."
          ],
          name: [
            "Harmony"
          ]
        }
      }
    },
    "phoenix.vanillasolarsheild": {
      loadAfter: {
        "ratys.rtsolarflareshield": {
          name: [
            "RT Solar Flare Shield"
          ]
        }
      }
    },
    "pikes.harvesteverybodyparts": {
      loadBefore: {
        "atomicgu.harvestorganspostmortemzh": {
          name: [
            "Harvest_Organs_Post_Mortem_zh"
          ]
        },
        "smuffle.harvestorganspostmortem": {
          name: [
            "Harvest Organs Post Mortem"
          ]
        }
      }
    },
    "pirateby.harmony.optimizer": {
      loadBefore: {
        "ludeon.rimworld": {
          name: [
            ""
          ]
        }
      },
      loadAfter: {
        "brrainz.harmony": {
          name: [
            "Harmony"
          ]
        },
        "zetrith.prepatcher": {
          name: [
            ""
          ]
        }
      }
    },
    "poet.retexturedspots": {
      loadAfter: {
        "dracoix.zars.spots": {
          comment: [
            "Textures need to be loaded after the mod"
          ],
          name: [
            "ZARS Production Spots"
          ]
        },
        "tradingcontrol.common.core": {
          comment: [
            "Textures need to be loaded after the mod"
          ],
          name: [
            "Trading Control"
          ]
        },
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "primus.improvedvanometric": {
      loadAfter: {
        "vanillaexpanded.vfepower": {
          name: [
            "Vanilla Furniture Expanded - Power"
          ]
        }
      }
    },
    "primus.overwallnutrient": {
      loadBefore: {
        "neceros.cheeseweenies": {
          name: [
            "Cheese Weenies"
          ]
        }
      }
    },
    "primus.rebalancedvwecharge": {
      loadAfter: {
        "vanillaexpanded.vwe": {
          name: [
            "Vanilla Weapons Expanded"
          ]
        }
      }
    },
    "proxyer.desurgeries.dbhpatch": {
      loadAfter: {
        "proxyer.desurgeries.desurgeriescolor": {
          comment: [
            "Equivalent to DE surgeries, but with collors"
          ],
          name: [
            "DE Surgeries Color"
          ]
        }
      }
    },
    "proxyer.desurgeries.rbseonly": {
      loadBefore: {
        "proxyer.desurgeries.alphaanimalpatch": {
          name: [
            "DE Surgeries - Alpha Animals patch"
          ]
        },
        "proxyer.desurgeries.dbhpatch": {
          name: [
            "DE Surgeries - Dubs Bad Hygiene"
          ]
        }
      }
    },
    "proxyer.optionalicons4ai": {
      loadAfter: {
        "com.bymarcin.architecticons": {
          name: [
            "Architect Icons"
          ]
        }
      }
    },
    "psyche.kemomimihouse": {
      loadBefore: {
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        }
      }
    },
    "psychodoser.rimface.reuploadedby.ohgodspidersno": {
      loadBefore: {
        "radleyhsustaire346.rshpatchhforhrimfacehpfacialhstuffhversionq": {
          name: [
            "RS Patch for RimFace (Facial Stuff Version)"
          ]
        }
      },
      loadAfter: {
        "MOFSLBLECN209.rimfacehforhfacialhstuffh1v0": {
          name: [
            ""
          ]
        },
        "aelanna.eccentricextras.angelhairs": {
          name: [
            "Eccentric Extras - Angel Hairs"
          ]
        },
        "ameiro.animehairs": {
          name: [
            "Ameiro anime hairs"
          ]
        },
        "automatic.gradienthair": {
          name: [
            "Gradient Hair"
          ]
        },
        "botulinumglacius415.oqodsshmenshhairohfacialhstuffhpatchh": {
          name: [
            "'[Ods] Mens Hair' Facial Stuff Patch "
          ]
        },
        "cp.chicken.mitchell.hairstyles": {
          name: [
            "[CP] Chicken Mitchell - Hairstyles"
          ]
        },
        "cp.detailed.body.textures.ii": {
          name: [
            "[CP] Detailed Body Textures II"
          ]
        },
        "dzw.rimhairstylesmerged": {
          name: [
            "RimHair Styles Merged"
          ]
        },
        "edge.varietyhair": {
          name: [
            "Variety Hair 1.0+"
          ]
        },
        "gloomy.gloomyhairmk2": {
          name: [
            "Gloomy Hair mk2"
          ]
        },
        "gwhair.noface": {
          name: [
            "Gw hair mod [hair only]"
          ]
        },
        "lat.veehair": {
          name: [
            "Vee Hairs"
          ]
        },
        "lingluo.lovelyhairstyle": {
          name: [
            ""
          ]
        },
        "mengde.fe3h.ashenwolveshair": {
          name: [
            "FE3H Ashen Wolves Hair"
          ]
        },
        "mengde.fe3h.blackeagleshair": {
          name: [
            "FE3H Black Eagles Hair"
          ]
        },
        "mengde.fe3h.bluelionshair": {
          name: [
            "FE3H Blue Lions Hair"
          ]
        },
        "mengde.fe3h.goldendeerhair": {
          name: [
            "FE3H Golden Deer Hair"
          ]
        },
        "mengde.fe3h.mischair": {
          name: [
            "FE3H Misc Hair"
          ]
        },
        "nackbladinc.rimhair": {
          name: [
            "Nackblad Inc Rimhair"
          ]
        },
        "ods.hair.mens": {
          name: [
            "[Odz] Mens Hair "
          ]
        },
        "ods.hair.womens": {
          name: [
            "[Odz] Womens Hair "
          ]
        },
        "orion.xevarimhair": {
          name: [
            "Xeva's Rimhair"
          ]
        },
        "rimsenal.hair": {
          name: [
            "Rimsenal - Hair pack"
          ]
        },
        "riprusse.manhair": {
          name: [
            "Manly Hairstyles"
          ]
        },
        "rooboid.accessoryhair": {
          name: [
            "Roo's Accessory Hairstyles"
          ]
        },
        "rooboid.dreadlockhair": {
          name: [
            "Roo's Dreadlock Hairstyles"
          ]
        },
        "rooboid.glasseshair": {
          name: [
            "Roo's Glasses Hairstyles"
          ]
        },
        "spoonshortage.spoonshairmod": {
          name: [
            "Spoons Hair Mod"
          ]
        },
        "ssulunge.bbbodyhuman": {
          name: [
            "FemaleBB BodyType for Human"
          ]
        },
        "ssulunge.bbbodysupport": {
          name: [
            "FemaleBB BodyType Support"
          ]
        },
        "vanillaexpanded.vhe": {
          name: [
            "Vanilla Hair Expanded"
          ]
        },
        "vanya.agent.lolidrophairshop": {
          name: [
            "Lolidrop's hairshop"
          ]
        },
        "vanya.agent.moredetailbody": {
          name: [
            "[L]MoreDetailBody"
          ]
        },
        "won.hair": {
          name: [
            "Won hair_men"
          ]
        },
        "won2.hair": {
          name: [
            "Won hair_women "
          ]
        }
      }
    },
    "punkyroo.growanywhere": {
      loadAfter: {
        "dakkpasserida.animareplant": {
          comment: [
            "Overwrite to apply patch."
          ],
          name: [
            "Replantable Anima Trees"
          ]
        },
        "dakkpasserida.gauranlenreplant": {
          comment: [
            "Overwrite to apply patch."
          ],
          name: [
            "Replantable Gauranlen Trees"
          ]
        },
        "dismarzero.vgp.rimfortressdwarvenplants": {
          comment: [
            "Overwrite to apply patch."
          ],
          name: [
            "RimFortress: Dwarven Plants"
          ]
        },
        "dismarzero.vgp.vgpthreesistersplants": {
          comment: [
            "Overwrite to apply patch."
          ],
          name: [
            "VGP Three Sisters Plants"
          ]
        },
        "vanillaexpanded.vplantse": {
          comment: [
            "Overwrite to apply patch."
          ],
          name: [
            "Vanilla Plants Expanded"
          ]
        },
        "vanillaexpanded.vplantsesucculents": {
          comment: [
            "Overwrite to apply patch."
          ],
          name: [
            "Vanilla Plants Expanded - Succulents"
          ]
        }
      }
    },
    "pyrce.mass.graves": {
      loadBefore: {
        "telardo.epitaph": {
          comment: [
            "System.NullReferenceException: Object reference not set to an instance of an object\nat Epitaph.Grave_Notify_CorpseBuriedPatch.Postfix (RimWorld.Building_Grave __instance)"
          ],
          name: [
            "Epitaph"
          ]
        }
      }
    },
    "qratz.aromexpansionstriders": {
      loadAfter: {
        "qratz.aromexpansioncore": {
          name: [
            "CORE -  a Rimworld of Magic Factions Expansion"
          ]
        }
      }
    },
    "radzerp.neorimnauts": {
      loadAfter: {
        "kentington.saveourship2": {
          comment: [
            "Says to."
          ],
          name: [
            "Save Our Ship 2"
          ]
        }
      }
    },
    "rah.rbse": {
      loadBefore: {
        "mario.qee": {
          comment: [
            "Rah's adds organs and organ mechanics so QEE should go after it"
          ],
          name: [
            "Questionable Ethics Enhanced"
          ]
        }
      }
    },
    "rah114.ahdoghsaidhrbsehcompatibilityhpatch": {
      loadAfter: {
        "rah.rbse": {
          name: [
            "Rah's Bionics and Surgery Expansion"
          ]
        },
        "spoonshortage.adogsaidanimalprosthetics": {
          name: [
            "A Dog Said... Animal Prosthetics"
          ]
        }
      }
    },
    "ratys.rtfuse": {
      loadBefore: {
        "neceros.fuseplus": {
          name: [
            "Fuse Plus"
          ]
        }
      }
    },
    "ratys.rtpowerswitch": {
      loadBefore: {
        "haplo.powerswitch": {
          name: [
            "PowerSwitch"
          ]
        }
      }
    },
    "ravvy.srts.tcf": {
      loadAfter: {
        "smashphil.neceros.srtsexpanded": {
          name: [
            "SRTS Expanded"
          ]
        }
      }
    },
    "raydarkenpakahrimworldhcolonistq151.colorfulhtraits": {
      loadAfter: {
        "consolidatedtraits.kv.rw": {
          name: [
            "[KV] Consolidated Traits"
          ]
        },
        "gewen.additionaltraits": {
          name: [
            "Additional Traits (Heroes + Gods Optional)"
          ]
        }
      }
    },
    "rd.earlytimes": {
      loadAfter: {
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        }
      }
    },
    "rebeka.sl": {
      loadBefore: {
        "krkr.rocketman": {
          name: [
            "RocketMan - Performance Mod"
          ]
        },
        "vr.missilegirl": {
          name: [
            "Missile Girl - Performance Mod"
          ]
        }
      },
      loadAfter: {
        "rim.job.world": {
          name: [
            "RimJobWorld"
          ]
        }
      }
    },
    "regrowth.botr.tundraexpansion": {
      loadBefore: {
        "ryflamer.hdpawntextures.har": {
          name: [
            "[Ry]HD Pawn Textures(HAR Edition)"
          ]
        }
      }
    },
    "regrowth.botr.wasteland": {
      loadAfter: {
        "oskarpotocki.vfe.insectoid": {
          name: [
            "Vanilla Factions Expanded - Insectoids"
          ]
        }
      }
    },
    "revolus.dogsmate": {
      loadAfter: {
        "erin.foxsquirrel": {
          name: [
            "Erin's Fox Squirrel"
          ]
        }
      }
    },
    "rh.faction.void": {
      loadBefore: {
        "harkon.df.dusk": {
          comment: [
            "If Faction:VOID is present, must be loaded after it "
          ],
          name: [
            "Dusk Armory"
          ]
        }
      },
      loadAfter: {
        "brrainz.zombieland": {
          comment: [
            "Prevent pawns from being frozen"
          ],
          name: [
            "Zombieland"
          ]
        }
      }
    },
    "rhfc.rimflix.addon34": {
      loadAfter: {
        "jelly.rimflix": {
          comment: [
            "jelly.rimflix is just another version of azn's original rimflix. Confirmed this mod still works on 1.3."
          ],
          name: [
            "RimFlix"
          ]
        }
      }
    },
    "rim.job.world": {
      loadBefore: {
        "abraxas.patches": {
          name: [
            ""
          ]
        },
        "abraxas.rjw.racesupport": {
          name: [
            ""
          ]
        },
        "krkr.rocketman": {
          name: [
            "RocketMan - Performance Mod"
          ]
        },
        "s16.core": {
          name: [
            ""
          ]
        },
        "vr.missilegirl": {
          name: [
            "Missile Girl - Performance Mod"
          ]
        }
      },
      loadBottom: {
        value: true
      }
    },
    "rimedieval.ice": {
      loadAfter: {
        "ogam.rimedieval": {
          name: [
            "Rimedieval"
          ]
        }
      }
    },
    "rimeffect.themistraders": {
      loadAfter: {
        "automatic.traderships": {
          comment: [
            "Should be obviously loaded after the mod it is meant to modify"
          ],
          name: [
            "Trader ships"
          ]
        }
      }
    },
    "rimofmadness.callofcthulhu.cults": {
      loadAfter: {
        "pjedi.starwars.force": {
          name: [
            ""
          ]
        }
      }
    },
    "rimofmadness.callofcthulhu.elderthings": {
      loadBefore: {
        "rimofmadness.callofcthulhu.factions": {
          name: [
            "Call of Cthulhu - Factions"
          ]
        }
      }
    },
    "rimsenal.hair": {
      loadAfter: {
        "rimsenal.core": {
          name: [
            "Rimsenal - Core"
          ]
        }
      }
    },
    "rimworld.rjw.dubshygiene.patch": {
      loadAfter: {
        "dubwise.dubsbadhygiene": {
          name: [
            "Dubs Bad Hygiene"
          ]
        },
        "rim.job.world": {
          name: [
            ""
          ]
        }
      }
    },
    "riprusse.rfpalmcats": {
      loadBefore: {
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        }
      }
    },
    "rjw.menstruation": {
      loadAfter: {
        "rjw.sexperience": {
          name: [
            ""
          ]
        }
      }
    },
    "rjw.mg.retexture": {
      loadAfter: {
        "rim.job.world": {
          comment: [
            "it's a retexture mod for RimJobWorld"
          ],
          name: [
            ""
          ]
        }
      }
    },
    "roolo.dualwield": {
      loadBefore: {
        "com.yayo.combat3": {
          name: [
            "Yayo's Combat 3",
            "Yayo's Combat 3 [Adopted]"
          ]
        }
      },
      loadAfter: {
        "automatic.gunplay": {
          name: [
            "Gunplay"
          ]
        }
      }
    },
    "roolo.giddyupcore": {
      loadBefore: {
        "roolo.giddyupbattlemounts": {
          name: [
            "Giddy-up! Battle Mounts"
          ]
        },
        "roolo.giddyupcaravan": {
          name: [
            "Giddy-up! Caravan"
          ]
        },
        "roolo.giddyuprideandroll": {
          name: [
            "Giddy-up! Ride and Roll"
          ]
        }
      },
      loadAfter: {
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        },
        "roolo.whatthehack": {
          name: [
            "What the hack?!"
          ]
        }
      }
    },
    "roolo.whatthehack": {
      loadBefore: {
        "community.psychology.unofficialupdate": {
          comment: [
            "Psyche tab not showing"
          ],
          name: [
            "Psychology (unofficial) v1.1-1.4"
          ]
        },
        "linq615.psychology": {
          name: [
            "Psychology"
          ]
        },
        "rimsenal.federation": {
          name: [
            "Rimsenal - Federation Faction Pack"
          ]
        },
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        }
      },
      loadAfter: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        },
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        }
      }
    },
    "runnelatki.rabbieracemod": {
      loadAfter: {
        "showhair.kv.rw": {
          name: [
            "[KV] Show Hair With Hats or Hide All Hats"
          ]
        }
      }
    },
    "rwzh.chinesepack.setupcamp": {
      loadAfter: {
        "syrchalis.setupcamp": {
          comment: [
            "Set Up Camp - 1.3 NO LONGER SUPPORTED"
          ],
          name: [
            "[SYR] Set Up Camp"
          ]
        }
      }
    },
    "rwzh.chinesepack.srtsexpanded": {
      loadAfter: {
        "smashphil.neceros.srtsexpanded": {
          name: [
            "SRTS Expanded"
          ]
        }
      }
    },
    "rwzh.chinesepack.startupimpact": {
      loadAfter: {
        "automatic.startupimpact": {
          name: [
            "Startup impact"
          ]
        }
      }
    },
    "rwzh.chinesepack.traderships": {
      loadAfter: {
        "automatic.traderships": {
          name: [
            "Trader ships"
          ]
        }
      }
    },
    "ryflamer.hdpawntextures.har": {
      loadBefore: {
        "erin.body.texture": {
          comment: [
            "Overwrites with new body texture"
          ],
          name: [
            "Erin's Body Retexture"
          ]
        }
      }
    },
    "ryflamer.misc.drawabead": {
      loadAfter: {
        "ssulunge.bbbodysupport": {
          name: [
            "FemaleBB BodyType Support"
          ]
        }
      }
    },
    "ryflamer.rimcraft.animals": {
      loadAfter: {
        "ryflamer.rimcraft.core": {
          name: [
            "[Ry]Rimcraft"
          ]
        }
      }
    },
    "safe.job.world": {
      loadAfter: {
        "wemd.realisticdarkness": {
          name: [
            "[WD] Realistic Darkness"
          ]
        }
      }
    },
    "sammy.archotechcore": {
      loadAfter: {
        "frozensnowfox.advancedbionicsexpansion": {
          name: [
            "[FSF] Advanced Bionics Expansion",
            "[FSF] Advanced Bionics Expansion\u6C49\u5316"
          ]
        }
      }
    },
    "sandy.rpgstyleinventory": {
      loadAfter: {
        "daniledman.combatupdate": {
          name: [
            "Combat Update 1.4"
          ]
        }
      }
    },
    "sarg.alphaanimals": {
      loadAfter: {
        "hauvega.equiumsmisc.allsilentraidspatch": {
          name: [
            "All Silent Raids Patch"
          ]
        },
        "hauvega.equiumsmisc.silentraids": {
          name: [
            "Silent Raids"
          ]
        },
        "spoonshortage.adogsaidanimalprosthetics": {
          name: [
            "A Dog Said... Animal Prosthetics"
          ]
        },
        "tachyonite.pawnmorpherpublic": {
          name: [
            "Pawnmorpher"
          ]
        }
      }
    },
    "sarg.alphabiomes": {
      loadAfter: {
        "biomesteam.biomesislands": {
          name: [
            "Biomes! Islands"
          ]
        },
        "ludeon.rimworld.biotech": {
          comment: [
            "PollutionTreeBase def resolves",
            "Needs to be loaded after Biotech DLC because it attempts to use its new pollution and toxicity mechanics."
          ],
          name: [
            ""
          ]
        }
      }
    },
    "sarg.geneticrimalphaanimals": {
      loadBefore: {
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        }
      },
      loadAfter: {
        "sarg.alphaanimals": {
          name: [
            "Alpha Animals"
          ]
        },
        "sarg.geneticrim": {
          name: [
            "Genetic Rim"
          ]
        }
      }
    },
    "sarg.magicalmenagerie": {
      loadBefore: {
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        }
      }
    },
    "sarg.rimbees": {
      loadAfter: {
        "vanillaexpanded.vcef": {
          name: [
            "Vanilla Fishing Expanded"
          ]
        }
      }
    },
    "sari.gausssniper": {
      loadAfter: {
        "vanillaexpanded.vwec": {
          comment: [
            "addon for vwe coilguns, another weapon."
          ],
          name: [
            "Vanilla Weapons Expanded - Coilguns"
          ]
        }
      }
    },
    "scarjit.ra2bunker": {
      loadBefore: {
        "neceros.ra2bunkergraphic": {
          name: [
            "Ra2 Bunker Graphic"
          ]
        }
      }
    },
    "scherub.stonecuttingextended": {
      loadAfter: {
        "mlie.toolmetricsredux": {
          name: [
            "Toolmetrics Redux (Continued)"
          ]
        }
      }
    },
    "scorpio.ancientscraftable": {
      loadAfter: {
        "vanillaexpanded.vfea": {
          comment: [
            "Needs to be loaded after ancients to work"
          ],
          name: [
            "Vanilla Factions Expanded - Ancients"
          ]
        }
      }
    },
    "scorpio.optimizationleathers": {
      loadAfter: {
        "oskarpotocki.vfe.insectoid": {
          comment: [
            "Load after animals for all leathers"
          ],
          name: [
            "Vanilla Factions Expanded - Insectoids"
          ]
        },
        "sarg.alphaanimals": {
          comment: [
            "should be loaded after all animal mods"
          ],
          name: [
            "Alpha Animals"
          ]
        },
        "sarg.magicalmenagerie": {
          comment: [
            "should be loaded after all animal mods"
          ],
          name: [
            "Alpha Mythology"
          ]
        },
        "vanillaexpanded.vaeas": {
          comment: [
            "Load after animals for all leathers"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Arid Shrubland"
          ]
        },
        "vanillaexpanded.vaeau": {
          comment: [
            "Load after animals for all leathers"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Australia"
          ]
        },
        "vanillaexpanded.vaebf": {
          comment: [
            "Load after animals for all leathers"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Boreal Forest"
          ]
        },
        "vanillaexpanded.vaecaves": {
          comment: [
            "Load after animals for all leathers",
            "should be loaded after all animal mods"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Caves"
          ]
        },
        "vanillaexpanded.vaecd": {
          comment: [
            "Load after animals for all leathers"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Cats and Dogs"
          ]
        },
        "vanillaexpanded.vaed": {
          comment: [
            "Load after animals for all leathers"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Desert"
          ]
        },
        "vanillaexpanded.vaeed": {
          comment: [
            "Load after animals for all leathers"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Extreme Desert"
          ]
        },
        "vanillaexpanded.vaeendandext": {
          comment: [
            "should be loaded after all animal mods"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Endangered"
          ]
        },
        "vanillaexpanded.vaeis": {
          comment: [
            "Load after animals for all leathers"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Ice Sheet"
          ]
        },
        "vanillaexpanded.vaeroy": {
          comment: [
            "should be loaded after all animal mods"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Royal Animals"
          ]
        },
        "vanillaexpanded.vaet": {
          comment: [
            "Load after animals for all leathers"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Tundra"
          ]
        },
        "vanillaexpanded.vaetf": {
          comment: [
            "Load after animals for all leathers"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Temperate Forest"
          ]
        },
        "vanillaexpanded.vaetr": {
          comment: [
            "Load after animals for all leathers"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Rainforest"
          ]
        },
        "vanillaexpanded.vaets": {
          comment: [
            "Load after animals for all leathers"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Swamp"
          ]
        },
        "vanillaexpanded.vanillaanimalsexpanded": {
          comment: [
            "should be loaded after all animal mods"
          ],
          name: [
            "Vanilla Animals Expanded"
          ]
        }
      },
      loadBefore: {
        "krkr.rocketman": {
          comment: "Should be loaded as low as possible but before Rocketman",
          name: "RocketMan - Performance Mod"
        },
        "vr.missilegirl": {
          comment: "Rocketman fork, Should be loaded as low as possible but before Rocketman or Missilegirl",
          name: "Missile Girl - Performance Mod"
        }
      },
      loadBottom: {
        comment: "Should be loaded as low as possible but before Rocketman or Missilegirl",
        value: true
      }
    },
    "scorpio.royaltexturepack": {
      loadAfter: {
        "bucko.royalarsenal": {
          comment: [
            "As a texture pack, should be loaded after the affected mods."
          ],
          name: [
            "Royal Arsenal"
          ]
        },
        "bucko.royalarsenal.buildableaerodrones": {
          comment: [
            "As a texture pack, should be loaded after the affected mods."
          ],
          name: [
            "Royal Arsenal - Buildable Aerodrones"
          ]
        },
        "bucko.royalarsenal.specialtyweapons": {
          comment: [
            "As a texture pack, should be loaded after the affected mods."
          ],
          name: [
            "Royal Arsenal: Specialty Weapons"
          ]
        }
      }
    },
    "semo583.gloomyhextrahuhkitchen": {
      loadBefore: {
        "zymex.gloomyvanillaoverhaul": {
          name: [
            "Gloomy Vanilla Overhaul"
          ]
        }
      },
      loadAfter: {
        "4loris4.morelinkables": {
          name: [
            "More Linkables"
          ]
        },
        "dalrae.gloomydeco": {
          name: [
            "Gloomy Deco"
          ]
        },
        "solaris.furniturebase": {
          name: [
            "GloomyFurniture"
          ]
        }
      }
    },
    "seohyeon.optimizationmeats": {
      loadBefore: {
        "krkr.rocketman": {
          comment: [
            "Should always be loaded before rocketman or Missilegirl"
          ],
          name: [
            "RocketMan - Performance Mod"
          ]
        },
        "vr.missilegirl": {
          name: [
            "Missile Girl - Performance Mod"
          ]
        }
      },
      loadAfter: {
        "arandomkiwi.androidtierstxserie": {
          name: [
            "Android tiers - TX Series"
          ]
        },
        "atk.devilstrandanimals": {
          comment: [
            "Should load after all animal mods"
          ],
          name: [
            "Devilstrand Animals"
          ]
        },
        "atlas.androidtiers": {
          name: [
            "Android tiers"
          ]
        },
        "bichang.ferianrace": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "Ferian Race"
          ]
        },
        "bozu.avianraces": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "Avian Races"
          ]
        },
        "brrainz.harmony": {
          name: [
            "Harmony"
          ]
        },
        "erin.mountain": {
          comment: [
            "Should load after all animal mods"
          ],
          name: [
            "Erin's Mountain Animals"
          ]
        },
        "jaffer.avali": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "Avali Race Mod - 1.6.4"
          ]
        },
        "jomokin.fcp.stupidsexydeathclaws": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "[FCP] Stupid Sexy Deathclaws"
          ]
        },
        "kompadt.warhammer.gor": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "Warhammer: Gor"
          ]
        },
        "kompadt.warhammer.skaven": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "Warhammer: Skaven"
          ]
        },
        "ludeon.rimworld": {
          name: [
            ""
          ]
        },
        "mikerobe.leeaniplayablerace": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "Leeani Playable Race"
          ]
        },
        "mlie.ferrexrace": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "Ferrex Race (Continued)"
          ]
        },
        "mlie.logannrace": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "Logann Race (Continued)"
          ]
        },
        "mlie.raccrace": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "Racc Race (Continued)"
          ]
        },
        "mlie.vulpineracepack": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "Vulpine Race Pack (Continued)"
          ]
        },
        "mlie.xennrace": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "Xenn Race (Continued)"
          ]
        },
        "regrowth.botr.extinctanimalspack": {
          comment: [
            "Should load after all animal mods"
          ],
          name: [
            "ReGrowth: Extinct Animals"
          ]
        },
        "regrowth.botr.wastelandfauna": {
          comment: [
            "Should load after all animal mods"
          ],
          name: [
            "ReGrowth: Mutated Animals Pack"
          ]
        },
        "rh2.faction.void": {
          comment: 'it got some Meats producing "Entities" ',
          name: "[RH2] Faction: V.O.I.D."
        },
        "rimeffect.core": {
          name: [
            "Rim-Effect: Core"
          ]
        },
        "rimeffect.extendedcut": {
          name: [
            "Rim-Effect: Extended Cut"
          ]
        },
        "rimeffect.n7": {
          name: [
            "Rim-Effect: N7"
          ]
        },
        "sarg.alphaanimals": {
          comment: [
            "Should load after all animal mods",
            "should be loaded after all animal mods"
          ],
          name: [
            "Alpha Animals"
          ]
        },
        "sarg.magicalmenagerie": {
          comment: [
            "should be loaded after all animal mods"
          ],
          name: [
            "Alpha Mythology"
          ]
        },
        "sera.apinialienrace": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "Apini Playable Race, Continued!"
          ]
        },
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        },
        "vanillaexpanded.vaeas": {
          name: [
            "Vanilla Animals Expanded \u2014 Arid Shrubland"
          ]
        },
        "vanillaexpanded.vaebf": {
          name: [
            "Vanilla Animals Expanded \u2014 Boreal Forest"
          ]
        },
        "vanillaexpanded.vaecaves": {
          comment: [
            "Should load after all animal mods",
            "should be loaded after all animal mods"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Caves"
          ]
        },
        "vanillaexpanded.vaecd": {
          name: [
            "Vanilla Animals Expanded \u2014 Cats and Dogs"
          ]
        },
        "vanillaexpanded.vaed": {
          name: [
            "Vanilla Animals Expanded \u2014 Desert"
          ]
        },
        "vanillaexpanded.vaeed": {
          name: [
            "Vanilla Animals Expanded \u2014 Extreme Desert"
          ]
        },
        "vanillaexpanded.vaeendandext": {
          comment: [
            "Should load after all animal mods"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Endangered"
          ]
        },
        "vanillaexpanded.vaeis": {
          name: [
            "Vanilla Animals Expanded \u2014 Ice Sheet"
          ]
        },
        "vanillaexpanded.vaeroy": {
          comment: [
            "Should load after all animal mods",
            "should be loaded after all animal mods"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Royal Animals"
          ]
        },
        "vanillaexpanded.vaet": {
          name: [
            "Vanilla Animals Expanded \u2014 Tundra"
          ]
        },
        "vanillaexpanded.vaetf": {
          name: [
            "Vanilla Animals Expanded \u2014 Temperate Forest"
          ]
        },
        "vanillaexpanded.vaetr": {
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Rainforest"
          ]
        },
        "vanillaexpanded.vaets": {
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Swamp"
          ]
        },
        "vanillaexpanded.vanillaanimalsexpanded": {
          comment: [
            "Was never updated when VE team merged animal mods",
            "should be loaded after all animal mods"
          ],
          name: [
            "Vanilla Animals Expanded"
          ]
        },
        "vanillaexpanded.vcef": {
          name: [
            "Vanilla Fishing Expanded"
          ]
        },
        "vanillaexpanded.vcooke": {
          name: [
            "Vanilla Cooking Expanded"
          ]
        },
        "venomancer777.forgelings": {
          comment: [
            "Merges the meat type properly"
          ],
          name: [
            "Forgelings race"
          ]
        },
        "xrushha.animaanimals": {
          comment: [
            "Should load after all animal mods"
          ],
          name: [
            "Anima Animals"
          ]
        },
        "xrushha.animaanimalscommunitypack": {
          comment: [
            "Should load after all animal mods"
          ],
          name: [
            "Anima Animals - Community Pack"
          ]
        }
      },
      loadBottom: {
        comment: "Should be loaded as low as possible but before Rocketman",
        value: true
      }
    },
    "sf.grim.reality": {
      loadBefore: {
        "ludeon.rimworld.ideology": {
          comment: [
            "Move Ideology below Grim Reality or GR will overwrite the precepts.This mod still works really well with Ideology from my testing so far. It touches a lot of things that Ideology doesn't touch. Especially on the harder side. (i.e. Lost loved ones)"
          ],
          name: [
            ""
          ]
        },
        "unlimitedhugs.hugslib": {
          comment: [
            "that is needed to fix hardcoded rule, because of this mod to be loaded before Ideology"
          ],
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "shakeyourbunny.hdhterrainhtexturehpack": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "shauaputa.rimnudeworld": {
      loadBefore: {
        "chanfana.withmalibody": {
          name: [
            ""
          ]
        },
        "malistaticy.malibody": {
          name: [
            "MaliBody"
          ]
        },
        "otyoty.nudepatchforrimnudeworld.unofficialupdate": {
          name: [
            ""
          ]
        }
      },
      loadAfter: {
        "rim.job.world": {
          name: [
            ""
          ]
        },
        "ssulunge.bbbodysupport": {
          name: [
            "FemaleBB BodyType Support"
          ]
        }
      }
    },
    "shauaputa.rimnudeworldzoo": {
      loadAfter: {
        "rim.job.world": {
          name: [
            ""
          ]
        },
        "shauaputa.rimnudeworld": {
          name: [
            ""
          ]
        }
      }
    },
    "shavius.dynamicdiplomacy.zh": {
      loadAfter: {
        "nilchei.dynamicdiplomacy": {
          comment: [
            "language was set to load before main mod for unknown reason and cause loop dependent issue. Change to load after should fix this problem."
          ],
          name: [
            "Dynamic Diplomacy"
          ]
        }
      }
    },
    "shavius.variousspaceshipchunk.zh": {
      loadBefore: {
        "mlie.variousspaceshipchunk": {
          name: [
            "Various Space Ship Chunk (Continued)"
          ]
        }
      }
    },
    "shazbot.srts.rc": {
      loadAfter: {
        "smashphil.neceros.srtsexpanded": {
          name: [
            "SRTS Expanded"
          ]
        }
      }
    },
    "shenanigans.dogcollars": {
      loadAfter: {
        "erin.lizzarddoggo": {
          comment: [
            "Fluffy's in-game MM said to."
          ],
          name: [
            "Erin's Lizard Doggo"
          ]
        },
        "erin.mountaindog": {
          comment: [
            "Fluffy's in-game MM said to."
          ],
          name: [
            "Erin's Great Pyrenean Mountain Dogs"
          ]
        },
        "erin.palamutes": {
          comment: [
            "Fluffy's in-game MM said to."
          ],
          name: [
            "Erin's Palamutes"
          ]
        },
        "kagypoo.yorkshireterrors": {
          comment: [
            "Fluffy's in-game MM said to."
          ],
          name: [
            "Yorkshire Terrors"
          ]
        },
        "kikohi.forsakens": {
          comment: [
            "Fluffy's in-game MM said to."
          ],
          name: [
            "Forsakens"
          ]
        },
        "mlie.spidercampsdogpack": {
          comment: [
            "According to requirements in order for dog collars to register on the dogs from spidercamp's dog pack they have to be placed explicitly AFTER the pack",
            "Adds collars to Spidercamp's Dog Pack"
          ],
          name: [
            "Spidercamp's Dog Pack (Continued)"
          ]
        },
        "oskarpotocki.vfe.vikings": {
          comment: [
            "XML patches applied to VFE Vikings content; see manifest.xml in collars for evidence."
          ],
          name: [
            "Vanilla Factions Expanded - Vikings"
          ]
        },
        "rimeffect.core": {
          comment: [
            "Fluffy's in-game MM said to."
          ],
          name: [
            "Rim-Effect: Core"
          ]
        },
        "vanillaexpanded.vaeas": {
          comment: [
            "Fluffy's in-game MM said to."
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Arid Shrubland"
          ]
        },
        "vanillaexpanded.vaebf": {
          comment: [
            "Fluffy's in-game MM said to."
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Boreal Forest"
          ]
        },
        "vanillaexpanded.vaecd": {
          comment: [
            "Adds collars to Vanilla Animals Expanded - Cats and Dogs"
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Cats and Dogs"
          ]
        },
        "vanillaexpanded.vaed": {
          comment: [
            "Fluffy's in-game MM said to."
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Desert"
          ]
        },
        "vanillaexpanded.vaeendandext": {
          comment: [
            "Fluffy's in-game MM said to."
          ],
          name: [
            "Vanilla Animals Expanded \u2014 Endangered"
          ]
        }
      }
    },
    "shinzy.apparello": {
      loadAfter: {
        "ceteam.combatextended": {
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        }
      }
    },
    "shinzy.bridgello": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "sickboywi.theendtimes.beastsanyone": {
      loadAfter: {
        "sickboywi.theendtimes.beastmen": {
          name: [
            "Rimhammer - The End Times - Beastmen"
          ]
        }
      }
    },
    "sickboywi.theendtimes.magicanyone": {
      loadAfter: {
        "sickboywi.theendtimes.magic": {
          name: [
            "Rimhammer - The End Times - Magic"
          ]
        }
      }
    },
    "sickboywi.theendtimes.withguns": {
      loadBefore: {
        "sickboywi.theendtimes.beastmen": {
          name: [
            "Rimhammer - The End Times - Beastmen"
          ]
        },
        "sickboywi.theendtimes.dwarfs": {
          name: [
            "Rimhammer - The End Times - Dwarfs"
          ]
        },
        "sickboywi.theendtimes.empire": {
          name: [
            "Rimhammer - The End Times - Empire"
          ]
        },
        "sickboywi.theendtimes.magic": {
          name: [
            "Rimhammer - The End Times - Magic"
          ]
        }
      }
    },
    "sickboywi543.rimhammerhuhthehendhtimeshuhmagic": {
      loadBefore: {
        "sickboywi137.rimhammerhuhthehendhtimeshuhcehpatch": {
          name: [
            "Rimhammer - The End Times - CE Patch"
          ]
        },
        "sickboywi197.rimhammerhuhthehendhtimeshuhbeastmen": {
          name: [
            "Rimhammer - The End Times - Beastmen"
          ]
        },
        "sickboywi375.rimhammerhuhthehendhtimeshuhdwarfs": {
          name: [
            "Rimhammer - The End Times - Dwarfs"
          ]
        }
      },
      loadAfter: {
        "sickboywi175.rimhammerhuhthehendhtimes": {
          name: [
            "Rimhammer - The End Times"
          ]
        }
      }
    },
    "sierra.rtgt": {
      loadAfter: {
        "mlie.callofcthulhufactions": {
          name: [
            "Call of Cthulhu - Factions (Continued)"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.settlersmodule": {
          name: [
            "Vanilla Factions Expanded - Settlers"
          ]
        },
        "oskarpotocki.vfe.insectoid": {
          name: [
            "Vanilla Factions Expanded - Insectoids"
          ]
        },
        "oskarpotocki.vfe.mechanoid": {
          name: [
            "Vanilla Factions Expanded - Mechanoids"
          ]
        },
        "oskarpotocki.vfe.vikings": {
          name: [
            "Vanilla Factions Expanded - Vikings"
          ]
        }
      }
    },
    "sig.mantodeanraceegglayer": {
      loadAfter: {
        "eltwofour.mantodeanrace": {
          comment: [
            'Can also be used instead of "The Mantodean insectoid Race" and fulfills the required mod. (Never both at the same time!)'
          ],
          name: [
            "Mantodeans C+E"
          ]
        }
      }
    },
    "sihv.rombones": {
      loadBefore: {
        "adventurer.expandwoodwork": {
          name: [
            "Expanded Woodworking",
            "Expanded Woodworking (Forked)"
          ]
        },
        "owlchemist.perspectivebuildings": {
          name: [
            "Perspective: Buildings"
          ]
        }
      }
    },
    "simmin.ngnbnp": {
      loadAfter: {
        "prestigephoenix.maltum": {
          name: [
            "Prestige Specialist Armours"
          ]
        },
        "vanillaexpanded.varme": {
          name: [
            "Vanilla Armour Expanded"
          ]
        }
      }
    },
    "sineswiper.xenobionicpatcher": {
      loadBefore: {
        "krkr.rocketman": {
          name: [
            "RocketMan - Performance Mod"
          ]
        },
        "vr.missilegirl": {
          name: [
            "Missile Girl - Performance Mod"
          ]
        }
      },
      loadAfter: {
        "beasstmann861.starhwarshanimalhcollection": {
          name: [
            "Star Wars Animal Collection"
          ]
        },
        "foggymorning.starwarsraces": {
          name: [
            "Star Wars Races"
          ]
        },
        "neronix17.halo": {
          name: [
            "[O21] Halo"
          ]
        },
        "neronix17.starwars.core": {
          name: [
            "[O21] Outer Rim - Core"
          ]
        },
        "neronix17.starwars.culture.chiss": {
          name: [
            "[O21] Outer Rim - Csilla"
          ]
        },
        "neronix17.starwars.culture.mandalore": {
          name: [
            "[O21] Outer Rim - Mandalore"
          ]
        },
        "neronix17.starwars.culture.moncala": {
          name: [
            "[O21] Outer Rim - Mon Cala"
          ]
        },
        "neronix17.starwars.era.clonewars": {
          name: [
            "[O21] Outer Rim - Clone Wars"
          ]
        },
        "neronix17.starwars.era.oldrepublic": {
          name: [
            "[O21] Outer Rim - Old Republic"
          ]
        },
        "neronix17.toolbox": {
          name: [
            "Tabula Rasa"
          ]
        },
        "projectjedi.factions": {
          name: [
            "Star Wars - Factions"
          ]
        },
        "xen659.zabrakhrace": {
          name: [
            "Zabrak Race"
          ]
        }
      },
      loadBottom: {
        value: true
      }
    },
    "sirlalapyon.goldcoins": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "sirlalapyon.minesretxture": {
      loadAfter: {
        "cain.mineshaft": {
          name: [
            "Mines 2.0"
          ]
        }
      }
    },
    "sirlalapyon.silvercoins": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "sirmashedpotato.insectshavenobones": {
      loadAfter: {
        "sihv.rombones": {
          comment: [
            "Prevents a error wher ethe patchoperation fails"
          ],
          name: [
            "Rim of Madness - Bones"
          ]
        }
      }
    },
    "sirmashedpotato.morrowrim.biomespatch": {
      loadAfter: {
        "roolo.giddyupbattlemounts": {
          name: [
            "Giddy-up! Battle Mounts"
          ]
        },
        "roolo.giddyupcaravan": {
          name: [
            "Giddy-up! Caravan"
          ]
        },
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        },
        "roolo.giddyupmechanoids": {
          name: [
            "Giddy-up! Mechanoids"
          ]
        },
        "roolo.giddyuprideandroll": {
          name: [
            "Giddy-up! Ride and Roll"
          ]
        }
      }
    },
    "sirmashedpotato.morrowrim.moonsugarandskooma": {
      loadAfter: {
        "sirmashedpotato.morrowrim": {
          name: [
            "MorrowRim"
          ]
        },
        "sirmashedpotato.morrowrim.glassandebony": {
          name: [
            "MorrowRim - Glass and Ebony"
          ]
        },
        "sirmashedpotato.morrowrim.soundpatch": {
          name: [
            "MorrowRim - Sound Patch"
          ]
        }
      }
    },
    "sjaak31367.zoologicalorbitaltraders": {
      loadAfter: {
        "zhrocks11.letstrade": {
          name: [
            ""
          ]
        }
      }
    },
    "sjaak31367.zoologicaltradercaravans": {
      loadAfter: {
        "zhrocks11.letstrade": {
          name: [
            ""
          ]
        }
      }
    },
    "sladki.ammotweaksce": {
      loadAfter: {
        "ceteam.combatextended": {
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        }
      }
    },
    "slap.leatherpatch": {
      loadAfter: {
        "brucethemoose.optimizationmeats": {
          name: [
            "Optimization: Meats (1.2)"
          ]
        },
        "nightkosh.optimization": {
          name: [
            "Optimization: Meat and Leather"
          ]
        },
        "owlchemist.simplechains.leather": {
          name: [
            "Simple Chains: Leather"
          ]
        }
      }
    },
    "smashphil.boats": {
      loadAfter: {
        "thomhblairhiii888.naturehishbeautifulhq1v0s": {
          name: [
            "Nature is Beautiful [1.0]"
          ]
        }
      }
    },
    "smashphil.neceros.srtsexpanded": {
      loadBefore: {
        "unlimitedhugs.hugslib": {
          comment: [
            "Mod Sujested load order"
          ],
          name: [
            "HugsLib"
          ]
        }
      },
      loadAfter: {
        "ludeon.rimworld": {
          comment: [
            "Mod Sujested load order"
          ],
          name: [
            ""
          ]
        }
      }
    },
    "smashphil.neceros.srtsexpanded.combatextendedfork": {
      loadBefore: {
        "smashphil.neceros.srtsexpanded": {
          comment: [
            "fix CE bombing by load SRTS CE fork first"
          ],
          name: [
            "SRTS Expanded"
          ]
        }
      }
    },
    "smuffle.harvestorganspostmortem": {
      loadAfter: {
        "pikes.harvesteverybodyparts": {
          name: [
            "Harvest Every Body Parts"
          ]
        }
      }
    },
    "smufflethlolkatukomradu94627.technologyhblueprints": {
      loadAfter: {
        "avius.prisonlabor": {
          name: [
            "Prison Labor"
          ]
        },
        "ceteam.combatextendedguns": {
          name: [
            "Combat Extended Guns"
          ]
        },
        "ceteam.combatextendedmelee": {
          name: [
            "Combat Extended Melee"
          ]
        },
        "changemirror.kv.rw": {
          name: [
            "[KV] Change Mirror"
          ]
        },
        "dubwise.dubsbadhygiene": {
          name: [
            "Dubs Bad Hygiene"
          ]
        },
        "dubwise.rimefeller": {
          name: [
            "Rimefeller"
          ]
        },
        "ghxx.techadvancing": {
          name: [
            "Tech Advancing"
          ]
        },
        "gt.sam.fishingnets": {
          name: [
            "Fishing Nets"
          ]
        },
        "loconeko.roadsoftherim": {
          name: [
            "Roads of the Rim"
          ]
        },
        "lukakama.rimworldrealfow": {
          name: [
            "Real Fog of War"
          ]
        },
        "n7huntsman.ceramics": {
          name: [
            "Ceramics"
          ]
        },
        "owlchemist.simplechains.leather": {
          name: [
            "Simple Chains: Leather"
          ]
        },
        "owlchemist.simplechains.lumber": {
          name: [
            "Simple Chains: Lumber"
          ]
        },
        "owlchemist.simplechains.steel": {
          name: [
            "Simple Chains: Steel"
          ]
        },
        "pelador100.firehextinguisher": {
          name: [
            "Fire Extinguisher"
          ]
        },
        "pelador509.firehwarden": {
          name: [
            "Fire Warden"
          ]
        },
        "rah.rbsehc": {
          name: [
            "RBSE Hardcore Edition"
          ]
        },
        "rimfridge.kv.rw": {
          name: [
            "[KV] RimFridge",
            "RimFridge Updated"
          ]
        },
        "roolo.whatthehack": {
          name: [
            "What the hack?!"
          ]
        },
        "skullywags.reclaimfabric": {
          name: [
            "ReclaimFabric"
          ]
        },
        "sladki.ammotweaksce": {
          name: [
            "Ammo Tweaks for Combat Extended"
          ]
        },
        "smashphil.neceros.srtsexpanded": {
          name: [
            "SRTS Expanded"
          ]
        },
        "spdskatr745.sshresearchablehstathupgrades": {
          name: [
            "SS Researchable Stat Upgrades"
          ]
        },
        "squirtingelephant.fowextended": {
          name: [
            "Real Fog of War Extended"
          ]
        },
        "syrchalis.coffeeandtea": {
          name: [
            "[SYR] Coffee and Tea"
          ]
        }
      }
    },
    "solaris.furniturebase": {
      loadAfter: {
        "oskarpotocki.vanillaexpanded.royaltypatches": {
          comment: [
            "PatchOperationReplace"
          ],
          name: [
            "Vanilla Expanded - Royalty Patches"
          ]
        },
        "vanillaexpanded.vfecore": {
          name: [
            "Vanilla Furniture Expanded"
          ]
        }
      }
    },
    "solaris.ratkinracemod": {
      loadAfter: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        },
        "velc.hatsdisplayselection": {
          comment: [
            "all race mods should be loaded after 'show hair with hats' type mods, Hats Display Selection included"
          ],
          name: [
            "Hats Display Selection"
          ]
        }
      }
    },
    "solaris.ratkinvanillaface": {
      loadBefore: {
        "daemon976.facialanimationplus": {
          comment: [
            "NewRatkinVanillaFace is required in order for Nals Facial Animation to work with Ratkin, it must be loaded in this order to work"
          ],
          name: [
            "Nals Facial Animation for HAR"
          ]
        }
      },
      loadAfter: {
        "solaris.ratkinracemod": {
          name: [
            "NewRatkinPlus"
          ]
        }
      }
    },
    "spincrus.dinosauria": {
      loadBefore: {
        "spincrus183.dinosauriahuhpatchhforhahdoghsaidvvv": {
          name: [
            "Dinosauria - Patch for A Dog Said..."
          ]
        }
      },
      loadAfter: {
        "spino.megafauna": {
          name: [
            "Megafauna"
          ]
        },
        "spoonshortage.adogsaidanimalprosthetics": {
          name: [
            "A Dog Said... Animal Prosthetics"
          ]
        }
      }
    },
    "spino.megafauna": {
      loadAfter: {
        "roolo.giddyupbattlemounts": {
          name: [
            "Giddy-up! Battle Mounts"
          ]
        },
        "roolo.giddyupcaravan": {
          name: [
            "Giddy-up! Caravan"
          ]
        },
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        },
        "roolo.giddyuprideandroll": {
          name: [
            "Giddy-up! Ride and Roll"
          ]
        },
        "spoonshortage.adogsaidanimalprosthetics": {
          name: [
            "A Dog Said... Animal Prosthetics"
          ]
        }
      }
    },
    "spoonshortage.spoonshairmod": {
      loadBefore: {
        "MOFSLBLECN209.rimfacehforhfacialhstuffh1v0": {
          name: [
            ""
          ]
        },
        "psychodoser.rimface.reuploadedby.ohgodspidersno": {
          name: [
            "RimFace for Facial Stuff 1.1"
          ]
        },
        "radleyhsustaire346.rshpatchhforhrimfacehpfacialhstuffhversionq": {
          name: [
            "RS Patch for RimFace (Facial Stuff Version)"
          ]
        }
      }
    },
    "squirtingelephant.miscrobotshpext": {
      loadAfter: {
        "haplo.miscellaneous.robots": {
          name: [
            "Misc. Robots"
          ]
        },
        "sixdd.miscrobots.extended": {
          name: [
            "Misc. Robots Extended"
          ]
        }
      }
    },
    "ssulunge.bbbodysupport": {
      loadBefore: {
        "chanfana.withmalibody": {
          name: [
            ""
          ]
        },
        "malistaticy.malibody": {
          name: [
            "MaliBody"
          ]
        },
        "otyoty.nudepatchforrimnudeworld.unofficialupdate": {
          name: [
            ""
          ]
        },
        "shauaputa.rimnudeworld": {
          name: [
            ""
          ]
        },
        "ssulunge.bbbodyalienraces": {
          name: [
            "FemaleBB BodyType for Alien Races "
          ]
        },
        "ssulunge.bbbodyhuman": {
          name: [
            "FemaleBB BodyType for Human"
          ]
        }
      }
    },
    "ssulunge.kijinrace2": {
      loadAfter: {
        "ssulunge.bbbodysupport": {
          name: [
            "FemaleBB BodyType Support"
          ]
        }
      }
    },
    "statistno1.evorcepatch": {
      loadAfter: {
        "statistno1.evolvedorgansredux": {
          name: [
            "EvolvedOrgansRedux"
          ]
        }
      }
    },
    "statistno1.personabond": {
      loadAfter: {
        "vanillaexpanded.vpersonaweaponse": {
          comment: [
            "persona bond forge needs to load after any mods that add persona weapons"
          ],
          name: [
            "Vanilla Persona Weapons Expanded"
          ]
        }
      }
    },
    "statistno1.personabondforgefix": {
      loadAfter: {
        "xedos.personabond": {
          comment: [
            "should be fixed order as it should fix after not before"
          ],
          name: [
            "Persona Bond Forge",
            "Persona Bond Forge (Continued)"
          ]
        }
      }
    },
    "stillunnamed130.medicinehexpandedhuhparacetamol": {
      loadBefore: {
        "neceros137.paracetamolhdrughresponse": {
          name: [
            "Paracetamol Drug Response"
          ]
        }
      }
    },
    "sumghai.replimat": {
      loadBefore: {
        "avilmask.commonsense": {
          comment: [
            "mod page says to load common sense after replimat"
          ],
          name: [
            "Common Sense"
          ]
        }
      },
      loadAfter: {
        "ludeon.rimworld.biotech": {
          comment: "Otherwise it gets sorted after prepatcher which is bad.",
          name: "RimWorld - Biotech"
        }
      }
    },
    "sunny.rabbieenglishpatch": {
      loadAfter: {
        "runnelatki.rabbieracemod": {
          name: [
            "Rabbie The Moonrabbit race"
          ]
        }
      }
    },
    "swedishmask.propershotgunspatch": {
      loadBefore: {
        "automatic.gunplay": {
          name: [
            "Gunplay"
          ]
        }
      }
    },
    "syrchalis.harpy": {
      loadBefore: {
        "sineswiper.xenobionicpatcher": {
          name: [
            "Xenobionic Patcher",
            "Xenobionic Patcher CONTINUED"
          ]
        }
      }
    },
    "syrchalis.individuality": {
      loadBefore: {
        "citizenkanye.sexmatters": {
          comment: [
            "fixes patch operation failure due to PanShockThreshold of Wimpy trait in Individuality mod"
          ],
          name: [
            "[CZK] Sex Matters"
          ]
        }
      }
    },
    "syrchalis.naga": {
      loadBefore: {
        "karukus.addelonaimoutorace": {
          name: [
            "Add Elona Imouto Race"
          ]
        },
        "neronix17.toolbox": {
          name: [
            "Tabula Rasa"
          ]
        }
      },
      loadAfter: {
        "erdelf.humanoidalienraces": {
          name: [
            "Humanoid Alien Races"
          ]
        },
        "vindar.medievaltimes": {
          name: [
            "Medieval Times Unofficial Update"
          ]
        }
      }
    },
    "syrchalis.prosthetictable": {
      loadBefore: {
        "com.prostheticnomissingbodyparts.rimworld.mod": {
          name: [
            "Prosthetic No Missing Body Parts"
          ]
        }
      },
      loadAfter: {
        "sineswiper.xenobionicpatcher": {
          name: [
            "Xenobionic Patcher",
            "Xenobionic Patcher CONTINUED"
          ]
        }
      }
    },
    "syrchalis.traitvalue": {
      loadBefore: {
        "atlas.androidtiers": {
          comment: [
            "load before"
          ],
          name: [
            "Android tiers"
          ]
        },
        "ceteam.combatextended": {
          comment: [
            "load before"
          ],
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        },
        "fuglypump.fallouttraits": {
          comment: [
            "Load before any trait mod"
          ],
          name: [
            "Fallout Traits",
            "Fallout Traits Continued"
          ]
        },
        "gewen.additionaltraits": {
          name: [
            "Additional Traits (Heroes + Gods Optional)"
          ]
        },
        "vanillaexpanded.vcef": {
          comment: [
            "load before"
          ],
          name: [
            "Vanilla Fishing Expanded"
          ]
        }
      }
    },
    "syrchalis.universalfermenter": {
      loadBefore: {
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.settlersmodule": {
          name: [
            "Vanilla Factions Expanded - Settlers"
          ]
        }
      }
    },
    "syrus.yayoscombataddon": {
      loadAfter: {
        "mlie.yayoscombat3": {
          comment: [
            "Yayo 3 changed maintainer",
            "dependencie"
          ],
          name: [
            "Yayo's Combat 3 (Continued)"
          ]
        }
      }
    },
    "tammybee.whereismyweapon": {
      loadAfter: {
        "bennington.dontdropweapon": {
          name: [
            "Don't Drop Weapon"
          ]
        }
      }
    },
    "taranchuk.archotechplus": {
      loadBefore: {
        "mrkociak.ishipthose2archomods": {
          comment: [
            "Should be loaded after archotech++"
          ],
          name: [
            "Archotech Expanded + Archotech+ Patch"
          ]
        }
      }
    },
    "tarojun.beltsandaccessoryaliensupport": {
      loadAfter: {
        "atlas.androidtiers": {
          name: [
            "Android tiers"
          ]
        }
      }
    },
    "tarojun.epoeforked.alienexpansionpatcher": {
      loadAfter: {
        "sineswiper.xenobionicpatcher": {
          name: [
            "Xenobionic Patcher",
            "Xenobionic Patcher CONTINUED"
          ]
        }
      }
    },
    "tarojun.onioftherim.vanillastyleheads": {
      loadAfter: {
        "morishep.tarojun.onioftherim": {
          name: [
            "Oni of the Rim"
          ]
        }
      }
    },
    "telardo.numberstraitaddon": {
      loadAfter: {
        "mehni.numbers": {
          name: [
            "Numbers"
          ]
        }
      }
    },
    "telefonmast.graphicssettings": {
      loadBefore: {
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        }
      },
      loadAfter: {
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "telefonmast.tiberiumrim": {
      loadBefore: {
        "ceteam.combatextended": {
          comment: [
            "TiberiumRim Research is not working if CE is loaded before TiberiumRim. Loading CE after TiberiumRim solves the issue."
          ],
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        }
      }
    },
    "thatcodyguy.prefabanimalmedicalbed": {
      loadAfter: {
        "rimeffect.core": {
          comment: [
            "dependency"
          ],
          name: [
            "Rim-Effect: Core"
          ]
        }
      }
    },
    "thatcodyguy.rimtheme.darkplasteel": {
      loadAfter: {
        "arandomkiwi.rimthemes": {
          comment: [
            "Dark Plasteel is a RimTheme theme, and must be loaded after RimTheme."
          ],
          name: [
            "RimThemes"
          ]
        }
      }
    },
    "thegoofyone.betterspots": {
      loadAfter: {
        "poet.retexturedspots": {
          name: [
            "Retextured Interaction Spots Project"
          ]
        }
      }
    },
    "thegoofyone.rc2nerfed": {
      loadAfter: {
        "crustypeanut.rc2.core": {
          name: [
            "[1.0, 1.1] RimCuisine 2 Core",
            "RimCuisine 2 Core",
            "RimCuisine 2 Core (Continued)"
          ]
        },
        "crustypeanut159.q1v0shrimcuisineh2ihbottlinghandhboozehexpansion": {
          name: [
            "[1.0] RimCuisine 2: Bottling and Booze Expansion"
          ]
        },
        "crustypeanut191.q1v0shrimcuisineh2ihsmokeshandhshroomshexpansion": {
          name: [
            "[1.0] RimCuisine 2: Smokes and Shrooms Expansion"
          ]
        }
      }
    },
    "thiritevhcompilationhnyaamz899.babyhandhchildren": {
      loadAfter: {
        "dylan.csl": {
          name: [
            "Children, school and learning"
          ]
        }
      }
    },
    "tidal.morevanilla.textures": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          comment: [
            "more textures expanded, as the name suggests expanded on textures that vanilla textures expanded doesnt touch. more textures expanded should be place right below to prevent it from getting overwritten by other texture mods"
          ],
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "tmcarmory.attachments": {
      loadBefore: {
        "tmc.armory.assaultrifle.1": {
          name: [
            "TMC Armory - Assault Rifles #1"
          ]
        },
        "tmc.armory.communitypack": {
          name: [
            "TMC Armory - Community Pack "
          ]
        },
        "tmc.armory.rf.1": {
          name: [
            "TMC Armory - Sniper Rifles #1"
          ]
        },
        "tmc.armory.shotguns.1": {
          name: [
            "TMC Armory - Shotguns #1"
          ]
        },
        "tmc.armory.sidearms.1": {
          name: [
            "TMC Armory - Sidearms #1"
          ]
        },
        "tmc.armory.smgs.1": {
          name: [
            "TMC Armory - SMGs #1"
          ]
        },
        "tmc.armory.sw.1": {
          name: [
            "TMC Armory - Support Weapons #1"
          ]
        }
      }
    },
    "torann.caravanoptions": {
      loadAfter: {
        "jecrell.jecstools": {
          name: [
            "JecsTools",
            "JecsTools (Unofficial)"
          ]
        },
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "tormound.dragonianraceprime": {
      loadAfter: {
        "xahkarias.evolvedorgansredux": {
          name: [
            "EvolvedOrgansRedux"
          ]
        }
      }
    },
    "tory.pawnmorpher.demuzzled": {
      loadAfter: {
        "tachyonite.pawnmorpher.insects": {
          name: [
            "Pawnmorpher Insects"
          ]
        }
      }
    },
    "tosenbo.rimseasoningaddon": {
      loadAfter: {
        "rimworldsoudanzyo.resourcepackcore": {
          name: [
            "ResourcePackCore"
          ]
        },
        "tikubonn.rimseasoning": {
          name: [
            "RimSeasoning"
          ]
        },
        "tosenbo.ricecultivatingcivilization": {
          name: [
            "\u3010ZP\u3011Rice cultivating civilization\u30101.1\u3011"
          ]
        }
      }
    },
    "tosenbo.vgpaddon": {
      loadAfter: {
        "dismarzero.vgp.vgpgardengourmet": {
          name: [
            "VGP Garden Gourmet"
          ]
        },
        "dismarzero.vgp.vgpvegetablegarden": {
          name: [
            "VGP Vegetable Garden"
          ]
        },
        "rimworldsoudanzyo.resourcepackcore": {
          name: [
            "ResourcePackCore"
          ]
        },
        "tosenbo.ricecultivatingcivilization": {
          name: [
            "\u3010ZP\u3011Rice cultivating civilization\u30101.1\u3011"
          ]
        }
      }
    },
    "toxictoxophilite.fancierrats": {
      loadAfter: {
        "alfinalightmagefalling.fancyrats": {
          name: [
            "FancyRats"
          ]
        }
      }
    },
    "tr125.q1v0shtrhcottonhandhdevilstrandhreworked": {
      loadAfter: {
        "jpt.burnitforfuel": {
          name: [
            "[JPT] Burn It for Fuel"
          ]
        }
      }
    },
    "tr562.q1v0shtrhfuelhconsumptionhrebalanced": {
      loadBefore: {
        "jpt.burnitforfuel": {
          name: [
            "[JPT] Burn It for Fuel"
          ]
        },
        "jsynacek115.forbiddablehrefuelables": {
          name: [
            "Forbiddable Refuelables"
          ]
        }
      }
    },
    "troopersmith1.agematters": {
      loadAfter: {
        "albion.xenohumans": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Xenohumans - Gen-spliced Xenos on the Rim"
          ]
        },
        "angelsanddevils facialanimation": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Angels and Devils\u52D5\u6F2B\u8868\u60C5"
          ]
        },
        "atomicravioli.crystalloid": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Crystalloid"
          ]
        },
        "averythekitty.xenohumansanthromorphs": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Xenohumans - Anthromorphs"
          ]
        },
        "children.and.pregnancy": {
          name: [
            "Children and Pregnancy - v2.0.4",
            "Children and Pregnancy"
          ]
        },
        "chjees.androids": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Androids"
          ]
        },
        "devdesigner.thrumboianrace": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Thrumboian Race"
          ]
        },
        "dianawinters.llisceans": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Lliscean"
          ]
        },
        "dianawinters.orassanslite": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Orassans Lite"
          ]
        },
        "epona.eponarenaissance": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Epona race Renaissance"
          ]
        },
        "farmradish.nyaronlite": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Nyaron race Lite"
          ]
        },
        "fs.reviarace": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Revia Race"
          ]
        },
        "gloomylynx.dragonianrace": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Dragonian Race",
            "Dragonian Race 1.4(unofficial)"
          ]
        },
        "hivehuman2.mod": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "The Human Hive"
          ]
        },
        "iluvsilicon.xenohumansexpanded": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Xenohumans Expanded"
          ]
        },
        "itzal.lumin": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Lumin"
          ]
        },
        "jkviolet.rakkleracemode": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Rakkle the rattle snake Race mod",
            "Rakkle 1.4 (unofficial update)"
          ]
        },
        "kerevan.hisafactionlite": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Hisa Faction Lite"
          ]
        },
        "kerevan.ottodrow": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "The Drow Race Continued"
          ]
        },
        "kokey.xeno": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "X.E.N.O"
          ]
        },
        "mlie.angelsanddevils": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Angels and Devils (Continued)"
          ]
        },
        "mlie.arachnerace": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Arachne Race (Continued)"
          ]
        },
        "mlie.twilekrace": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Twi'lek Race (Continued)"
          ]
        },
        "mlie.xennrace": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Xenn Race (Continued)"
          ]
        },
        "mlie.zabrakrace": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Zabrak Race (Continued)"
          ]
        },
        "nemonian.my": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Moyo-From the depth"
          ]
        },
        "roskii.astoriel": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Astoriel Legacy"
          ]
        },
        "roskii.callistans": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Callistans Legacy"
          ]
        },
        "roskii.trenchcats": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Trench Cats Legacy"
          ]
        },
        "runnelatki.rabbieracemod": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Rabbie The Moonrabbit race"
          ]
        },
        "seioch.kurin.har": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Kurin HAR Edition"
          ]
        },
        "solaris.ratkinracemod": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "NewRatkinPlus"
          ]
        },
        "spankyh.bunrace.core": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Bun Race"
          ]
        },
        "ssulunge.kijinrace2": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Kijin Race 2.0"
          ]
        },
        "sutsutman.minchothemintchocoslimeharver": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Mincho, The Mint Choco Slime ~ HAR ver."
          ]
        },
        "tormound.dragonianraceprime": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Dragonian Prime Race"
          ]
        },
        "vazrua.dragonianraceprime2.0": {
          comment: [
            "Age Matters 2 needs to be below all races, or otherwise it will cause errors"
          ],
          name: [
            "Dragonian Prime Race2.0"
          ]
        }
      }
    },
    "troopersmith1.agemattersupdated": {
      loadAfter: {
        "dylan.csl": {
          name: [
            "Children, school and learning"
          ]
        }
      }
    },
    "troopersmith1.permafrost1.1": {
      loadBefore: {
        "dubwise.dubsbadhygiene": {
          name: [
            "Dubs Bad Hygiene"
          ]
        }
      }
    },
    "trunken753.animalhcybernetics": {
      loadAfter: {
        "oskarhpotocki141.vanillahanimalshexpandedhmhlivestock": {
          name: [
            "Vanilla Animals Expanded \u2014 Livestock"
          ]
        },
        "trunkenthkikohi125.cybernetichorganismhandhneuralhnetwork": {
          name: [
            "Cybernetic Organism and Neural Network"
          ]
        },
        "trunkenthluizi164.cybernetichwarfare": {
          name: [
            "Cybernetic Warfare"
          ]
        },
        "vanillaexpanded.vaeas": {
          name: [
            "Vanilla Animals Expanded \u2014 Arid Shrubland"
          ]
        },
        "vanillaexpanded.vaebf": {
          name: [
            "Vanilla Animals Expanded \u2014 Boreal Forest"
          ]
        },
        "vanillaexpanded.vaed": {
          name: [
            "Vanilla Animals Expanded \u2014 Desert"
          ]
        },
        "vanillaexpanded.vaeed": {
          name: [
            "Vanilla Animals Expanded \u2014 Extreme Desert"
          ]
        },
        "vanillaexpanded.vaeis": {
          name: [
            "Vanilla Animals Expanded \u2014 Ice Sheet"
          ]
        },
        "vanillaexpanded.vaetr": {
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Rainforest"
          ]
        },
        "vanillaexpanded.vaets": {
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Swamp"
          ]
        }
      }
    },
    "trunkenthkikohi125.cybernetichorganismhandhneuralhnetwork": {
      loadBefore: {
        "automatic.bionicicons": {
          name: [
            "Bionic icons"
          ]
        },
        "trunken753.animalhcybernetics": {
          name: [
            "Animal Cybernetics"
          ]
        },
        "trunkenthluizi164.cybernetichwarfare": {
          name: [
            "Cybernetic Warfare"
          ]
        },
        "ykara.epoe": {
          name: [
            "Expanded Prosthetics and Organ Engineering"
          ]
        }
      },
      loadAfter: {
        "atlas.androidtiers": {
          name: [
            "Android tiers"
          ]
        },
        "forsakens.fauna": {
          name: [
            "Forsakens: Fauna"
          ]
        },
        "kikohi387.jewelry": {
          name: [
            "Jewelry"
          ]
        },
        "trunken198.mechanoidhpower": {
          name: [
            "Mechanoid Power"
          ]
        }
      }
    },
    "twilight.craftableamps": {
      loadAfter: {
        "notfood.infused": {
          name: [
            "Infused"
          ]
        }
      }
    },
    "ty.malebodyrevision": {
      loadAfter: {
        "cp.detailed.body.textures.ii": {
          name: [
            "[CP] Detailed Body Textures II"
          ]
        }
      }
    },
    "ty.slenderfemalebody": {
      loadAfter: {
        "cp.detailed.body.textures.ii": {
          name: [
            "[CP] Detailed Body Textures II"
          ]
        }
      }
    },
    "uni.lamia": {
      loadBefore: {
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        },
        "sarg.geneticrimalphaanimals": {
          name: [
            "GeneticRim Alpha Animals Patch"
          ]
        }
      },
      loadAfter: {
        "sarg.alphaanimals": {
          name: [
            "Alpha Animals"
          ]
        },
        "sarg.geneticrim": {
          name: [
            "Genetic Rim"
          ]
        }
      }
    },
    "unlimitedhugs.allowtool": {
      loadBefore: {
        "fluffy.commandpalette": {
          name: [
            "Command Palette"
          ]
        }
      },
      loadAfter: {
        "dninemfive.d9framework": {
          name: [
            "D9 Framework"
          ]
        },
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "unlimitedhugs.hugslib": {
      loadBefore: {
        "dninemfive.d9framework": {
          name: [
            "D9 Framework"
          ]
        }
      },
      loadAfter: {
        "ludeon.rimworld.biotech": {
          name: [
            ""
          ]
        },
        "ludeon.rimworld.ideology": {
          name: [
            ""
          ]
        },
        "ludeon.rimworld.odyssey": {
          comment: "",
          name: "RimWorld - Odyssey"
        }
      }
    },
    "uuugggg.everybodygetsone": {
      loadAfter: {
        "falconne.bwm": {
          name: [
            "Better Workbench Management"
          ]
        }
      }
    },
    "uuugggg.replacestuff": {
      loadBefore: {
        "linkolas.programmablevents": {
          name: [
            "ProgrammableVents"
          ]
        }
      },
      loadAfter: {
        "unlimitedhugs.hugslib": {
          name: [
            "HugsLib"
          ]
        }
      }
    },
    "uuugggg.tdpack": {
      loadBefore: {
        "vinalx.researchpalforked": {
          name: [
            "ResearchPal - Forked"
          ]
        }
      }
    },
    "v1024.ebframework": {
      loadBefore: {
        "explodoboy.snsambitioncosmic": {
          name: [
            "Ambition of the Cosmic"
          ]
        },
        "mse2.core": {
          name: [
            "Medical System Expansion 2"
          ]
        },
        "sumghai.medpod": {
          name: [
            "MedPod"
          ]
        },
        "vat.epoeforked": {
          name: [
            "Expanded Prosthetics and Organ Engineering - Forked"
          ]
        }
      }
    },
    "v1024.medtexturerestore": {
      loadAfter: {
        "rah.rbsehc": {
          name: [
            "RBSE Hardcore Edition"
          ]
        }
      }
    },
    "vanillaexpanded.outposts": {
      loadAfter: {
        "pathavoid.kv.rw": {
          comment: [
            "When Vanilla Outposts Expanded is before Path Avoid, map generation is broken for ONLY Vanilla Expanded quests, such that transport pods being sent directly to those quests simply get erased from existence, as the map generation errors. Path Avoid and Outposts Expanded seem to both patch a function for map generation, and loading Outposts Expanded after Path Avoid seems to fix map generation for all Vanilla Expanded-related quests. (Rimworld Core quests and events seemed to work just fine still, somehow)."
          ],
          name: [
            "[KV] Path Avoid"
          ]
        }
      }
    },
    "vanillaexpanded.vaeau": {
      loadBefore: {
        "andross204.vanillahanimalshexpandedhuhpatchhpack": {
          name: [
            "Vanilla Animals Expanded - Patch Pack"
          ]
        }
      }
    },
    "vanillaexpanded.vanillatraitsexpanded": {
      loadBefore: {
        "gregorycurrie.animalgenetics": {
          name: [
            "Animal Genetics"
          ]
        },
        "mlie.fallouttraits": {
          name: [
            "Fallout Traits (Continued)"
          ]
        },
        "moloy559.moloytraits": {
          name: [
            "Moloy Traits"
          ]
        },
        "moretraitslots.kv.rw": {
          name: [
            "[KV] More Trait Slots",
            "[KV] More Trait Slots [1.4]"
          ]
        },
        "neceros.badcanbegood": {
          name: [
            "Bad Can Be Good"
          ]
        },
        "sierra.rtgt": {
          name: [
            ""
          ]
        }
      }
    },
    "vanillaexpanded.varme": {
      loadAfter: {
        "ceteam.combatextended": {
          comment: [
            'Prevents [Combat Extended] Patch operation Verse.PatchOperationAdd(/Defs/PawnKindDef[@Name="TribalChiefBase"]/apparelRequired) failed\nfile: [Rimworld_dir]\\Mods\\CombatExtended\\Patches\\Core\\PawnKindDefs_Humanlike\\PawnKinds.xml '
          ],
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        }
      }
    },
    "vanillaexpanded.vcefaddon": {
      loadBefore: {
        "ceteam.combatextended": {
          comment: [
            "CE tries to patch-remove item that added by VFE patch when Rimefeller detected."
          ],
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        }
      }
    },
    "vanillaexpanded.vfecore": {
      loadBefore: {
        "solaris.furniturebase": {
          name: [
            "GloomyFurniture"
          ]
        }
      }
    },
    "vanillaexpanded.vfesecurity": {
      loadAfter: {
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          comment: [
            "Medieval factions may use artillary outside their tech level unless VFE security is loaded after VFE Medieval"
          ],
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        }
      }
    },
    "vanillaexpanded.vplantse": {
      loadAfter: {
        "regrowth.botr.core": {
          name: [
            "ReGrowth: Core"
          ]
        }
      }
    },
    "vanillaexpanded.vtexe": {
      loadAfter: {
        "bs.mbifvte": {
          comment: [
            "Icons for icon-less mods are not overridden"
          ],
          name: [
            "Bradson's Main Button Icons for Vanilla Textures Expanded"
          ]
        }
      }
    },
    "vanillaexpanded.vwe": {
      loadBefore: {
        "oskarpotocki.vfe.pirates": {
          comment: [
            "Needs to be after VWE - Laser"
          ],
          name: [
            "Vanilla Factions Expanded - Pirates"
          ]
        },
        "vanillaexpanded.vwel": {
          comment: [
            "Needs to be loaded after VWE but before VFE - Pirates"
          ],
          name: [
            "Vanilla Weapons Expanded - Laser"
          ]
        },
        "tro.soundscape.enhanced": {
          comment: "Patch error for Shot_SniperRifle if loaded after RSE, as RSE replaces the entire sound definition",
          name: "Rimworld: Soundscape Enhanced"
        }
      }
    },
    "vanillaexpanded.vwel": {
      loadBefore: {
        "oskarpotocki.vfe.pirates": {
          comment: [
            "keep VWE - laser abouve VFE - pirates to prevent red error on start up.",
            "Fixes cannot find parentnode red error on launch"
          ],
          name: [
            "Vanilla Factions Expanded - Pirates"
          ]
        }
      },
      loadAfter: {
        "vanillaexpanded.vwe": {
          name: [
            "Vanilla Weapons Expanded"
          ]
        }
      }
    },
    "vanillasky.astorielfa": {
      loadAfter: {
        "daemon976.facialanimationplus": {
          comment: [
            "Overwite Nals with VS to use VS"
          ],
          name: [
            "Nals Facial Animation for HAR"
          ]
        }
      }
    },
    "vanillasky.crystalloidfa": {
      loadAfter: {
        "daemon976.facialanimationplus": {
          comment: [
            "Overwite Nals with VS to use VS"
          ],
          name: [
            "Nals Facial Animation for HAR"
          ]
        }
      }
    },
    "vanillastorytellersexpanded.winstonwave": {
      loadBefore: {
        "imranfish.xmlextensions": {
          comment: [
            'mod config "waves" tab error'
          ],
          name: [
            "XML Extensions"
          ]
        },
        "vanillaexpanded.ui": {
          comment: [
            'mod config "waves" tab error'
          ],
          name: [
            "Vanilla UI Expanded"
          ]
        }
      },
      loadAfter: {
        "oskarpotocki.vanillafactionsexpanded.core": {
          comment: "it needs framework to be loaded prior.",
          name: "Vanilla Expanded Framework"
        }
      }
    },
    "vanya.outsource.bodytypeextend": {
      loadBefore: {
        "nals.facialanimation": {
          name: [
            "[NL] Facial Animation - WIP"
          ]
        }
      }
    },
    "vanya.outsource.qwyanimals": {
      loadBefore: {
        "roolo.giddyupcore": {
          name: [
            "Giddy-up! Core"
          ]
        },
        "sineswiper.xenobionicpatcher": {
          name: [
            "Xenobionic Patcher",
            "Xenobionic Patcher CONTINUED"
          ]
        }
      }
    },
    "vat.epoeforked": {
      loadBefore: {
        "craftedmutants.velcroboy333": {
          name: [
            "Crafted Mutants(continued+expanded)"
          ]
        },
        "mse2.core": {
          name: [
            "Medical System Expansion 2"
          ]
        },
        "ogliss.mythos.extendedhumanbodysimulation": {
          name: [
            "Extended Human Body Simulation"
          ]
        },
        "vat.epoeforkedroyalty": {
          name: [
            "EPOE-Forked: Royalty DLC expansion"
          ]
        }
      },
      loadAfter: {
        "kikohi.cybernetic": {
          name: [
            "Cybernetic Organism and Neural Network"
          ]
        },
        "syrchalis.universalfermenter": {
          name: [
            "[SYR] Universal Fermenter"
          ]
        }
      }
    },
    "vat.epoeforkedroyalty": {
      loadBefore: {
        "mse2.core": {
          name: [
            "Medical System Expansion 2"
          ]
        }
      }
    },
    "velc.hatsdisplayselection": {
      loadAfter: {
        "ceteam.combatextended": {
          comment: [
            "load order stated by the modder himself at mod's workshop page"
          ],
          name: [
            "Combat Extended",
            "Combat Extended (Unofficial)"
          ]
        },
        "erdelf.humanoidalienraces": {
          comment: [
            "load order stated by the modder himself at mod's workshop page"
          ],
          name: [
            "Humanoid Alien Races"
          ]
        }
      }
    },
    "vengyr.better.german.shepherd": {
      loadAfter: {
        "vanillaexpanded.vanillaanimalsexpanded": {
          comment: [
            "Replace Cats And Dogs Module For 1.4"
          ],
          name: [
            "Vanilla Animals Expanded"
          ]
        }
      }
    },
    "venomancer777.forgelings": {
      loadBefore: {
        "antaioz.tdiner": {
          comment: [
            "Errors cause when Forgelings try to eat and Table Diner loaded first."
          ],
          name: [
            "Table Diner"
          ]
        }
      }
    },
    "verriganholmes.automatonii.automatoniimod": {
      loadAfter: {
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        }
      }
    },
    "verriganholmes.verr.verrmod": {
      loadAfter: {
        "codyspring.vtexeme": {
          name: [
            "Vanilla Textures Expanded - Mod Expansion"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.core": {
          name: [
            "Vanilla Expanded Framework"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        },
        "oskarpotocki.vanillafactionsexpanded.settlersmodule": {
          name: [
            "Vanilla Factions Expanded - Settlers"
          ]
        },
        "vanillaexpanded.vaeas": {
          name: [
            "Vanilla Animals Expanded \u2014 Arid Shrubland"
          ]
        },
        "vanillaexpanded.vaeau": {
          name: [
            "Vanilla Animals Expanded \u2014 Australia"
          ]
        },
        "vanillaexpanded.vaebf": {
          name: [
            "Vanilla Animals Expanded \u2014 Boreal Forest"
          ]
        },
        "vanillaexpanded.vaecd": {
          name: [
            "Vanilla Animals Expanded \u2014 Cats and Dogs"
          ]
        },
        "vanillaexpanded.vaed": {
          name: [
            "Vanilla Animals Expanded \u2014 Desert"
          ]
        },
        "vanillaexpanded.vaeed": {
          name: [
            "Vanilla Animals Expanded \u2014 Extreme Desert"
          ]
        },
        "vanillaexpanded.vaeis": {
          name: [
            "Vanilla Animals Expanded \u2014 Ice Sheet"
          ]
        },
        "vanillaexpanded.vaet": {
          name: [
            "Vanilla Animals Expanded \u2014 Tundra"
          ]
        },
        "vanillaexpanded.vaetr": {
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Rainforest"
          ]
        },
        "vanillaexpanded.vaets": {
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Swamp"
          ]
        },
        "vanillaexpanded.vappe": {
          name: [
            "Vanilla Apparel Expanded"
          ]
        },
        "vanillaexpanded.varme": {
          name: [
            "Vanilla Armour Expanded"
          ]
        },
        "vanillaexpanded.vcef": {
          name: [
            "Vanilla Fishing Expanded"
          ]
        },
        "vanillaexpanded.vee": {
          name: [
            "Vanilla Events Expanded",
            "Russian version Vanilla Events Expanded"
          ]
        },
        "vanillaexpanded.vfeart": {
          name: [
            "Vanilla Furniture Expanded - Art"
          ]
        },
        "vanillaexpanded.vfecore": {
          name: [
            "Vanilla Furniture Expanded"
          ]
        },
        "vanillaexpanded.vfefarming": {
          name: [
            "Vanilla Furniture Expanded - Farming"
          ]
        },
        "vanillaexpanded.vfemedical": {
          name: [
            "Vanilla Furniture Expanded - Medical Module"
          ]
        },
        "vanillaexpanded.vfepower": {
          name: [
            "Vanilla Furniture Expanded - Power"
          ]
        },
        "vanillaexpanded.vfeproduction": {
          name: [
            "Vanilla Furniture Expanded - Production"
          ]
        },
        "vanillaexpanded.vfesecurity": {
          name: [
            "Vanilla Furniture Expanded - Security"
          ]
        },
        "vanillaexpanded.vfespacer": {
          name: [
            "Vanilla Furniture Expanded - Spacer Module"
          ]
        },
        "vanillaexpanded.vhe": {
          name: [
            "Vanilla Hair Expanded"
          ]
        },
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        },
        "vanillaexpanded.vwe": {
          name: [
            "Vanilla Weapons Expanded"
          ]
        },
        "vanillaexpanded.vwel": {
          name: [
            "Vanilla Weapons Expanded - Laser"
          ]
        },
        "vanillaexpanded.vweq": {
          name: [
            "Vanilla Weapons Expanded - Quickdraw"
          ]
        }
      }
    },
    "vexedtrees980.rimrobots": {
      loadBefore: {
        "dankpyon.medieval.overhaul": {
          comment: [
            "Fixes 'Could not load UnityEngine.Texture2D at Filth/TarFilthA' at startup",
            "Fixes Could not load UnityEngine.Texture2D at Filth/TarFilthA at startup"
          ],
          name: [
            "Medieval Overhaul",
            "Medieval Overhaul (unofficial)"
          ]
        }
      }
    },
    "vexedtrees980.rimuhiversi": {
      loadAfter: {
        "oskarpotocki.vanillafactionsexpanded.medievalmodule": {
          comment: [
            "Rim-Hivers applies certain patches to all fish types when Vanilla Fishing Expanded is also loaded. As a result of this, Rim-Hivers! must be loaded after any mod which adds any new fish or there will be some errors. Check this post for details: https://steamcommunity.com/workshop/filedetails/discussion/2506643795/3113657065279669011/?ctp=8#c3274690571060222316"
          ],
          name: [
            "Vanilla Factions Expanded - Medieval"
          ]
        },
        "regrowth.botr.core": {
          comment: [
            "Regrowth adds new fish for VEF that Rim-Hivers needs to patch"
          ],
          name: [
            "ReGrowth: Core"
          ]
        },
        "regrowth2.extinctanimals": {
          comment: [
            "Rim-Hivers applies certain patches to all fish types when Vanilla Fishing Expanded is also loaded. As a result of this, Rim-Hivers! must be loaded after any mod which adds any new fish or there will be some errors. Check this post for details: https://steamcommunity.com/workshop/filedetails/discussion/2506643795/3113657065279669011/?ctp=8#c3274690571060222316",
            "Regrowth adds new fish for VEF that Rim-Hivers needs to patch"
          ],
          name: [
            "ReGrowth Remastered: Extinct Animals"
          ]
        }
      }
    },
    "vfme.caravanpacks": {
      loadAfter: {
        "erin.mountain": {
          name: [
            "Erin's Mountain Animals"
          ]
        },
        "oskarpotocki.vfe.insectoid": {
          name: [
            "Vanilla Factions Expanded - Insectoids"
          ]
        },
        "oskarpotocki.vfe.vikings": {
          name: [
            "Vanilla Factions Expanded - Vikings"
          ]
        },
        "regrowth.botr.extinctanimalspack": {
          name: [
            "ReGrowth: Extinct Animals"
          ]
        },
        "vanillaexpanded.vaeas": {
          name: [
            "Vanilla Animals Expanded \u2014 Arid Shrubland"
          ]
        },
        "vanillaexpanded.vaeau": {
          name: [
            "Vanilla Animals Expanded \u2014 Australia"
          ]
        },
        "vanillaexpanded.vaebf": {
          name: [
            "Vanilla Animals Expanded \u2014 Boreal Forest"
          ]
        },
        "vanillaexpanded.vaecd": {
          name: [
            "Vanilla Animals Expanded \u2014 Cats and Dogs"
          ]
        },
        "vanillaexpanded.vaed": {
          name: [
            "Vanilla Animals Expanded \u2014 Desert"
          ]
        },
        "vanillaexpanded.vaeis": {
          name: [
            "Vanilla Animals Expanded \u2014 Ice Sheet"
          ]
        },
        "vanillaexpanded.vaet": {
          name: [
            "Vanilla Animals Expanded \u2014 Tundra"
          ]
        },
        "vanillaexpanded.vaetr": {
          name: [
            "Vanilla Animals Expanded \u2014 Tropical Rainforest"
          ]
        }
      }
    },
    "vfme.simplysimpletofu": {
      loadAfter: {
        "imranfish.xmlextensions": {
          comment: [
            "VFME-SST supports XML extensions, but only if loaded after"
          ],
          name: [
            "XML Extensions"
          ]
        }
      }
    },
    "vinalx.researchpalforked": {
      loadAfter: {
        "uuugggg.tdpack": {
          name: [
            "TD Enhancement Pack"
          ]
        }
      }
    },
    "wagwansugar627.dragonhmod": {
      loadAfter: {
        "spino.megafauna": {
          name: [
            "Megafauna"
          ]
        }
      }
    },
    "wemd.expfloorsdropdownmenuaddon": {
      loadAfter: {
        "wemd.simpleconcrete": {
          name: [
            "[WD] Simple Concrete"
          ]
        }
      }
    },
    "whooooooooooo.smoothwalls": {
      loadAfter: {
        "dismarzero.vgp.vgpvegetablegarden": {
          name: [
            "VGP Vegetable Garden"
          ]
        }
      }
    },
    "windchime.animaladjustments": {
      loadAfter: {
        "oken.nouselessanimals": {
          name: [
            "No Useless Animals"
          ]
        }
      }
    },
    "windowsxp.realisticplanets": {
      loadBefore: {
        "biomesteam.biomesislands": {
          name: [
            "Biomes! Islands"
          ]
        },
        "biomesteam.oasis": {
          name: [
            "Biomes! Oasis"
          ]
        },
        "regrowth.botr.aspenforest": {
          name: [
            "ReGrowth: Aspen"
          ]
        },
        "regrowth.botr.wastelands": {
          name: [
            "ReGrowth: Wastelands"
          ]
        },
        "sarg.alphabiomes": {
          name: [
            "Alpha Biomes"
          ]
        },
        "zylle.morevanillabiomes": {
          name: [
            "More Vanilla Biomes"
          ]
        }
      },
      loadAfter: {
        "configurablemaps.kv.rw": {
          comment: [
            "recommended order from Steam mod page"
          ],
          name: [
            "[KV] Configurable Maps"
          ]
        },
        "factioncontrol.kv.rw": {
          comment: [
            "This mod needs to load before Realistic Planets Continued, as stated in the Realistic Planets Continued mod page",
            "recommended order from Steam mod page"
          ],
          name: [
            "[KV] Faction Control"
          ]
        },
        "kentington.saveourship2": {
          comment: [
            'Dev Comment on Mod page of RP: "Note that if you are using Save our Ship 2, it should be somewhere above realistic planets in the mod load order."'
          ],
          name: [
            "Save Our Ship 2"
          ]
        }
      }
    },
    "wroycesr.bettermechanoidparts": {
      loadAfter: {
        "jgh.wth": {
          comment: [
            "Overwrites texture from retexture mod"
          ],
          name: [
            "WTH retexture"
          ]
        },
        "roolo.whatthehack": {
          comment: [
            "Main Dependancy"
          ],
          name: [
            "What the hack?!"
          ]
        }
      }
    },
    "wroycesr.removedbionicgraphics": {
      loadAfter: {
        "citizenkanye.eyeprosthetics": {
          comment: [
            "Removed Bionic Textures from this mod"
          ],
          name: [
            "[CZK] Eye Prosthetics"
          ]
        },
        "ludeon.rimworld": {
          comment: [
            "Removed Bionic Textures from the base game"
          ],
          name: [
            ""
          ]
        },
        "xrushha.superbprosthetics": {
          comment: [
            "Removed Bionic Textures from this mod"
          ],
          name: [
            "Superb Prosthetics"
          ]
        }
      }
    },
    "wtmaster.rimflix.overlord": {
      loadAfter: {
        "jelly.rimflix": {
          comment: [
            'jelly.rimflix is the "Modded Edition" of aznplucky.RimFlix, by the same author. It adds compatibility for some VFE - Spacer items. The author says one can be freely substituted for the other.'
          ],
          name: [
            "RimFlix"
          ]
        }
      }
    },
    "xahkarias.evolvedorgansredux": {
      loadBefore: {
        "sineswiper.xenobionicpatcher": {
          name: [
            "Xenobionic Patcher",
            "Xenobionic Patcher CONTINUED"
          ]
        }
      },
      loadAfter: {
        "dubwise.dubsbadhygiene": {
          name: [
            "Dubs Bad Hygiene"
          ]
        },
        "vat.epoeforked": {
          name: [
            "Expanded Prosthetics and Organ Engineering - Forked"
          ]
        }
      }
    },
    "xavior.glitertech": {
      loadBefore: {
        "3tes.cgtwaa": {
          name: [
            "Craftable Glitter Tech Weapons and Apparels Continued",
            "FAserver Fixes CGTWaAC"
          ]
        }
      }
    },
    "xavior.glittertech": {
      loadBefore: {
        "brat.unstuffgt": {
          comment: [
            "Not recognizing Unoffical 1.3 for Glitter Tech. Being placed before."
          ],
          name: [
            "Stuff Off, GlitterTech"
          ]
        },
        "certainty.glittertech.polynerf": {
          comment: [
            "Not recognizing Unoffical 1.3 for Glitter Tech. Being placed before."
          ],
          name: [
            "Glitter Tech Poly Nerf"
          ]
        },
        "certainty.glittertech.rebalanced": {
          comment: [
            "Not recognizing Unoffical 1.3 for Glitter Tech. Being placed before."
          ],
          name: [
            "Glitter Tech Weapon Rebalance"
          ]
        }
      }
    },
    "xeonovadan.tinytweaks": {
      loadAfter: {
        "vanillaexpanded.vfeproduction": {
          name: [
            "Vanilla Furniture Expanded - Production"
          ]
        }
      }
    },
    "xeonovadan.turretextensions": {
      loadBefore: {
        "neceros.simpleturrets": {
          name: [
            "Simple Turrets"
          ]
        }
      }
    },
    "xeros08.xeniteindustries.mechdistrict": {
      loadAfter: {
        "xeros08.xeniteindustries.core": {
          name: [
            "Xenite Industries"
          ]
        }
      }
    },
    "xun.wikirim": {
      loadAfter: {
        "mlie.wikirim": {
          name: [
            "[O21] WikiRim (Continued)"
          ]
        }
      }
    },
    "y1nalin.vfesreinforcedembrasure": {
      loadAfter: {
        "vanillaexpanded.vfesecurity": {
          name: [
            "Vanilla Furniture Expanded - Security"
          ]
        }
      }
    },
    "ykara.epoe": {
      loadAfter: {
        "atlas.androidtiers": {
          name: [
            "Android tiers"
          ]
        },
        "hh.at.fixesntweaks": {
          name: [
            "Android tiers - Fixes + Tweaks"
          ]
        },
        "hh.atgynoids.atgynoidssubmod": {
          name: [
            "Android Tiers - Gynoids [1.2]"
          ]
        }
      }
    },
    "yoann.regrowthungrowablepatch": {
      loadAfter: {
        "regrowth.botr.aspenforest": {
          name: [
            "ReGrowth: Aspen"
          ]
        },
        "regrowth.botr.borealforestexpansion": {
          name: [
            "ReGrowth: Boreal"
          ]
        },
        "regrowth.botr.coldbogexpansion": {
          name: [
            ""
          ]
        },
        "regrowth.botr.core": {
          name: [
            "ReGrowth: Core"
          ]
        },
        "regrowth.botr.desertexpansion": {
          name: [
            "ReGrowth: Desert Expansion"
          ]
        },
        "regrowth.botr.temperateforestexpansion": {
          name: [
            "ReGrowth: Temperate"
          ]
        },
        "regrowth.botr.tundraexpansion": {
          name: [
            "ReGrowth: Tundra"
          ]
        },
        "regrowth.botr.wastelands": {
          name: [
            "ReGrowth: Wastelands"
          ]
        }
      }
    },
    "yrtwof.everythingtable": {
      loadAfter: {
        "mlie.tinyworkbenchs": {
          comment: [
            "Tiny Workbenches has no bills aside from recycling if loaded after EverythingTable"
          ],
          name: [
            "Tiny Workbenchs (Continued)"
          ]
        }
      }
    },
    "zhrocks11.letstrade": {
      loadBefore: {
        "sjaak31367.zoologicalorbitaltraders": {
          name: [
            "Zoological Orbital Traders"
          ]
        },
        "sjaak31367.zoologicaltradercaravans": {
          name: [
            "Zoological Trader Caravans"
          ]
        }
      }
    },
    "zhrocks11.natureisbeautiful": {
      loadBefore: {
        "smashphil.boats": {
          name: [
            "Boats"
          ]
        }
      }
    },
    "zhrocks11.stackablechunks": {
      loadBefore: {
        "owlchemist.scatteredstones": {
          comment: [
            "Stackable Chunks has no effect if loaded after Scattered Stones. They appear to work properly in this order."
          ],
          name: [
            "Scattered Stones"
          ]
        }
      }
    },
    "zodgilla.vanillameleeretexture": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          name: [
            "Vanilla Textures Expanded"
          ]
        }
      }
    },
    "zylle.alphabiomesmatscompat": {
      loadAfter: {
        "sarg.alphabiomes": {
          name: [
            "Alpha Biomes"
          ]
        }
      }
    },
    "zylle.carpetleatherfloor": {
      loadAfter: {
        "fluffy.stuffedfloors": {
          comment: [
            "exceptions/errors - needs base def from this mod to function."
          ],
          name: [
            "Stuffed Floors"
          ]
        }
      }
    },
    "zylle.gemstones": {
      loadBefore: {
        "kikohi.jewelry": {
          name: [
            "Jewelry"
          ]
        }
      }
    },
    "zylle.morevanillabiomes": {
      loadBefore: {
        "herdmigration.velcroboy333": {
          name: [
            "Herd Migration Revival(revived)"
          ]
        }
      }
    },
    "funkyshit.mods.worldedit.rimcities": {
      loadAfter: {
        "cabbage.rimcities": {
          comment: "This is a patch for Rimcities, thus it should be loaded after Rimcities.",
          name: "RimCities"
        },
        "funkyshit.mods.worldedit": {
          comment: "This is a patch for WE, thus it should be loaded after WE.",
          name: "WorldEdit 2.0"
        }
      }
    },
    "funkyshit.mods.worldedit.geologicallandforms": {
      loadAfter: {
        "funkyshit.mods.worldedit": {
          comment: "This is a patch for WE, thus it should be loaded after WE.",
          name: "WorldEdit 2.0"
        },
        "m00nl1ght.geologicallandforms": {
          comment: "This is a patch for Geological Landforms, thus it should be loaded after Geological Landforms.",
          name: "Geological Landforms"
        }
      }
    },
    "taranchuk.performanceoptimizer": {
      loadBefore: {
        "krkr.rocketman": {
          comment: "Rocketman always last!",
          name: "RocketMan - Performance Mod"
        },
        "vr.missilegirl": {
          comment: "Rocketman fork, should always be last",
          name: "Missile Girl - Performance Mod"
        }
      },
      loadBottom: {
        comment: "Performance mods generally do better, when loaded later.",
        value: true
      }
    },
    "dubwise.dubsperformanceanalyzer.steam": {
      loadBefore: {
        "krkr.rocketman": {
          comment: "Rocketman always last!",
          name: "RocketMan - Performance Mod"
        },
        "vr.missilegirl": {
          comment: "Rocketman fork, should always be last",
          name: "Missile Girl - Performance Mod"
        }
      },
      loadBottom: {
        comment: "Performance mods generally have the most impact when loaded last.",
        value: true
      }
    },
    "yanzihko.yzrcm": {
      loadBefore: {
        "yanzihko.bdfp": {
          comment: "Framework dependency",
          name: "Braixen and Delphox - Fire Pokemon [1.5]"
        },
        "yanzihko.eespm": {
          comment: "Framework dependency",
          name: "Eeveelutions - Espeon Module [1.5]"
        },
        "yanzihko.eevem": {
          comment: "Framework dependency",
          name: "Eeveelutions - Eevee Module [1.5]"
        },
        "yanzihko.eflarm": {
          comment: "Framework dependency",
          name: "Eeveelutions - Flareon Module [1.5]"
        },
        "yanzihko.eglacm": {
          comment: "Framework dependency",
          name: "Eeveelutions - Glaceon Module [1.5]"
        },
        "yanzihko.ejoltm": {
          comment: "Framework dependency",
          name: "Eeveelutions - Jolteon Module [1.5]"
        },
        "yanzihko.eleafm": {
          comment: "Framework dependency",
          name: "Eeveelutions - Leafeon Module [1.5]"
        },
        "yanzihko.esylvm": {
          comment: "Framework dependency",
          name: "Eeveelutions - Sylveon Module [1.5]"
        },
        "yanzihko.eumbm": {
          comment: "Framework dependency",
          name: "Eeveelutions - Umbreon Module [1.5]"
        },
        "yanzihko.evapm": {
          comment: "Framework dependency",
          name: "Eeveelutions - Vaporeon Module [1.5]"
        },
        "yanzihko.ffr": {
          comment: "Framework dependency",
          name: "Feles - Felines of the Rim [1.5]"
        },
        "yanzihko.gfp": {
          comment: "Framework dependency",
          name: "Gardevoir - Fairy Pokemon [1.5]"
        },
        "yanzihko.ibdfpa": {
          comment: "Framework dependency",
          name: "Icephox - Braixen and Delphox Addon [1.5]"
        },
        "yanzihko.kfls": {
          comment: "Framework dependency",
          name: "Kisalfar and Fress\xE1lfar - Lost Project [1.5]"
        },
        "yanzihko.ldw": {
          comment: "Framework dependency",
          name: "Lombax - Desert Warriors [1.5]"
        },
        "yanzihko.mmp": {
          comment: "Framework dependency",
          name: "Meowstic - Mystic Pokemon [1.5]"
        },
        "yanzihko.vaf": {
          comment: "Framework dependency",
          name: "Vulpes - Adorable Foxes [1.5]"
        },
        "yanzihko.zip": {
          comment: "Framework dependency",
          name: "Zoroark - Illusion Pokemon [1.5]"
        }
      }
    },
    "telardo.multifloors": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          comment: "Vanilla Textures Expanded breaks the Floors tab UI if MultiFloors is loaded before VTE.",
          name: "Vanilla Textures Expanded"
        }
      }
    },
    "oskarpotocki.vanillavehiclesexpanded": {
      loadAfter: {
        "biomesteam.biomescaverns": {
          comment: "Breaks World Generation and World Loading in general if this is loaded prior to the various Biomes! mods.",
          name: "Biomes! Caverns"
        },
        "biomesteam.biomescore": {
          comment: "Breaks World Generation and World Loading in general if this is loaded prior to the various Biomes! mods.",
          name: "Biomes! Core"
        },
        "biomesteam.biomesfossils": {
          comment: "Breaks World Generation and World Loading in general if this is loaded prior to the various Biomes! mods.",
          name: "Biomes! Fossils"
        },
        "biomesteam.biomesislands": {
          comment: "Breaks World Generation and World Loading in general if this is loaded prior to the various Biomes! mods.",
          name: "Biomes! Islands"
        },
        "biomesteam.oasis": {
          comment: "Breaks World Generation and World Loading in general if this is loaded prior to the various Biomes! mods.",
          name: "Biomes! Oasis"
        }
      }
    },
    "nuanki.localflight": {
      loadAfter: {
        "jahv.spacervehicleshal.continued": {
          comment: "Should be loaded else it doesnt work.",
          name: "Titan Vehicles Continued"
        }
      }
    },
    "cantaloupe.onesiesforall.nerfed": {
      loadAfter: {
        "cantaloupe.onesiesforall": {
          comment: "It should be loaded after to apply the patch.",
          name: "OnesiesForAll"
        }
      }
    },
    "imranfish.xmlextensions": {
      loadBefore: {
        "unlimitedhugs.hugslib": {
          comment: "Should be loaded as high up as possible after DLC ",
          name: "HugsLib"
        }
      },
      loadAfter: {
        "ludeon.rimworld.anomaly": {
          comment: "Should Always load after DLC",
          name: "RimWorld - Anomaly"
        },
        "ludeon.rimworld.biotech": {
          comment: "Should Always load after DLC",
          name: "RimWorld - Biotech"
        },
        "ludeon.rimworld.ideology": {
          comment: "Should Always load after DLC",
          name: "RimWorld - Ideology"
        },
        "ludeon.rimworld.odyssey": {
          comment: "Should Always load after DLC",
          name: "RimWorld - Odyssey"
        },
        "ludeon.rimworld.royalty": {
          comment: "Should Always load after DLC",
          name: "RimWorld - Royalty"
        }
      },
      loadTop: {
        comment: "Should be Treated as Tier-1 mod",
        value: true
      }
    },
    "vinzero.revia.facialanimation": {
      loadAfter: {
        "fs.reviaracebiotech": {
          comment: "Should be Loaded after this as this is the Compatible Biotech Version of Revia Race HAR version ",
          name: "Revia Race - biotech"
        }
      }
    },
    "nota.bigfanof.lassos": {
      loadAfter: {
        "co.uk.epicguru.meleeanimation": {
          comment: "Should load After Melee Animation else there will be TONS OF ERRORS spammed permanently.",
          name: "Melee Animation"
        }
      }
    },
    "mlie.syrtraitvalue": {
      loadBefore: {
        "consolidatedtraits.lc.rw": {
          comment: "to load before all trait mods, per mod description",
          name: "[LC] Consolidated Traits"
        },
        "mlie.sexualitytraits": {
          comment: "to load before all trait mods, per mod description",
          name: "Sexuality Traits (Continued)"
        },
        "vanillaexpanded.vanillatraitsexpanded": {
          comment: "to load before all trait mods, per mod description",
          name: "Vanilla Traits Expanded"
        },
        "vanillaexpanded.vcef": {
          comment: "to load before all trait mods, per mod description (fisherman trait)",
          name: "Vanilla Fishing Expanded"
        }
      }
    },
    "ghostdata.lifelessons.medicalmishaps": {
      loadBefore: {
        "tofudriver.medicaltabforked": {
          comment: "hours of trial and error",
          name: "Medical Tab - Forked"
        },
        "uuugggg.smartmedicine": {
          comment: "hours of trial and error",
          name: "Smart Medicine"
        }
      }
    },
    "van.beasts": {
      loadAfter: {
        "ceteam.combatextended": {
          comment: "load after CE so patch can work",
          name: "Combat Extended"
        }
      }
    },
    "ceteam.combatextended": {
      loadBefore: {
        "almantuxas.dcace": {
          comment: "load CE before ammo mods",
          name: "Diffusing Charge Ammo - CE"
        },
        "collapse.dunesofrim.atreides": {
          comment: "load CE before mods with builtin CE patches",
          name: "Dune: Atreides Armour & Weapon Pack"
        },
        "collapse.dunesofrim.harkonnen": {
          comment: "load CE before mods with builtin CE patches",
          name: "Dune: Harkonnen Armour & Weapon Pack"
        },
        "com.distman.gastrap": {
          comment: "this mod has been reported by the creator to be required to be loaded after CE to work. reportedly causes map generation issues otherwise.",
          name: "Gas Traps And Shells"
        },
        "el.invmech": {
          comment: "patch Dependency",
          name: "Mechanoid Invaders"
        },
        "gogatio.mechanoidupgrades": {
          comment: "Patch dependency",
          name: "Mechanoid Upgrades"
        },
        "gogatio.mechanoidupgrades.anomaly": {
          comment: "Patch dependency",
          name: "Mechanoid Upgrades - Anomaly"
        },
        "gogatio.mechanoidupgrades.archotech": {
          comment: "Patch dependency",
          name: "Mechanoid Upgrades - Archotech"
        },
        "keshash.ammovarietygrenadelaunchers": {
          comment: "load CE before ammo mods",
          name: "Ammo Variety - Grenade Launchers"
        },
        "keshash.ammovarietyshotgun": {
          comment: "load CE before ammo mods",
          name: "Ammo Variety - Shotguns"
        },
        "keshash.ammovarietyshotgunbloat": {
          comment: "load CE before ammo mods",
          name: "Ammo Variety - Shotguns - Bloat Module"
        },
        "sgg1.qcora": {
          comment: "load CE before mods with builtin CE patches",
          name: "Quasimorph - Church Of Revelation armoury"
        },
        "sgg1.qra": {
          comment: "load CE before mods with builtin CE patches",
          name: "Quasimorph - Realware\u2122 armoury"
        },
        "sgg1.qrc": {
          comment: "load CE before mods with builtin CE patches",
          name: "Quasimorph - Mercenary contracts"
        },
        "vr.combatextendedimportantammo": {
          comment: "load CE before ammo mods",
          name: "Combat Extended Even More Important Ammo"
        }
      }
    },
    "tied.parkaretex": {
      loadAfter: {
        "gerrymon.uvt": {
          comment: "Gerrymon's Upscaled Vanilla Textures has a parka texture, and thus conflicts with Parka Retexture. Parka Retexture should be given priority as it is more specific.",
          name: "Gerrymon's Upscaled Vanilla Textures"
        }
      }
    },
    "jijiang.red.eyes": {
      loadAfter: {
        "airetexture.core": {
          comment: "Otherwise the mod overwrites the fix",
          name: "AI Upscaled Textures - Core"
        }
      }
    },
    "jijiang.eyes": {
      loadAfter: {
        "airetexture.core": {
          comment: "Otherwise the mod overwrites the fix",
          name: "AI Upscaled Textures - Core"
        }
      }
    },
    "cassie.hiddeneyes": {
      loadAfter: {
        "airetexture.core": {
          comment: "Otherwise the mod overwrites the fix",
          name: "AI Upscaled Textures - Core"
        }
      }
    },
    "adaptive.storage.framework": {
      loadAfter: {
        "ludeon.rimworld.anomaly": {
          comment: "Load after dlc",
          name: "RimWorld - Anomaly"
        },
        "ludeon.rimworld.biotech": {
          comment: "Load after dlc",
          name: "RimWorld - Biotech"
        },
        "ludeon.rimworld.ideology": {
          comment: "Load after dlc",
          name: "RimWorld - Ideology"
        },
        "ludeon.rimworld.odyssey": {
          comment: "Load after dlc",
          name: "RimWorld - Odyssey"
        },
        "ludeon.rimworld.royalty": {
          comment: "Load after dlc",
          name: "RimWorld - Royalty"
        }
      }
    },
    "owlchemist.cherrypicker": {
      loadAfter: {
        "brrainz.harmony": {
          comment: "Always Load After Harmony",
          name: "Harmony"
        }
      }
    },
    "ferny.betterarchitect": {
      incompatibleWith: {
        "deadmano.rimanoarchitecticons": {
          comment: "is included in this mod",
          name: "Rimano: Architect Icons"
        }
      }
    },
    "shilica.smallerplanet": {
      incompatibleWith: {
        "oblitus.mylittleplanet": {
          comment: "Overlapping features",
          name: "My Little Planet"
        }
      }
    },
    "oblitus.mylittleplanet": {
      incompatibleWith: {
        "shilica.smallerplanet": {
          comment: "Overlapping features",
          name: "Smaller Planet"
        }
      }
    },
    "usagirei.lootgoblin": {
      incompatibleWith: {
        "ogre.ogrestack": {
          comment: "Overlapping functionality",
          name: "OgreStack"
        }
      }
    },
    "ogre.ogrestack": {
      incompatibleWith: {
        "usagirei.lootgoblin": {
          comment: "Overlapping functionality",
          name: "Loot Goblin"
        }
      }
    },
    "fxz.solaris.ratkinracemod.odyssey": {
      loadBefore: {
        "bbb.ratkinweapon.morefailure": {
          comment: "Add sorting rules for the temporary version",
          name: "Ratkin Weapons+"
        },
        "fxz.ratkin.facialanimation": {
          comment: "Add sorting rules for the temporary version",
          name: "Hyacinth's Ratkin Facial Animation"
        },
        "fxz.ratkinfaction": {
          comment: "Add sorting rules for the temporary version",
          name: "Ratkin Faction+"
        },
        "momanacha.ratkinbodyretexture": {
          comment: "Add sorting rules for the temporary version",
          name: "Ratkin Body Retexture"
        },
        "momanacha.rkhairexpanded": {
          comment: "Add sorting rules for the temporary version",
          name: "Ratkin Hairstyle Expanded"
        },
        "oark.ratkinfaction.geneexpand": {
          comment: "Add sorting rules for the temporary version",
          name: "[OA]Ratkin Gene Expand"
        },
        "oark.ratkinfaction.oberoniaaurea": {
          comment: "Add sorting rules for the temporary version",
          name: "[OA]Ratkin Faction: Oberonia aurea"
        },
        "oark.ratkinfaction.scenarioexpand.snowstorm": {
          comment: "Add sorting rules for the temporary version",
          name: "[OA]Ratkin Scenario: Snowstorm Orphan"
        },
        "oark.ratkinknightorderfurniture": {
          comment: "Add sorting rules for the temporary version",
          name: "[OA]Ratkin : Knight Order(Furniture)"
        },
        "thewwworld.ratkinnameplus": {
          comment: "Add sorting rules for the temporary version",
          name: "\u9F20\u65CF\u540D\u79F0\u6269\u5C55RatkinNamePlus"
        }
      }
    },
    "rebuild.cotr.doorsandcorners": {
      loadAfter: {
        "dankpyon.medieval.overhaul": {
          comment: "MO overwrites the Door Perspective Feature for normal Doors",
          name: "Medieval Overhaul"
        }
      }
    },
    "gondragon.techtree": {
      loadBefore: {
        "leo.cleanresearchsort": {
          comment: "Per mod description",
          name: "Clean Research Sort"
        }
      }
    },
    "kamikatze.materialfilter": {
      loadBefore: {
        "kopp.caravanitemselectionenhanced": {
          comment: "added as per request here https://github.com/RimSort/RimSort/issues/1352",
          name: "Caravan Item Selection Enhanced"
        }
      }
    },
    "hawkwood.facialanimationsxenotypecompatibility": {
      loadAfter: {
        "brrainz.harmony": {
          comment: "It needs harmony",
          name: "Harmony"
        }
      }
    },
    "kingsman.anomalypatch": {
      loadAfter: {
        "oppey.eyegenes2lite": {
          comment: "Else gray eyes will still appear",
          name: "[BT] EyeGenes2Lite"
        }
      }
    },
    "mlie.recyclethis": {
      loadAfter: {
        "vanillaracesexpanded.android": {
          comment: "Else androids' remove part jobs won't appear",
          name: "Vanilla Races Expanded - Android"
        }
      }
    },
    "nomadrw.turretvanillaretexturerestyle": {
      loadAfter: {
        "gerrymon.uvt": {
          comment: "Overwrite Gerrymon's textures",
          name: "Gerrymon's Upscaled Vanilla Textures"
        }
      }
    },
    "mazo.schedules": {
      loadAfter: {
        "ferny.progressioneducation": {
          comment: "Fix schedule overriding",
          name: "Progression: Education"
        }
      }
    },
    "stokes.simplehoodcape": {
      loadAfter: {
        "vanillaexpanded.vtexe": {
          comment: "Overwrite Vanilla Textures Expanded Textures for Cape and Hood",
          name: "Vanilla Textures Expanded"
        }
      }
    },
    "vr.missilegirl": {
      loadBottom: {
        comment: "Rocketman fork, should always be loaded last",
        value: true
      }
    },
    "oark.ratkinfaction.geneexpand": {
      loadBefore: {
        "sambucher.selectivebioregeneration": {
          comment: "[OA] Ratkin Gene Expand located and patched the values of the Biosculpter Pod based on compClass. Selective Bioregeneration also modifies compClass. Therefore, the OA should be loaded first to ensure the patch succeeds.",
          name: "Selective Bioregeneration"
        }
      }
    },
    "rmk.translation": {
      loadBottom: {
        comment: "Translation mod, should always be loaded last",
        value: true
      }
    },
    "sierra.rt.vanillatraitcolors": {
      loadAfter: {
        "ceteam.combatextended": {
          comment: "Modifies trait lables, so any patches to specific traits will fail if applied afterwards",
          name: "Combat Extended"
        },
        "mlie.badcanbegood": {
          comment: "Modifies trait lables, so any patches to specific traits will fail if applied afterwards",
          name: "Bad Can Be Good (Continued)"
        }
      }
    }
  }
};

// electron/rimsortSortConfig.ts
function mergeRules(target, packageId, entry) {
  const key = packageId.trim().toLowerCase();
  if (!key || !entry || typeof entry !== "object") return;
  const existing = target.get(key) ?? {
    loadAfter: [],
    loadBefore: [],
    loadFirst: false,
    loadLast: false
  };
  const loadAfter = new Set(existing.loadAfter);
  const loadBefore = new Set(existing.loadBefore);
  for (const dep of Object.keys(entry.loadAfter ?? {})) {
    const normalized = dep.trim().toLowerCase();
    if (normalized) loadAfter.add(normalized);
  }
  for (const dep of Object.keys(entry.loadBefore ?? {})) {
    const normalized = dep.trim().toLowerCase();
    if (normalized) loadBefore.add(normalized);
  }
  target.set(key, {
    loadAfter: [...loadAfter],
    loadBefore: [...loadBefore],
    loadFirst: existing.loadFirst || entry.loadTop?.value === true,
    loadLast: existing.loadLast || entry.loadBottom?.value === true
  });
}
async function readRules(filePath, target, sources) {
  try {
    const raw = await import_promises30.default.readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.rules) return;
    for (const [packageId, entry] of Object.entries(parsed.rules)) {
      mergeRules(target, packageId, entry);
    }
    sources.push(filePath);
  } catch {
  }
}
function resolveCommunityRulesPath(settings) {
  const dataDir = getRimSortDataDir();
  const source = settings.external_community_rules_metadata_source;
  if (source === "None" || source === "Disabled") return null;
  if (source === "Configured file path") {
    const configured = settings.external_community_rules_file_path;
    if (typeof configured === "string" && configured.trim()) return configured;
  }
  const repo = settings.external_community_rules_repo;
  if (typeof repo === "string" && repo.trim()) {
    const repoName = import_node_path39.default.basename(repo.replace(/[/\\]+$/, ""));
    return import_node_path39.default.join(dataDir, "dbs", repoName, "communityRules.json");
  }
  return null;
}
async function readGameVersion(params) {
  const instances = params.settings.instances;
  const configDir = import_node_path39.default.dirname(import_node_path39.default.resolve(params.modsConfigPath));
  if (instances && typeof instances === "object") {
    for (const instance of Object.values(instances)) {
      if (!instance || typeof instance !== "object") continue;
      const instanceConfig = typeof instance.config_folder === "string" ? instance.config_folder : "";
      if (instanceConfig && import_node_path39.default.resolve(instanceConfig) !== configDir) continue;
      const gameFolder = typeof instance.game_folder === "string" ? instance.game_folder : "";
      if (!gameFolder) continue;
      try {
        const version = await import_promises30.default.readFile(
          import_node_path39.default.join(gameFolder, "Version.txt"),
          "utf-8"
        );
        if (version.trim()) return version.trim();
      } catch {
      }
    }
  }
  try {
    const xml = await import_promises30.default.readFile(params.modsConfigPath, "utf-8");
    const match = xml.match(/<version>([\s\S]*?)<\/version>/i);
    if (match) return match[1].trim();
  } catch {
  }
  return "";
}
async function loadRimSortSortConfig(modsConfigPath) {
  const dataDir = getRimSortDataDir();
  const settingsPath = import_node_path39.default.join(dataDir, "settings.json");
  let settings = {};
  if (import_node_fs31.default.existsSync(settingsPath)) {
    try {
      const parsed = JSON.parse(await import_promises30.default.readFile(settingsPath, "utf-8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        settings = parsed;
      }
    } catch {
      settings = {};
    }
  }
  const rules = /* @__PURE__ */ new Map();
  const sources = [];
  const communityCandidates = [
    resolveCommunityRulesPath(settings),
    import_node_path39.default.join(dataDir, "dbs", "Community-Rules-Database", "communityRules.json"),
    import_node_path39.default.join(dataDir, "communityRules.json")
  ].filter((candidate) => Boolean(candidate));
  let communityRulesLoaded = false;
  for (const candidate of communityCandidates) {
    if (!import_node_fs31.default.existsSync(candidate)) continue;
    await readRules(candidate, rules, sources);
    communityRulesLoaded = true;
    break;
  }
  if (!communityRulesLoaded) {
    const bundled = communityRules_default;
    for (const [packageId, entry] of Object.entries(bundled.rules ?? {})) {
      mergeRules(rules, packageId, entry);
    }
    sources.push("bundled:communityRules.json");
  }
  const userRulesPaths = [
    import_node_path39.default.join(dataDir, "dbs", "userRules.json"),
    import_node_path39.default.join(dataDir, "userRules.json")
  ];
  for (const candidate of userRulesPaths) {
    if (!import_node_fs31.default.existsSync(candidate)) continue;
    await readRules(candidate, rules, sources);
    break;
  }
  const gameVersion = await readGameVersion({ modsConfigPath, settings });
  return {
    rules,
    sources,
    settings: {
      gameVersion,
      preferVersioned: settings.prefer_versioned_about_tags !== false,
      useModDependenciesAsLoadAfter: settings.use_moddependencies_as_loadTheseBefore === true
    }
  };
}

// src/utils/launchOptions.ts
var LAUNCH_ARG_FLAGS = /* @__PURE__ */ new Set([
  "-popupwindow",
  "-force-d3d11",
  "-force-d3d12",
  "-force-vulkan",
  "-force-glcore",
  "-screen-fullscreen",
  "-screen-width",
  "-screen-height"
]);
function isAllowedLaunchArg(arg) {
  const normalized = arg.trim().toLowerCase();
  if (LAUNCH_ARG_FLAGS.has(normalized)) return true;
  return /^\d{1,5}$/.test(normalized);
}

// electron/modsSync.ts
var import_promises31 = __toESM(require("node:fs/promises"), 1);
var import_node_fs32 = __toESM(require("node:fs"), 1);
var import_node_path40 = __toESM(require("node:path"), 1);
function normalizePackageId(value) {
  return (value ?? "").trim().toLowerCase();
}
async function listMods(root) {
  let entries;
  try {
    entries = await import_promises31.default.readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const mods = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const aboutPath = import_node_path40.default.join(root, entry.name, "About", "About.xml");
    try {
      const xml = await import_promises31.default.readFile(aboutPath, "utf8");
      mods.push({
        folder: entry.name,
        packageId: normalizePackageId(parseAboutXml(xml, entry.name).packageId)
      });
    } catch {
    }
  }
  return mods;
}
async function syncModsToGameFolder(params) {
  const { sourceModsFolder, gameModsFolder, onProgress } = params;
  const report = (event) => {
    try {
      onProgress?.(event);
    } catch {
    }
  };
  report({ phase: "scanning", copied: 0, total: 0, current: "" });
  const sourceMods = await listMods(sourceModsFolder);
  const gameMods = await listMods(gameModsFolder);
  const installedPackageIds = new Set(gameMods.map((mod) => mod.packageId));
  const installedFolders = new Set(gameMods.map((mod) => mod.folder.toLowerCase()));
  const missing = sourceMods.filter(
    (mod) => !installedPackageIds.has(mod.packageId) && !installedFolders.has(mod.folder.toLowerCase())
  );
  const existed = sourceMods.length - missing.length;
  await import_promises31.default.mkdir(gameModsFolder, { recursive: true });
  try {
    for (const entry of await import_promises31.default.readdir(gameModsFolder)) {
      if (entry.startsWith(".rimu-copy-")) {
        await import_promises31.default.rm(import_node_path40.default.join(gameModsFolder, entry), {
          recursive: true,
          force: true
        });
      }
    }
  } catch {
  }
  let copied = 0;
  let failed = 0;
  for (const mod of missing) {
    const from = import_node_path40.default.join(sourceModsFolder, mod.folder);
    const to = import_node_path40.default.join(gameModsFolder, mod.folder);
    report({
      phase: "copying",
      copied,
      total: missing.length,
      current: mod.folder
    });
    try {
      if (import_node_fs32.default.existsSync(to)) {
        failed += 1;
        continue;
      }
      const temp = import_node_path40.default.join(
        gameModsFolder,
        `.rimu-copy-${mod.folder}-${Date.now()}`
      );
      try {
        await import_promises31.default.cp(from, temp, {
          recursive: true,
          force: false,
          errorOnExist: true
        });
        await import_promises31.default.rename(temp, to);
      } catch (err) {
        await import_promises31.default.rm(temp, { recursive: true, force: true }).catch(() => {
        });
        throw err;
      }
      copied += 1;
    } catch {
      failed += 1;
    }
  }
  report({ phase: "done", copied, total: missing.length, current: "" });
  return { copied, existed, failed, sourceModsFolder, gameModsFolder };
}

// electron/workshop.ts
var STEAM_FILE_DETAILS_API = "https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/";
var STEAM_COLLECTION_DETAILS_API = "https://api.steampowered.com/ISteamRemoteStorage/GetCollectionDetails/v1/";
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
    /steamcommunity\.com\/(?:sharedfiles|workshop)\/filedetails\/?\?(?:[^#]*&)?id=(\d{5,12})\b/i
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
function parseCollectionChildIds(html) {
  const parts = html.split(/<div class="collectionItemDetails">/i).slice(1);
  const seen = /* @__PURE__ */ new Set();
  const ids = [];
  for (const part of parts) {
    const match = part.match(/filedetails\/\?id=(\d{5,12})/i);
    if (!match) continue;
    const id = match[1];
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}
async function fetchCollectionChildIdsViaApi(collectionId) {
  const cleanId = collectionId.trim();
  if (!/^\d{5,12}$/.test(cleanId)) return [];
  const body = new URLSearchParams({
    collectioncount: "1",
    "publishedfileids[0]": cleanId
  });
  const res = await fetch(STEAM_COLLECTION_DETAILS_API, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(1e4)
  });
  if (!res.ok) return [];
  const json = await res.json();
  const childIds = [];
  for (const child of json.response?.collectiondetails?.[0]?.children ?? []) {
    const id = String(child.publishedfileid ?? "").trim();
    if (/^\d{5,12}$/.test(id) && !childIds.includes(id)) childIds.push(id);
  }
  return childIds;
}
var detailsCache = /* @__PURE__ */ new Map();
async function cachedDetails(id) {
  const hit = detailsCache.get(id);
  if (hit) return hit;
  const details = await fetchWorkshopItemDetails(id);
  detailsCache.set(id, details);
  return details;
}
async function eachWithConcurrency(items, limit, work) {
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const item = items[next];
        next += 1;
        await work(item);
      }
    }
  );
  await Promise.all(workers);
}
function dependencyFirstOrder(memberIds, requiredBy) {
  const MAX_ITEMS = 400;
  const MAX_DEPTH = 3;
  const seen = /* @__PURE__ */ new Set();
  const order = [];
  const visit = (id, depth) => {
    if (!id || seen.has(id) || depth > MAX_DEPTH) return;
    if (order.length >= MAX_ITEMS) return;
    seen.add(id);
    for (const dep of requiredBy.get(id) ?? []) {
      visit(dep, depth + 1);
    }
    order.push(id);
  };
  for (const id of memberIds) visit(id, 0);
  return order;
}
async function planWorkshopCollection(collectionId) {
  const cleanId = collectionId.trim();
  const empty = {
    collectionId: cleanId,
    title: "",
    memberIds: [],
    orderedIds: [],
    names: {}
  };
  if (!/^\d{5,12}$/.test(cleanId)) return empty;
  let memberIds = await fetchCollectionChildIdsViaApi(cleanId).catch(
    () => []
  );
  if (memberIds.length === 0) {
    try {
      const res = await fetch(
        `https://steamcommunity.com/sharedfiles/filedetails/?id=${cleanId}`,
        {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Accept-Language": "en-US,en;q=0.9"
          },
          signal: AbortSignal.timeout(12e3)
        }
      );
      if (res.ok) memberIds = parseCollectionChildIds(await res.text());
    } catch {
    }
  }
  if (memberIds.length === 0) return empty;
  let title = "";
  await eachWithConcurrency(memberIds, 5, async (id) => {
    try {
      await cachedDetails(id);
    } catch {
    }
  });
  title = detailsCache.get(cleanId)?.title ?? "";
  if (!title) {
    title = await cachedDetails(cleanId).then((d) => d.title).catch(() => "");
  }
  const requiredBy = () => {
    const map = /* @__PURE__ */ new Map();
    for (const [id, details] of detailsCache) {
      map.set(id, details.requiredWorkshopIds);
    }
    return map;
  };
  let orderedIds = dependencyFirstOrder(memberIds, requiredBy());
  const unknown = orderedIds.filter((id) => !detailsCache.has(id));
  if (unknown.length > 0) {
    await eachWithConcurrency(unknown, 5, async (id) => {
      try {
        await cachedDetails(id);
      } catch {
      }
    });
    orderedIds = dependencyFirstOrder(memberIds, requiredBy());
  }
  const names = {};
  for (const id of orderedIds) {
    const name = detailsCache.get(id)?.title;
    if (name) names[id] = name;
  }
  return { collectionId: cleanId, title, memberIds, orderedIds, names };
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
var scenariosRestoredInfo = {
  instances: 0,
  files: 0
};
var legacyMigrationInfo = { migratedFolders: 0, repairedPaths: 0 };
var APP_DATA_DIR = import_electron8.app.getPath("appData");
var LEGACY_USER_DATA_DIR = import_node_path41.default.join(APP_DATA_DIR, "rimworld-mod-updater");
var sandboxMode = isSandboxMode(process.env, import_electron8.app.isPackaged);
var SANDBOX_USER_DATA_DIR = sandboxMode ? import_node_path41.default.join(import_electron8.app.getPath("temp"), `rimu-sandbox-${Date.now()}`) : "";
if (sandboxMode) {
  import_node_fs33.default.mkdirSync(SANDBOX_USER_DATA_DIR, { recursive: true });
  console.log(
    `[sandbox] Read-only demo: settings and instances live in ${SANDBOX_USER_DATA_DIR}. Nothing real is written.`
  );
}
var USER_DATA_DIR = sandboxMode ? SANDBOX_USER_DATA_DIR : import_node_path41.default.join(APP_DATA_DIR, "RIMU");
var migrationPromptStatePath = import_node_path41.default.join(APP_DATA_DIR, "rimu-migration-prompt.json");
import_electron8.app.setName("RIMU");
import_electron8.app.setPath("userData", USER_DATA_DIR);
if (sandboxMode) {
  const originalHandle = import_electron8.ipcMain.handle.bind(import_electron8.ipcMain);
  import_electron8.ipcMain.handle = ((channel, listener) => originalHandle(channel, async (event, ...args) => {
    if (channel === "config:save") {
      const patch = args[0] ?? {};
      const current = await readConfig();
      return {
        ...sanitizePublicConfig({ ...current, ...patch }),
        autoResolvedFromExe: "",
        createdModsDir: false
      };
    }
    if (isReadOnlyChannel(channel)) return listener(event, ...args);
    console.warn(`[sandbox] refused ${channel}`);
    return sandboxRefusal(channel);
  }));
}
var settingsConflictMock = !import_electron8.app.isPackaged && process.env.RIMU_MOCK_SETTINGS_CONFLICT === "1";
var userDataConflict = !sandboxMode && (settingsConflictMock || import_node_fs33.default.existsSync(import_node_path41.default.join(LEGACY_USER_DATA_DIR, "config.json")) && import_node_fs33.default.existsSync(import_node_path41.default.join(USER_DATA_DIR, "config.json")));
var userDataConflictAttempts = userDataConflict && !settingsConflictMock ? readPromptAttempts(migrationPromptStatePath) : 0;
var userDataConflictPending = userDataConflict && (settingsConflictMock || userDataConflictAttempts < MAX_PROMPT_ATTEMPTS);
if (settingsConflictMock) {
  console.log(
    "[userData] MOCK settings-folder prompt active (dev only): nothing will be moved or deleted."
  );
} else if (userDataConflictPending) {
  recordPromptAttempt(migrationPromptStatePath, userDataConflictAttempts);
} else if (userDataConflict) {
  console.warn(
    `[userData] Not asking which settings folder to keep: the question went unanswered ${userDataConflictAttempts} times. Using ${USER_DATA_DIR} and leaving ${LEGACY_USER_DATA_DIR} in place.`
  );
}
var userDataMigration = (sandboxMode ? Promise.resolve({
  status: "no-source",
  from: LEGACY_USER_DATA_DIR,
  to: USER_DATA_DIR,
  removedSource: false
}) : migrateUserDataDir(LEGACY_USER_DATA_DIR, USER_DATA_DIR)).catch(
  (err) => ({
    status: "failed",
    from: LEGACY_USER_DATA_DIR,
    to: USER_DATA_DIR,
    removedSource: false,
    error: err.message
  })
);
function reportUserDataMigration(result) {
  switch (result.status) {
    case "moved":
    case "copied":
      console.log(`[userData] Migrated settings to ${result.to}`);
      break;
    case "merged":
      console.log(
        `[userData] Copied missing settings into ${result.to}; kept legacy folder at ${result.from}`
      );
      break;
    case "target-exists":
      console.warn(
        `[userData] Both folders exist; using ${result.to} and leaving ${result.from} untouched.`
      );
      break;
    case "kept-target":
      console.log(
        result.removedSource ? `[userData] Kept current settings in ${result.to}; removed the older folder ${result.from}` : `[userData] Kept current settings in ${result.to}; the older folder ${result.from} could not be removed (${result.error ?? "unknown error"})`
      );
      break;
    case "failed":
      console.warn(
        `[userData] Could not migrate ${result.from} (${result.error ?? "unknown error"}). Using ${LEGACY_USER_DATA_DIR} for this session.`
      );
      break;
    default:
      break;
  }
}
function resolveAppIconPath() {
  const candidates = [
    import_node_path41.default.join(__dirname, "../build/icon.ico"),
    import_node_path41.default.join(__dirname, "../build/icon.png")
  ];
  return candidates.find((p) => import_node_fs33.default.existsSync(p));
}
function readStartupTheme() {
  try {
    const parsed = JSON.parse(
      import_node_fs33.default.readFileSync(getConfigFilePath(), "utf-8")
    );
    return typeof parsed.theme === "string" && /^[a-z0-9-]+$/.test(parsed.theme) ? parsed.theme : null;
  } catch {
    return null;
  }
}
function createMainWindow() {
  const win = new import_electron8.BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    // Matches the dark canvas, so resizing or an early paint never flashes a
    // grey window behind the near-black UI.
    backgroundColor: "#040506",
    // Shown once the first frame is painted, so the window never appears with
    // the default background before the user's theme is applied.
    show: false,
    title: "RimWorld Mod Updater",
    icon: resolveAppIconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: import_node_path41.default.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: false
    }
  });
  win.setMenuBarVisibility(false);
  win.webContents.on(
    "will-attach-webview",
    (_event, webPreferences) => {
      delete webPreferences.preload;
      webPreferences.nodeIntegration = false;
      webPreferences.contextIsolation = true;
      webPreferences.webSecurity = true;
      webPreferences.allowRunningInsecureContent = false;
    }
  );
  win.once("ready-to-show", () => {
    win.show();
  });
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  const startupTheme = readStartupTheme();
  if (devServerUrl) {
    const url = new URL(devServerUrl);
    if (startupTheme) url.searchParams.set("theme", startupTheme);
    win.loadURL(url.toString());
  } else {
    win.loadFile(
      import_node_path41.default.join(__dirname, "../dist/index.html"),
      startupTheme ? { query: { theme: startupTheme } } : void 0
    );
  }
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://") || url.startsWith("https://")) {
      import_electron8.shell.openExternal(url).catch(() => {
      });
    }
    return { action: "deny" };
  });
  const distDir = import_node_path41.default.resolve(import_node_path41.default.join(__dirname, "../dist"));
  win.webContents.on("will-navigate", (event, url) => {
    if (isAppUrl(url, { devServerUrl, distDir })) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) {
      import_electron8.shell.openExternal(url).catch(() => {
      });
    }
  });
  import_electron8.session.fromPartition("persist:steam-workshop").setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  win.on("closed", () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });
  return win;
}
function registerWebviewHooks() {
  import_electron8.app.on("web-contents-created", (_event, contents) => {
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
function readInstalledGameVersion(params) {
  const candidates = [];
  const exe = params.rimWorldExePath?.trim();
  if (exe) candidates.push(import_node_path41.default.dirname(exe));
  if (params.modsFolderPath?.trim()) {
    candidates.push(import_node_path41.default.dirname(import_node_path41.default.resolve(params.modsFolderPath)));
  }
  for (const dir of candidates) {
    try {
      const raw = import_node_fs33.default.readFileSync(import_node_path41.default.join(dir, "Version.txt"), "utf-8");
      const first = raw.split(/\r?\n/)[0]?.trim() ?? "";
      if (first) return first;
    } catch {
    }
  }
  return "";
}
function registerIpcHandlers() {
  import_electron8.ipcMain.handle("config:get", async () => {
    const cfg = await readConfig();
    return sanitizePublicConfig(cfg);
  });
  import_electron8.ipcMain.handle("config:save", async (_event, patch) => {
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
      nextInstancesFolder = import_node_path41.default.resolve(patch.instancesFolder.trim());
      await ensureDir(nextInstancesFolder);
      if (nextInstancesFolder !== current.instancesFolder && !import_node_fs33.default.existsSync(import_node_path41.default.join(nextInstancesFolder, "instances.json"))) {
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
      rimWorldExePath: typeof patch.rimWorldExePath === "string" ? patch.rimWorldExePath.trim() : current.rimWorldExePath,
      steamCmdPath: typeof patch.steamCmdPath === "string" && patch.steamCmdPath.trim() ? patch.steamCmdPath.trim() : current.steamCmdPath,
      theme: patch.theme ?? current.theme,
      githubToken: patch.clearGithubToken === true ? "" : typeof patch.githubToken === "string" && patch.githubToken.trim() ? patch.githubToken.trim() : current.githubToken,
      backupUpdatedMods: typeof patch.backupUpdatedMods === "boolean" ? patch.backupUpdatedMods : current.backupUpdatedMods,
      autoDownloadDependencies: typeof patch.autoDownloadDependencies === "boolean" ? patch.autoDownloadDependencies : current.autoDownloadDependencies,
      instanceMode: typeof patch.instanceMode === "boolean" ? patch.instanceMode : current.instanceMode,
      activeInstanceId: typeof patch.activeInstanceId === "string" ? patch.activeInstanceId.trim() : current.activeInstanceId,
      instancesFolder: nextInstancesFolder,
      instanceBackend: patch.instanceBackend === "rimsort" || patch.instanceBackend === "rimpy" || patch.instanceBackend === "standalone" || patch.instanceBackend === "auto" ? patch.instanceBackend : current.instanceBackend,
      syncRimPyConfig: typeof patch.syncRimPyConfig === "boolean" ? patch.syncRimPyConfig : current.syncRimPyConfig ?? false,
      autoProvisionInstances: typeof patch.autoProvisionInstances === "boolean" ? patch.autoProvisionInstances : current.autoProvisionInstances,
      hasCompletedSetup: typeof patch.hasCompletedSetup === "boolean" ? patch.hasCompletedSetup : current.hasCompletedSetup,
      showCollabProjects: typeof patch.showCollabProjects === "boolean" ? patch.showCollabProjects : current.showCollabProjects,
      sorterImportPromptSeen: typeof patch.sorterImportPromptSeen === "boolean" ? patch.sorterImportPromptSeen : current.sorterImportPromptSeen ?? false,
      language: typeof patch.language === "string" && ["en", "zh", "ru", "es", "de", "ja"].includes(patch.language) ? patch.language : current.language,
      modVersionLocks: patch.modVersionLocks && typeof patch.modVersionLocks === "object" ? Object.fromEntries(
        Object.entries(patch.modVersionLocks).map(([key, value]) => [
          key.trim().toLowerCase(),
          typeof value === "string" ? value.trim() : ""
        ]).filter(([key, value]) => Boolean(key) && Boolean(value))
      ) : current.modVersionLocks ?? {},
      hideOlderVersionWarnings: typeof patch.hideOlderVersionWarnings === "boolean" ? patch.hideOlderVersionWarnings : current.hideOlderVersionWarnings ?? false
    };
    await writeConfig(updated);
    return {
      ...sanitizePublicConfig(updated),
      autoResolvedFromExe,
      createdModsDir
    };
  });
  import_electron8.ipcMain.handle(
    "dialog:selectDirectory",
    async (_event, requestedDefaultPath) => {
      const cfg = await readConfig();
      const requested = typeof requestedDefaultPath === "string" ? requestedDefaultPath.trim() : "";
      const fallback = import_node_fs33.default.existsSync(cfg.modsFolderPath) ? cfg.modsFolderPath : void 0;
      const defaultPath = requested || fallback;
      const result = await import_electron8.dialog.showOpenDialog(mainWindow, {
        title: "Select Folder",
        defaultPath,
        properties: ["openDirectory", "createDirectory"]
      });
      if (result.canceled || result.filePaths.length === 0) {
        return null;
      }
      return result.filePaths[0];
    }
  );
  import_electron8.ipcMain.handle("dialog:selectSteamCmdFile", async () => {
    const cfg = await readConfig();
    const defaultDir = cfg.steamCmdPath && import_node_fs33.default.existsSync(import_node_path41.default.dirname(cfg.steamCmdPath)) ? import_node_path41.default.dirname(cfg.steamCmdPath) : void 0;
    const result = await import_electron8.dialog.showOpenDialog(mainWindow, {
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
  import_electron8.ipcMain.handle(
    "dialog:selectModsConfigFile",
    async (_event, requestedPath) => {
      const cfg = await readConfig();
      const requested = typeof requestedPath === "string" ? requestedPath.trim() : "";
      const resolved = requested ? requested : resolveModsConfigPath(cfg.modsConfigPath);
      const defaultCandidate = import_node_fs33.default.existsSync(resolved) ? resolved : getDefaultRimWorldModsConfigPath();
      const defaultDir = import_node_fs33.default.existsSync(import_node_path41.default.dirname(defaultCandidate)) ? import_node_path41.default.dirname(defaultCandidate) : void 0;
      const result = await import_electron8.dialog.showOpenDialog(mainWindow, {
        title: "Select RimWorld ModsConfig.xml",
        defaultPath: import_node_fs33.default.existsSync(defaultCandidate) ? defaultCandidate : defaultDir,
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
    }
  );
  import_electron8.ipcMain.handle("dialog:selectRimWorldExe", async () => {
    const cfg = await readConfig();
    const current = resolveRimWorldExePath(cfg.rimWorldExePath);
    const defaultDir = current && import_node_fs33.default.existsSync(import_node_path41.default.dirname(current)) ? import_node_path41.default.dirname(current) : void 0;
    const result = await import_electron8.dialog.showOpenDialog(mainWindow, {
      title: "Select the RimWorld executable",
      defaultPath: defaultDir,
      filters: [
        { name: "RimWorld Executable", extensions: ["exe"] },
        { name: "All Files", extensions: ["*"] }
      ],
      properties: ["openFile"]
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return result.filePaths[0];
  });
  function resolveInstanceSaveDataFolder(modsConfigPath, modsFolderPath) {
    const configDir = modsConfigPath ? import_node_path41.default.dirname(modsConfigPath) : "";
    if (configDir && import_node_path41.default.basename(configDir).toLowerCase() === "config") {
      const saveDataDir = import_node_path41.default.dirname(configDir);
      if (import_node_fs33.default.existsSync(saveDataDir)) return saveDataDir;
    }
    const fallback = import_node_path41.default.join(import_node_path41.default.dirname(modsFolderPath), "SaveData");
    return import_node_fs33.default.existsSync(fallback) ? fallback : "";
  }
  import_electron8.ipcMain.handle("game:launch", async (_event, requestedArgs) => {
    const cfg = await readConfig();
    const exePath = resolveRimWorldExePath(cfg.rimWorldExePath);
    if (!exePath) {
      throw new Error("Set the RimWorld executable path in Settings first.");
    }
    if (!import_node_fs33.default.existsSync(exePath)) {
      throw new Error(`RimWorld executable not found at ${exePath}.`);
    }
    const args = Array.isArray(requestedArgs) ? requestedArgs.filter((arg) => typeof arg === "string") : [];
    if (args.length > 12 || !args.every(isAllowedLaunchArg)) {
      throw new Error("Invalid RimWorld launch arguments.");
    }
    const effective = await resolveEffectivePaths(cfg);
    const launchArgs = [...args];
    if (effective.activeInstance) {
      const saveDataDir = resolveInstanceSaveDataFolder(
        effective.activeInstance.modsConfigPath,
        effective.activeInstance.modsFolderPath
      );
      const hasSaveDataArg = launchArgs.some(
        (arg) => arg.toLowerCase().startsWith("-savedatafolder")
      );
      if (saveDataDir && !hasSaveDataArg) {
        launchArgs.push(`-savedatafolder=${saveDataDir}`);
      }
    }
    let modsCopied = 0;
    let modsFailed = 0;
    if (effective.activeInstance) {
      const gameModsFolder = import_node_path41.default.join(import_node_path41.default.dirname(exePath), "Mods");
      const sameFolder = import_node_path41.default.resolve(gameModsFolder) === import_node_path41.default.resolve(effective.modsFolderPath);
      if (!sameFolder) {
        try {
          const sync = await syncModsToGameFolder({
            sourceModsFolder: effective.modsFolderPath,
            gameModsFolder,
            onProgress: (event) => {
              mainWindow?.webContents.send("game:mod-sync", event);
            }
          });
          modsCopied = sync.copied;
          modsFailed = sync.failed;
        } catch {
        }
      }
    }
    let modsRemoved = 0;
    if (effective.activeInstance) {
      try {
        const available = new Set(
          (await collectPackageIdsFromModsFolder(effective.modsFolderPath)).map(
            (id) => id.trim().toLowerCase()
          )
        );
        for (const pkg of await detectGamePackages(import_node_path41.default.dirname(exePath))) {
          available.add(pkg.packageId.trim().toLowerCase());
        }
        if (available.size > 0) {
          const pruned = await pruneModsConfigToAvailable(
            effective.modsConfigPath,
            available
          );
          modsRemoved = pruned.removed.length;
        }
      } catch {
      }
    }
    if (effective.activeInstance) {
      try {
        await mirrorModsConfig(
          effective.modsConfigPath,
          getDefaultRimWorldModsConfigPath()
        );
      } catch {
      }
    }
    const child = (0, import_node_child_process12.spawn)(exePath, launchArgs, {
      cwd: import_node_path41.default.dirname(exePath),
      detached: true,
      stdio: "ignore"
    });
    child.unref();
    return {
      ok: true,
      exePath,
      args: launchArgs,
      modsCopied,
      modsFailed,
      modsRemoved
    };
  });
  import_electron8.ipcMain.handle(
    "mods:resolveFolder",
    async (_event, selectedPath, options) => {
      const resolved = await resolveRimWorldModsFolder(selectedPath);
      const current = await readConfig();
      const updated = options?.persist === false ? current : { ...current, modsFolderPath: resolved.resolvedPath };
      if (options?.persist !== false) {
        await writeConfig(updated);
      }
      return {
        ...resolved,
        config: sanitizePublicConfig(updated)
      };
    }
  );
  import_electron8.ipcMain.handle("mods:openFolder", async (_event, target) => {
    const effective = await resolveEffectivePaths();
    const folderPath = target?.trim() || effective.modsFolderPath;
    await ensureDir(folderPath);
    const errText = await import_electron8.shell.openPath(folderPath);
    if (errText) {
      return { ok: false, path: folderPath, message: errText };
    }
    return { ok: true, path: folderPath, message: `Opened ${folderPath}` };
  });
  import_electron8.ipcMain.handle("mods:openModFolder", async (_event, folderName) => {
    const effective = await resolveEffectivePaths();
    const target = isConfinedChild(
      effective.modsFolderPath,
      String(folderName ?? "").trim()
    );
    if (!target || !import_node_fs33.default.existsSync(target)) {
      return {
        ok: false,
        path: "",
        message: "That mod folder was not found in the active Mods folder."
      };
    }
    const errText = await import_electron8.shell.openPath(target);
    if (errText) return { ok: false, path: target, message: errText };
    return { ok: true, path: target, message: `Opened ${target}` };
  });
  import_electron8.ipcMain.handle("app:checkRimWorldExePath", async (_event, target) => {
    if (typeof target !== "string" || !target.trim()) {
      return { ok: false, isEmpty: true };
    }
    try {
      const stats = await import_node_fs33.default.promises.stat(target.trim());
      if (!stats.isFile()) {
        return {
          ok: true,
          isFile: false,
          exists: true,
          message: "That path is a folder, not RimWorld.exe."
        };
      }
      return { ok: true, isFile: true, exists: true };
    } catch {
      return {
        ok: true,
        isFile: false,
        exists: false,
        message: "No file exists at that path."
      };
    }
  });
  import_electron8.ipcMain.handle("app:countModsInFolder", async (_event, dir) => {
    if (typeof dir !== "string" || !dir.trim()) {
      return { ok: false, count: 0, error: "No folder given." };
    }
    try {
      const entries = await import_node_fs33.default.promises.readdir(dir.trim(), {
        withFileTypes: true
      });
      return {
        ok: true,
        count: entries.filter((entry) => entry.isDirectory()).length
      };
    } catch (err) {
      return {
        ok: false,
        count: 0,
        error: err.message
      };
    }
  });
  import_electron8.ipcMain.handle("mods:folderSizes", async () => {
    const effective = await resolveEffectivePaths();
    let entries;
    try {
      entries = await import_node_fs33.default.promises.readdir(effective.modsFolderPath, {
        withFileTypes: true
      });
    } catch {
      return {};
    }
    const folders = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith(".")).map((entry) => entry.name);
    return modFolderSizes(effective.modsFolderPath, folders);
  });
  import_electron8.ipcMain.handle("app:detectGameInstall", () => detectGameInstall());
  import_electron8.ipcMain.handle("fs:browse", async (_event, dir) => {
    const effective = await resolveEffectivePaths();
    return browseDirectory(effective.modsFolderPath, dir);
  });
  import_electron8.ipcMain.handle("mods:scan", async () => {
    const effective = await resolveEffectivePaths();
    const cfg = await readConfig();
    const mods = await scanModsFolder(
      effective.modsFolderPath,
      effective.modsConfigPath,
      {
        exePath: cfg.rimWorldExePath,
        fallbackModsFolderPath: cfg.modsFolderPath
      }
    );
    return {
      modsFolderPath: effective.modsFolderPath,
      gameVersion: readInstalledGameVersion({
        modsFolderPath: effective.modsFolderPath,
        rimWorldExePath: resolveRimWorldExePath(cfg.rimWorldExePath)
      }),
      mods
    };
  });
  import_electron8.ipcMain.handle("mods:delete", async (_event, folder) => {
    const effective = await resolveEffectivePaths();
    let packageId = "";
    try {
      const about = await readModAboutXml(
        import_node_path41.default.join(effective.modsFolderPath, folder),
        folder
      );
      packageId = about?.packageId ?? "";
    } catch {
      packageId = "";
    }
    const removed = await deleteModFolder(effective.modsFolderPath, folder);
    if (packageId) {
      await setModActive(effective.modsConfigPath, packageId, false).catch(
        () => {
        }
      );
    }
    return { ok: true, removed };
  });
  import_electron8.ipcMain.handle(
    "mods:enableDownloaded",
    async (_event, input) => {
      const effective = await resolveEffectivePaths();
      const requestedFolder = typeof input?.modsFolderPath === "string" ? input.modsFolderPath.trim() : "";
      const requestedConfig = typeof input?.modsConfigPath === "string" ? input.modsConfigPath.trim() : "";
      return enableDownloadedWorkshopMods({
        modsFolderPath: requestedFolder || effective.modsFolderPath,
        modsConfigPath: requestedConfig || effective.modsConfigPath,
        workshopIds: Array.isArray(input?.workshopIds) ? input.workshopIds : []
      });
    }
  );
  import_electron8.ipcMain.handle(
    "mods:setEnabled",
    async (_event, input) => {
      const effective = await resolveEffectivePaths();
      return setModActive(
        effective.modsConfigPath,
        input.packageId,
        input.enabled
      );
    }
  );
  import_electron8.ipcMain.handle("mods:sortLoadOrder", async () => {
    const effective = await resolveEffectivePaths();
    const sortConfig = await loadRimSortSortConfig(effective.modsConfigPath);
    return sortModsLoadOrder({
      modsFolderPath: effective.modsFolderPath,
      configuredModsConfigPath: effective.modsConfigPath,
      options: { ...sortConfig.settings, externalRules: sortConfig.rules }
    });
  });
  import_electron8.ipcMain.handle("mods:activeModIds", async () => {
    const effective = await resolveEffectivePaths();
    const active = await readActiveModPackageIds(effective.modsConfigPath);
    let signature = "";
    try {
      const st = import_node_fs33.default.statSync(active.path);
      signature = `${st.mtimeMs}:${st.size}:${st.ctimeMs}`;
    } catch {
      signature = "";
    }
    return {
      path: active.path,
      found: active.found,
      ids: [...active.activePackageIds],
      signature
    };
  });
  import_electron8.ipcMain.handle("mods:parseAbout", async (_event, folder) => {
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
  import_electron8.ipcMain.handle("steam:status", async () => checkSteamStatus());
  import_electron8.ipcMain.handle("steamcmd:status", async () => {
    const cfg = await readConfig();
    const detected = await detectExistingSteamCmd(cfg.steamCmdPath);
    return {
      configuredPath: cfg.steamCmdPath,
      found: Boolean(detected.foundPath),
      foundPath: detected.foundPath,
      checkedPaths: detected.checkedPaths
    };
  });
  import_electron8.ipcMain.handle("steamcmd:autoSetup", async (event) => {
    await runSteamCmdAutoSetup((payload) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send("steamcmd:setup-event", payload);
      }
    });
  });
  import_electron8.ipcMain.handle(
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
  import_electron8.ipcMain.handle("workshop:fetchDetails", async (_event, workshopId) => {
    return fetchWorkshopItemDetails(workshopId);
  });
  import_electron8.ipcMain.handle(
    "workshop:planCollection",
    async (_event, workshopId) => planWorkshopCollection(workshopId)
  );
  import_electron8.ipcMain.handle(
    "workshop:resolveDependencies",
    async (_event, workshopId) => {
      return resolveWorkshopDependencyTree(workshopId);
    }
  );
  import_electron8.ipcMain.handle(
    "workshop:checkUpdates",
    async (_event, workshopIds) => {
      return checkWorkshopModUpdates(workshopIds);
    }
  );
  import_electron8.ipcMain.handle("clipboard:writeText", async (_event, text) => {
    import_electron8.clipboard.writeText(text);
  });
  import_electron8.ipcMain.handle("github:lookupRepo", async (_event, input) => {
    return lookupGithubRepo(input);
  });
  import_electron8.ipcMain.handle("github:installMod", async (event, input) => {
    return installGithubMod(input, (gitEvent) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send("github:mod-event", gitEvent);
      }
    });
  });
  import_electron8.ipcMain.handle("github:updateMod", async (event, folder) => {
    return updateGithubMod(folder, (gitEvent) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send("github:mod-event", gitEvent);
      }
    });
  });
  import_electron8.ipcMain.handle("github:listMods", async () => {
    return listGithubMods();
  });
  import_electron8.ipcMain.handle("localMods:pickArchive", async (event) => {
    const owner = import_electron8.BrowserWindow.fromWebContents(event.sender);
    const options = {
      title: "Choose a mod archive",
      properties: ["openFile"],
      filters: [{ name: "Mod archives", extensions: ["zip"] }]
    };
    const result = owner ? await import_electron8.dialog.showOpenDialog(owner, options) : await import_electron8.dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });
  import_electron8.ipcMain.handle(
    "localMods:installArchive",
    async (event, filePath, options) => {
      return installLocalModArchive(
        filePath,
        (modEvent) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send("localMods:mod-event", modEvent);
          }
        },
        options
      );
    }
  );
  import_electron8.ipcMain.handle(
    "localMods:installFolder",
    async (event, folderPath, options) => {
      return installLocalModFolder(
        folderPath,
        (modEvent) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send("localMods:mod-event", modEvent);
          }
        },
        options
      );
    }
  );
  import_electron8.ipcMain.handle("diagnostics:run", async () => {
    return runDiagnostics();
  });
  import_electron8.ipcMain.handle("diagnostics:cleanStaging", async () => {
    return cleanStagingFolders();
  });
  import_electron8.ipcMain.handle("diagnostics:openPath", async (_event, target) => {
    return openDiagnosticPath(target);
  });
  import_electron8.ipcMain.handle("fcp:getRepos", async () => {
    return getFcpRepos();
  });
  import_electron8.ipcMain.handle("fcp:checkUpdates", async (_event, repos) => {
    return checkFcpUpdates(repos);
  });
  import_electron8.ipcMain.handle(
    "fcp:runGitAction",
    async (event, payload) => {
      await runFcpGitAction(payload.action, payload.repo, (gitEvent) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send("fcp:git-event", gitEvent);
        }
      });
    }
  );
  import_electron8.ipcMain.handle("escp:getRepos", async () => {
    return getEscpRepos();
  });
  import_electron8.ipcMain.handle("escp:checkUpdates", async (_event, repos) => {
    return checkEscpUpdates(repos);
  });
  import_electron8.ipcMain.handle(
    "escp:runGitAction",
    async (event, payload) => {
      await runEscpGitAction(payload.action, payload.repo, (gitEvent) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send("escp:git-event", gitEvent);
        }
      });
    }
  );
  import_electron8.ipcMain.handle("instances:list", async () => {
    return listInstances();
  });
  const reportTransfer = (event) => (progress) => {
    if (!event.sender.isDestroyed()) {
      event.sender.send("instances:transfer-progress", progress);
    }
  };
  import_electron8.ipcMain.handle("instances:backup", async (event, id) => {
    return backupInstance(id, reportTransfer(event));
  });
  import_electron8.ipcMain.handle(
    "instances:clone",
    async (event, payload) => {
      return cloneInstance(payload.id, payload.name, reportTransfer(event));
    }
  );
  import_electron8.ipcMain.handle("instances:listMods", async (_event, id) => {
    return listInstanceMods(id);
  });
  import_electron8.ipcMain.handle(
    "instances:copyMods",
    async (event, payload) => {
      return copyModsToInstance(payload, reportTransfer(event));
    }
  );
  import_electron8.ipcMain.handle("instances:listBackups", async () => {
    return listInstanceBackups();
  });
  import_electron8.ipcMain.handle(
    "instances:restoreBackup",
    async (event, payload) => {
      await ensureDir(getInstanceBackupsDir());
      let archivePath = payload?.archivePath?.trim() ?? "";
      if (!archivePath) {
        const pick = await import_electron8.dialog.showOpenDialog({
          title: "Restore an instance from a backup",
          defaultPath: getInstanceBackupsDir(),
          properties: ["openFile"],
          filters: [{ name: "Instance backup", extensions: ["zip"] }]
        });
        if (pick.canceled || pick.filePaths.length === 0) {
          return { ok: false, canceled: true };
        }
        archivePath = pick.filePaths[0];
      }
      return restoreInstanceBackup(archivePath, reportTransfer(event), {
        instanceId: payload?.instanceId
      });
    }
  );
  import_electron8.ipcMain.handle("instances:openBackups", async () => {
    const backupsDir = getInstanceBackupsDir();
    await ensureDir(backupsDir);
    const error = await import_electron8.shell.openPath(backupsDir);
    return {
      ok: !error,
      path: backupsDir,
      error: error || void 0
    };
  });
  import_electron8.ipcMain.handle("logs:readGameLog", async () => {
    return readGameLog();
  });
  import_electron8.ipcMain.handle("instances:scenariosRestored", async () => {
    return scenariosRestoredInfo;
  });
  import_electron8.ipcMain.handle("app:legacyMigration", async () => {
    return legacyMigrationInfo;
  });
  import_electron8.ipcMain.handle("app:sorterImportDetect", async () => detectSorterImport());
  import_electron8.ipcMain.handle("instances:listUnusedMods", async () => listUnusedGameMods());
  import_electron8.ipcMain.handle(
    "instances:removeUnusedMods",
    async (_event, paths) => {
      if (!Array.isArray(paths) || paths.length === 0) {
        throw new Error("Pick at least one mod folder to move out.");
      }
      return removeUnusedGameMods(paths.map(String));
    }
  );
  import_electron8.ipcMain.handle("app:sorterImportRun", async (_event, names) => {
    if (!Array.isArray(names) || names.length === 0) {
      throw new Error("Pick at least one setup to import.");
    }
    return importSorterSetup(names.map(String), (event) => {
      mainWindow?.webContents.send("sorter:importProgress", event);
    });
  });
  import_electron8.ipcMain.handle("app:sorterDeleteInstances", async (_event, paths) => {
    if (!Array.isArray(paths) || paths.length === 0) {
      throw new Error("Pick at least one old instance folder to delete.");
    }
    return deleteSorterInstances(paths.map(String));
  });
  import_electron8.ipcMain.handle(
    "modpacks:exportInstance",
    async (_event, instanceId) => exportInstanceModpack(String(instanceId))
  );
  import_electron8.ipcMain.handle("modpacks:pickFile", () => pickModpackFile());
  import_electron8.ipcMain.handle("app:gameVersion", async () => {
    const effective = await resolveEffectivePaths();
    const cfg = await readConfig();
    return readInstalledGameVersion({
      modsFolderPath: effective.modsFolderPath,
      rimWorldExePath: cfg.rimWorldExePath
    });
  });
  const cancelledModpackImports = /* @__PURE__ */ new Set();
  import_electron8.ipcMain.handle(
    "modpacks:install",
    async (event, input) => {
      const importId = String(input?.importId ?? "");
      const filePath = String(input?.filePath ?? "");
      if (!importId || !filePath) {
        throw new Error("Pick a modpack file to import.");
      }
      try {
        return await installModpack({
          importId,
          filePath,
          importCurrentSetup: input?.importCurrentSetup === true,
          copyFromModsFolder: typeof input?.copyFromModsFolder === "string" ? input.copyFromModsFolder : void 0,
          isCancelled: () => cancelledModpackImports.has(importId),
          onProgress: (progress) => {
            if (!event.sender.isDestroyed()) {
              event.sender.send("modpacks:progress", progress);
            }
          }
        });
      } finally {
        cancelledModpackImports.delete(importId);
      }
    }
  );
  import_electron8.ipcMain.handle(
    "modpacks:copyHeldBack",
    async (_event, input) => {
      const instanceId = String(input?.instanceId ?? "");
      const sourceFolder = String(input?.sourceFolder ?? "");
      const folders = Array.isArray(input?.folders) ? input.folders.map(String) : [];
      if (!instanceId || !sourceFolder || folders.length === 0) {
        throw new Error("Nothing to copy.");
      }
      return copyHeldBackMods({ instanceId, sourceFolder, folders });
    }
  );
  import_electron8.ipcMain.handle("modpacks:cancel", (_event, importId) => {
    const id = String(importId ?? "");
    if (id) cancelledModpackImports.add(id);
    return { ok: true };
  });
  import_electron8.ipcMain.handle("settings:conflict", async (event) => {
    if (mainWindow && event.sender !== mainWindow.webContents) {
      return { active: false };
    }
    if (!userDataConflictPending) return { active: false };
    return {
      active: true,
      from: LEGACY_USER_DATA_DIR,
      to: USER_DATA_DIR,
      attempts: userDataConflictAttempts
    };
  });
  import_electron8.ipcMain.handle(
    "settings:resolveConflict",
    async (event, choice) => {
      if (mainWindow && event.sender !== mainWindow.webContents) {
        return { ok: false, error: "Untrusted sender." };
      }
      if (!userDataConflictPending) {
        return { ok: false, error: "There is nothing to resolve." };
      }
      if (settingsConflictMock) {
        console.log(`[userData] Mock: chose ${choice === "target" ? "current" : "older"} settings; nothing changed.`);
        return choice === "target" ? { ok: true, restarting: false, kept: "current" } : { ok: true, restarting: false, kept: "older" };
      }
      if (choice === "target") {
        try {
          await import_node_fs33.default.promises.rm(LEGACY_USER_DATA_DIR, {
            recursive: true,
            force: true
          });
        } catch (err) {
          return {
            ok: false,
            error: `Could not remove ${LEGACY_USER_DATA_DIR}: ${err.message}`
          };
        }
        clearPromptState(migrationPromptStatePath);
        console.log(
          `[userData] Kept ${USER_DATA_DIR}; removed the older folder ${LEGACY_USER_DATA_DIR}.`
        );
        return { ok: true, restarting: false, kept: "current" };
      }
      const result = await migrateUserDataDir(
        LEGACY_USER_DATA_DIR,
        USER_DATA_DIR,
        { resolveConflict: () => "source" }
      );
      if (result.status !== "moved" && result.status !== "copied") {
        return {
          ok: false,
          error: result.error ?? "Could not move the older settings into place."
        };
      }
      clearPromptState(migrationPromptStatePath);
      console.log(
        `[userData] Adopted the older settings from ${LEGACY_USER_DATA_DIR}; restarting.`
      );
      setTimeout(() => {
        import_electron8.app.relaunch();
        import_electron8.app.exit(0);
      }, 400);
      return { ok: true, restarting: true, kept: "older" };
    }
  );
  import_electron8.ipcMain.handle(
    "instances:create",
    async (_event, input) => {
      return createInstance(input);
    }
  );
  import_electron8.ipcMain.handle(
    "instances:update",
    async (_event, input) => {
      return updateInstance(input);
    }
  );
  import_electron8.ipcMain.handle(
    "instances:delete",
    async (_event, payload) => {
      return deleteInstance(payload.id, payload.options);
    }
  );
  import_electron8.ipcMain.handle("instances:setActive", async (_event, id) => {
    return setActiveInstance(id);
  });
  import_electron8.ipcMain.handle("rimsort:detect", async () => {
    return detectRimSort();
  });
  import_electron8.ipcMain.handle("rimsort:close", async () => {
    return closeRimSort();
  });
  import_electron8.ipcMain.handle(
    "rimsort:launch",
    async (_event, executablePath) => {
      return launchRimSort(executablePath);
    }
  );
  import_electron8.ipcMain.handle(
    "instances:provision",
    async (_event, input) => {
      return provisionInstance(input);
    }
  );
  import_electron8.ipcMain.handle("instances:syncRimSort", async (_event, id) => {
    return syncInstanceToRimSort(id);
  });
  import_electron8.ipcMain.handle("rimpy:detect", async () => {
    return detectRimPy();
  });
  import_electron8.ipcMain.handle("instances:syncRimPy", async (_event, id) => {
    return syncInstanceToRimPy(id);
  });
  import_electron8.ipcMain.handle("app:getVersion", async () => import_electron8.app.getVersion());
  import_electron8.ipcMain.handle("app:checkUpdate", async () => {
    return checkAppUpdate();
  });
  import_electron8.ipcMain.handle("app:installUpdate", async (_event, downloadUrl) => {
    return downloadAndInstallAppUpdate(downloadUrl);
  });
  import_electron8.ipcMain.handle(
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
import_electron8.app.whenReady().then(async () => {
  import_electron8.app.setName("RIMU");
  if (process.platform === "win32") {
    import_electron8.app.setAppUserModelId("com.rimworld.modupdater");
  }
  const migration = await userDataMigration;
  reportUserDataMigration(migration);
  if (migration.status === "failed") {
    import_electron8.app.setPath("userData", LEGACY_USER_DATA_DIR);
    import_electron8.dialog.showErrorBox(
      "RIMU settings were not migrated",
      `RIMU could not move your settings from:
${migration.from}

Your old folder was left untouched, so RIMU is using it for this session. Close any other running copy of RIMU and restart to try again.`
    );
  }
  await readConfig();
  try {
    import_electron8.session.fromPartition("persist:steam-workshop").setSpellCheckerEnabled(false);
  } catch {
  }
  let documentsDir = "";
  try {
    documentsDir = import_electron8.app.getPath("documents");
  } catch {
    documentsDir = "";
  }
  const legacyFolders = documentsDir ? await migrateLegacyNameFolders([
    {
      legacyRoot: import_node_path41.default.join(documentsDir, "RimWorld Mod Updater"),
      newRoot: import_node_path41.default.join(documentsDir, "RIMU")
    }
  ]).catch(() => ({ renamed: [], merged: [], skipped: [], failed: [] })) : { renamed: [], merged: [], skipped: [], failed: [] };
  const legacyNamePaths = await repairLegacyNamePaths().catch(() => ({
    repairedPaths: 0
  }));
  legacyMigrationInfo = {
    migratedFolders: legacyFolders.renamed.length + legacyFolders.merged.length,
    repairedPaths: legacyNamePaths.repairedPaths
  };
  await importAndSyncFromRimSort().catch(() => {
  });
  registerWebviewHooks();
  const scenariosRestored = await backfillMigratedInstanceScenarios().catch(
    () => ({ instances: 0, files: 0 })
  );
  scenariosRestoredInfo = scenariosRestored;
  await writePathsReference().catch(() => {
  });
  registerIpcHandlers();
  mainWindow = createMainWindow();
  const stopMemoryWatch = startMemoryWatch((event) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("app:memory-pressure", event);
    }
  });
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
  import_electron8.app.on("will-quit", () => {
    stopWatchingRimSort();
    stopMemoryWatch();
  });
  import_electron8.app.on("activate", () => {
    if (import_electron8.BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
});
import_electron8.app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    import_electron8.app.quit();
  }
});
