// Electron main process: window, settings, writing the filter, and watching
// the game log for level-ups. Everything here uses files the game exposes on
// purpose (the filter folder and Client.txt), nothing else.

import { app, BrowserWindow, clipboard, dialog, ipcMain, net, Notification, shell } from "electron";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildFilter, validateBuild } from "../src/filter.js";
import { applyGameData, basesByFilterClass, validateGameData } from "../src/gamedata.js";
import { decodePobCode, linkToDownload, parsePobXml, pobToBuild } from "../src/pob.js";
import { decodeBuild, encodeBuild, isFriendCode } from "../src/presets.js";
import { previewDrops, sampleDrops } from "../src/preview.js";
import { validatePrices } from "../src/prices.js";
import { candidateLogPaths, lastLevelUp, readTail, watchLog } from "../src/logwatch.js";
import { CLASSES, DEFENCES, ITEM_CLASSES, PHASES, defaultBuild, phaseForLevel } from "../src/profiles.js";

const here = dirname(fileURLToPath(import.meta.url));
const FILTER_NAME = "poe2-helper";
const settingsPath = () => join(app.getPath("userData"), "settings.json");
const filterDir = () => join(app.getPath("documents"), "My Games", "Path of Exile 2");
const filterPath = () => join(filterDir(), `${FILTER_NAME}.filter`);

let win = null;
let settings = null;
let stopWatching = null;
let itemClasses = ITEM_CLASSES;

// Downloaded data sets: item data from the wiki and prices from poe.ninja.
// Each comes from three places, newest valid copy wins: the copy built into
// this release, the last download, and a fresh download from the GitHub repo
// (refreshed daily by GitHub Actions; the app never calls the wiki or
// poe.ninja itself).
const RAW = "https://raw.githubusercontent.com/blake-mcneer/poe2-helper/main/data";
const datasets = {
  gameData: {
    file: "game-data.json",
    validate: validateGameData,
    value: null,
    onChange: (d) => (itemClasses = applyGameData(ITEM_CLASSES, d)),
  },
  prices: { file: "prices.json", validate: validatePrices, value: null, onChange: () => {} },
};
const gameData = () => datasets.gameData.value;
const prices = () => datasets.prices.value;

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
}

function useData(key, candidate) {
  const ds = datasets[key];
  if (ds.validate(candidate)) return false;
  if (ds.value && candidate.generatedAt <= ds.value.generatedAt) return false;
  ds.value = candidate;
  ds.onChange(candidate);
  return true;
}

async function loadLocalData() {
  for (const [key, ds] of Object.entries(datasets)) {
    useData(key, await readJson(join(here, "..", "data", ds.file)));
    useData(key, await readJson(join(app.getPath("userData"), ds.file)));
  }
}

async function refreshData() {
  let changed = false;
  for (const [key, ds] of Object.entries(datasets)) {
    try {
      const res = await net.fetch(`${RAW}/${ds.file}`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue; // offline, not published yet, or the repo is private
      const fresh = await res.json();
      if (useData(key, fresh)) {
        await mkdir(app.getPath("userData"), { recursive: true });
        await writeFile(join(app.getPath("userData"), ds.file), JSON.stringify(fresh));
        changed = true;
      }
    } catch (err) {
      console.error(`${ds.file} download skipped:`, err.message);
    }
  }
  if (changed) send("state", publicState());
}

async function loadSettings() {
  try {
    settings = JSON.parse(await readFile(settingsPath(), "utf8"));
  } catch {
    settings = { build: defaultBuild("Shadow"), logPath: null, character: null };
  }
  if (!settings.logPath) settings.logPath = candidateLogPaths().find((p) => existsSync(p)) ?? null;
}

async function saveSettings() {
  await mkdir(dirname(settingsPath()), { recursive: true });
  await writeFile(settingsPath(), JSON.stringify(settings, null, 2));
}

async function writeFilter() {
  const text = buildFilter(settings.build, { itemClasses, prices: prices() });
  await mkdir(filterDir(), { recursive: true });
  await writeFile(filterPath(), text);
  settings.lastWritten = new Date().toISOString();
  await saveSettings();
  return filterPath();
}

function publicState() {
  return {
    build: settings.build,
    logPath: settings.logPath,
    logFound: !!settings.logPath && existsSync(settings.logPath),
    character: settings.character,
    phase: phaseForLevel(settings.build.characterLevel),
    filterPath: filterPath(),
    filterExists: existsSync(filterPath()),
    lastWritten: settings.lastWritten ?? null,
    data: { CLASSES, ITEM_CLASSES: itemClasses, DEFENCES, PHASES },
    gameData: gameData()
      ? { source: gameData().source, generatedAt: gameData().generatedAt, bases: basesByFilterClass(gameData()) }
      : null,
    prices: prices()
      ? { league: prices().league, generatedAt: prices().generatedAt, tiers: prices().tiers }
      : null,
  };
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function notify(title, body) {
  if (Notification.isSupported()) new Notification({ title, body }).show();
}

// A level-up for the chosen class updates the level; the filter is rewritten
// only when the leveling phase changes, since that's when its rules change.
async function onLevelUp(hit) {
  if (hit.className !== settings.build.className) return;
  const before = phaseForLevel(settings.build.characterLevel).id;
  settings.build.characterLevel = hit.level;
  settings.character = hit.character;
  const after = phaseForLevel(hit.level);
  if (after.id !== before) {
    await writeFilter();
    notify(
      "Loot filter updated",
      `${hit.character} reached ${after.label}. Reload the filter in game: Options > Game > Item Filter.`,
    );
  } else {
    await saveSettings();
  }
  send("state", publicState());
}

async function startWatching() {
  stopWatching?.();
  stopWatching = null;
  if (!settings.logPath || !existsSync(settings.logPath)) return;
  // Catch up on the last level-up already in the log, then watch for new ones.
  try {
    const hit = lastLevelUp(await readTail(settings.logPath));
    if (hit && hit.className === settings.build.className) {
      settings.build.characterLevel = hit.level;
      settings.character = hit.character;
      await saveSettings();
    }
  } catch (err) {
    console.error("Could not read log:", err);
  }
  stopWatching = watchLog(settings.logPath, (hit) => onLevelUp(hit).catch(console.error), {
    onError: (err) => console.error("Log watch:", err.message),
  });
}

ipcMain.handle("get-state", () => publicState());

ipcMain.handle("default-build", (_e, className) => defaultBuild(className));

ipcMain.handle("save-build", async (_e, build) => {
  const errors = validateBuild(build);
  if (errors.length) return { ok: false, error: errors.join("\n") };
  const classChanged = build.className !== settings.build.className;
  settings.build = build;
  if (classChanged) settings.character = null;
  try {
    const path = await writeFilter();
    if (classChanged) await startWatching();
    return { ok: true, path, state: publicState() };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// Share: the build as a friend code, copied to the clipboard.
ipcMain.handle("share-build", (_e, build) => {
  const code = encodeBuild(build);
  clipboard.writeText(code);
  return code;
});

// Import from a friend code, a Path of Building code, or a build link from
// Maxroll, pob.codes or pobb.in. Returns the build for the player to review;
// nothing is saved until they press Save.
ipcMain.handle("import-build", async (_e, text) => {
  try {
    const input = String(text ?? "").trim();
    if (!input) throw new Error("Paste a build code or link first.");
    if (isFriendCode(input)) return { ok: true, build: decodeBuild(input), from: "friend code" };

    let code = input;
    let from = "Path of Building code";
    const link = linkToDownload(input);
    if (link) {
      const res = await net.fetch(link.url, {
        headers: { "User-Agent": "poe2-helper (github.com/blake-mcneer/poe2-helper)" },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`${link.site} answered with an error (${res.status}). Check the link.`);
      code = await res.text();
      from = link.site;
    } else if (/^https?:\/\//i.test(input)) {
      throw new Error("That site isn't supported. Use a link from Maxroll, pob.codes or pobb.in, or paste the Path of Building code.");
    }
    const pob = parsePobXml(decodePobCode(code));
    const build = pobToBuild(pob, {
      basesByClass: basesByFilterClass(gameData()),
      strictness: settings.build.strictness,
    });
    return { ok: true, build, from, pobLevel: pob.level };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// Preview: how a spread of typical drops looks with this build's filter.
ipcMain.handle("preview", (_e, { build, phase }) => {
  try {
    const level = { early: 10, campaign: 45, endgame: 80 }[phase] ?? build.characterLevel;
    const areaLevel = { early: 10, campaign: 45, endgame: 75 }[phase] ?? level;
    const b = { ...build, characterLevel: level };
    const text = buildFilter(b, { itemClasses, prices: prices() });
    const items = sampleDrops(b, { areaLevel, bases: basesByFilterClass(gameData()), prices: prices() });
    return { ok: true, results: previewDrops(text, items) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("pick-log", async () => {
  const result = await dialog.showOpenDialog(win, {
    title: "Find Path of Exile 2's Client.txt (in the game's logs folder)",
    filters: [{ name: "Client log", extensions: ["txt"] }],
    properties: ["openFile"],
  });
  if (result.canceled || !result.filePaths[0]) return publicState();
  settings.logPath = result.filePaths[0];
  await saveSettings();
  await startWatching();
  return publicState();
});

ipcMain.handle("open-filter-folder", async () => {
  await mkdir(filterDir(), { recursive: true });
  return shell.openPath(filterDir());
});

function createWindow() {
  win = new BrowserWindow({
    width: 980,
    height: 760,
    minWidth: 720,
    minHeight: 600,
    title: "PoE2 Helper",
    backgroundColor: "#121110",
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(here, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(join(here, "ui", "index.html"));
}

app.whenReady().then(async () => {
  await loadSettings();
  await loadLocalData();
  await startWatching();
  createWindow();
  refreshData();
});

app.on("window-all-closed", () => {
  stopWatching?.();
  app.quit();
});
