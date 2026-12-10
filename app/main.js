// Electron main process: window, settings, writing the filter, and watching
// the game log for level-ups. Everything here uses files the game exposes on
// purpose (the filter folder and Client.txt), nothing else.

import { app, BrowserWindow, dialog, ipcMain, net, Notification, shell } from "electron";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildFilter, validateBuild } from "../src/filter.js";
import { applyGameData, basesByFilterClass, validateGameData } from "../src/gamedata.js";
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
let gameData = null;
let itemClasses = ITEM_CLASSES;

// Game data comes from three places, newest valid copy wins: the copy built
// into this release, the last download, and a fresh download from GitHub (which
// a daily job refreshes from the community wiki).
const DATA_URL = "https://raw.githubusercontent.com/blake-mcneer/poe2-helper/main/data/game-data.json";
const cachedDataPath = () => join(app.getPath("userData"), "game-data.json");

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
}

function useGameData(candidate) {
  if (validateGameData(candidate)) return false;
  if (gameData && candidate.generatedAt <= gameData.generatedAt) return false;
  gameData = candidate;
  itemClasses = applyGameData(ITEM_CLASSES, gameData);
  return true;
}

async function loadLocalGameData() {
  useGameData(await readJson(join(here, "..", "data", "game-data.json")));
  useGameData(await readJson(cachedDataPath()));
}

async function refreshGameData() {
  try {
    const res = await net.fetch(DATA_URL, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return; // offline, or the repo is private
    const fresh = await res.json();
    if (useGameData(fresh)) {
      await mkdir(dirname(cachedDataPath()), { recursive: true });
      await writeFile(cachedDataPath(), JSON.stringify(fresh));
      send("state", publicState());
    }
  } catch (err) {
    console.error("Game data download skipped:", err.message);
  }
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
  const text = buildFilter(settings.build, { itemClasses });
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
    gameData: gameData
      ? { source: gameData.source, generatedAt: gameData.generatedAt, bases: basesByFilterClass(gameData) }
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
  await loadLocalGameData();
  await startWatching();
  createWindow();
  refreshGameData();
});

app.on("window-all-closed", () => {
  stopWatching?.();
  app.quit();
});
