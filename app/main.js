// Electron main process: window, settings, writing the filter, and watching
// the game log for level-ups. Everything here uses files the game exposes on
// purpose (the filter folder and Client.txt), nothing else.

import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, net, Notification, screen, shell } from "electron";
import { appendFileSync, existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildFilter, validateBuild } from "../src/filter.js";
import { applyGameData, basesByFilterClass, validateGameData } from "../src/gamedata.js";
import { classForBase, decodePobCode, linkToDownload, parsePobXml, pobToBuild } from "../src/pob.js";
import { parseGuide, specForLevel } from "../src/guide.js";
import { checkItem, looksLikeItem, parseItemText } from "../src/itemcheck.js";
import { validateTree } from "../src/tree.js";
import { createClipboardWatcher } from "../src/clipwatch.js";
import { validatePobData } from "../src/pobdata.js";
import { bestTierFor, validateMods } from "../src/mods.js";
import { findLinksInPage, looksLikeBuildFile, parseBuildFile } from "../src/buildfile.js";
import { openRewards, resolveZone, rewardId, rewardsInZone } from "../src/campaign.js";
import { findBuildLinks, libraryOptions, rememberBuild, validateBuilds } from "../src/library.js";
import { decodeBuild, encodeBuild, isFriendCode } from "../src/presets.js";
import { previewDrops, sampleDrops } from "../src/preview.js";
import { validatePrices } from "../src/prices.js";
import { candidateLogPaths, lastLevelUp, lastZone, readTail, watchLog } from "../src/logwatch.js";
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
let pendingGuide = null;
let pendingLibraryEntry = null;
let popup = null;
let guideWin = null;
let popupTimer = null;
let clipWatcher = null;
let lastClip = null;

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
  tree: { file: "tree.json", validate: validateTree, value: null, onChange: () => {} },
  pobData: { file: "pob-data.json", validate: validatePobData, value: null, onChange: () => {} },
  mods: { file: "mods.json", validate: validateMods, value: null, onChange: () => {} },
  // The shared build list: the copy on GitHub always wins, even if someone
  // edited it without touching its date.
  builds: { file: "builds.json", validate: validateBuilds, value: null, onChange: () => {}, preferRemote: true },
};
const gameData = () => datasets.gameData.value;
const prices = () => datasets.prices.value;
const tree = () => datasets.tree.value;
const pobData = () => datasets.pobData.value;

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return null;
  }
}

function useData(key, candidate, { force = false } = {}) {
  const ds = datasets[key];
  if (ds.validate(candidate)) return false;
  if (force && JSON.stringify(candidate) === JSON.stringify(ds.value)) return false;
  if (!force && ds.value && candidate.generatedAt <= ds.value.generatedAt) return false;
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
      if (useData(key, fresh, { force: !!ds.preferRemote })) {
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
    overlay: overlaySettings(),
    lastClip,
    guide: settings.guide
      ? {
          from: settings.guide.from,
          className: settings.guide.className,
          ascendancy: settings.guide.ascendancy,
          gear: settings.guide.gear.length,
          specs: settings.guide.specs.length,
          gems: settings.guide.skills.reduce((n, s) => n + s.gems.length, 0),
        }
      : null,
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
  sendGuide();
}

// Entering a zone: remember it, and if it has a quest reward the player
// hasn't ticked off, show a reminder by the cursor.
function onZone(z) {
  try {
    const zone = resolveZone(z, pobData()?.areas);
    if (!zone || zone.name === settings.zone?.name) return;
    settings.zone = zone;
    trace("zone", zone.name, zone.act ?? "", zone.level ?? "");
    const done = settings.guideProgress?.rewards ?? {};
    const here = rewardsInZone(pobData()?.questRewards, zone.name).filter((r) => !done[rewardId(r)]);
    if (here.length && overlaySettings().zoneReminders) {
      showItemResult({
        verdict: "zone",
        item: { rarity: `Act ${zone.act ?? "?"}`, name: zone.name, baseType: null, itemLevel: null },
        headline: "Don't skip: permanent reward here",
        reasons: here.map((r) => `${r.from}: ${r.reward}`),
      });
    }
    saveSettings().catch(() => {});
    sendGuide();
  } catch (err) {
    trace("zone error", err.message);
  }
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
  try {
    const z = lastZone(await readTail(settings.logPath));
    if (z) settings.zone = resolveZone(z, pobData()?.areas);
  } catch {
    // no zone yet
  }
  stopWatching = watchLog(settings.logPath, (hit) => onLevelUp(hit).catch(console.error), {
    onError: (err) => console.error("Log watch:", err.message),
    onZone: (z) => onZone(z),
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
  if (pendingLibraryEntry && pendingLibraryEntry.className === build.className) {
    settings.myBuilds = rememberBuild(settings.myBuilds, pendingLibraryEntry);
    pendingLibraryEntry = null;
  }
  if (pendingGuide && pendingGuide.className === build.className) {
    settings.guide = pendingGuide;
    settings.guideProgress = { ...(settings.guideProgress ?? {}), nodes: {}, gear: {}, gems: {} };
    pendingGuide = null;
    sendGuide();
  } else if (classChanged) {
    settings.guide = null;
    sendGuide();
  }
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
const UA = { "User-Agent": "poe2-helper (github.com/blake-mcneer/poe2-helper)" };
// Sites the importer may download from: build hosts and guide sites.
const IMPORT_HOSTS = /^https:\/\/([\w-]+\.)*(maxroll\.gg|mobalytics\.gg|poe\.ninja|pobb\.in|pob\.codes|pathofexile2?\.com)\//i;
const buildPlannerDir = () => join(app.getPath("documents"), "My Games", "Path of Exile 2", "BuildPlanner");

async function fetchText(url) {
  if (!IMPORT_HOSTS.test(url)) {
    throw new Error("That site isn't supported. Use a link from Maxroll, Mobalytics, poe.ninja, pob.codes or pobb.in, a Path of Building code, or a build file.");
  }
  const res = await net.fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`The site answered with an error (${res.status}). Check the link.`);
  return res.text();
}

function summarize(g) {
  return `${g.gear.length} gear slots, ${g.specs.length} tree stage${g.specs.length === 1 ? "" : "s"}, ${g.skills.reduce((n, s) => n + s.gems.length, 0)} gems`;
}

function importPob(code, from, source) {
  const xml = decodePobCode(code);
  const pob = parsePobXml(xml);
  const basesByClass = basesByFilterClass(gameData());
  const build = pobToBuild(pob, { basesByClass, strictness: settings.build.strictness });
  // The full guide (gear, tree, gems) is kept until the player saves.
  pendingGuide = {
    className: build.className,
    ascendancy: build.ascendancy,
    from,
    importedAt: new Date().toISOString(),
    ...parseGuide(xml, { tree: tree(), basesByClass, classForBase, className: build.className, ascendancy: build.ascendancy }),
  };
  pendingLibraryEntry = { name: `${build.ascendancy} (${from})`, className: build.className, ascendancy: build.ascendancy, source };
  return { ok: true, build, from, pobLevel: pob.level, guideSummary: summarize(pendingGuide) };
}

function importBuildFile(text, from, source) {
  const { build, guide, info } = parseBuildFile(text, { tree: tree(), pobData: pobData() });
  build.strictness = settings.build.strictness;
  pendingGuide = { className: build.className, ascendancy: build.ascendancy, from: `${info.name} (${from})`, importedAt: new Date().toISOString(), ...guide };
  pendingLibraryEntry = { name: info.name, className: build.className, ascendancy: build.ascendancy, source };
  const unknown = info.unknownPassives ? ` ${info.unknownPassives} passives aren't in the tree data yet.` : "";
  return { ok: true, build, from: `${info.name}${info.author ? ` by ${info.author}` : ""} (${from})`, guideSummary: summarize(guide) + unknown };
}

// Follows a link: a Path of Building host, a build file, or a guide page that
// links to one of those.
async function importLink(url, source, depth = 0) {
  const pob = linkToDownload(url);
  if (pob) return importPob(await fetchText(pob.url), pob.site, source);
  const body = await fetchText(url);
  if (looksLikeBuildFile(body)) return importBuildFile(body, new URL(url).hostname, source);
  if (depth === 0) {
    for (const found of findLinksInPage(body)) {
      try {
        return await importLink(found, source, depth + 1);
      } catch (err) {
        trace("guide page link failed", found, err.message);
      }
    }
  }
  throw new Error(
    "That's a guide page, and the app couldn't find a build link in it. On the guide, use its \"Download Build File\" button " +
      "(save the file into your Build Planner folder and it shows up in the Build library), or copy its Path of Building / pobb.in link.",
  );
}

ipcMain.handle("import-build", async (_e, text) => {
  try {
    const input = String(text ?? "").trim();
    if (!input) throw new Error("Paste a build code or link first.");
    if (isFriendCode(input)) {
      const b = decodeBuild(input);
      pendingLibraryEntry = { name: `${b.ascendancy} (friend code)`, className: b.className, ascendancy: b.ascendancy, source: input };
      return { ok: true, build: b, from: "friend code" };
    }
    if (input.startsWith("buildfile:")) {
      const name = basename(input.slice("buildfile:".length));
      return importBuildFile(await readFile(join(buildPlannerDir(), name), "utf8"), "Build Planner folder", input);
    }
    if (looksLikeBuildFile(input)) return importBuildFile(input, "pasted build file", input);
    if (/^https?:\/\//i.test(input)) return await importLink(input, input);
    return importPob(input, "Path of Building code", input);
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

// ---------------------------------------------------------------------------
// Overlay: an item check popup and a build guide window that sit on top of the
// game (run it in Windowed Fullscreen). Neither sends any input to the game.

// Optional trace file for troubleshooting: create "debug.txt" in the app's
// settings folder and the app appends what the overlay does to it.
function trace(...parts) {
  try {
    const file = join(app.getPath("userData"), "debug.txt");
    if (existsSync(file)) appendFileSync(file, `${new Date().toISOString()} ${parts.join(" ")}\n`);
  } catch {
    // tracing is best-effort
  }
}

// A bug in a background task (timer, file watcher) should never flood the
// player with error dialogs mid-game. Log it instead; it shows in debug.txt.
process.on("uncaughtException", (err) => {
  console.error("Unexpected error:", err);
  trace("unexpected error", err?.stack ?? String(err));
});

function overlaySettings() {
  settings.overlay ??= {};
  return {
    itemCheck: settings.overlay.itemCheck !== false,
    hotkey: settings.overlay.hotkey ?? "CommandOrControl+Shift+G",
    seconds: settings.overlay.seconds ?? 6,
    zoneReminders: settings.overlay.zoneReminders !== false,
  };
}

function overlayWindow(opts) {
  const w = new BrowserWindow({
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    hasShadow: false,
    webPreferences: { preload: join(here, "preload.cjs"), contextIsolation: true, sandbox: true },
    ...opts,
  });
  w.setAlwaysOnTop(true, "screen-saver");
  w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  return w;
}

function ensurePopup() {
  if (popup && !popup.isDestroyed()) return popup;
  popup = overlayWindow({ width: 420, height: 400, focusable: false });
  popup.setIgnoreMouseEvents(true);
  popup.loadFile(join(here, "ui", "popup.html"));
  return popup;
}

function showItemResult(result) {
  trace("item result", result.verdict, result.headline);
  const w = ensurePopup();
  const send = () => w.webContents.send("item-result", result);
  if (w.webContents.isLoading()) w.webContents.once("did-finish-load", send);
  else send();
  const p = screen.getCursorScreenPoint();
  const { workArea } = screen.getDisplayNearestPoint(p);
  const [width, height] = w.getSize();
  const x = Math.min(p.x + 24, workArea.x + workArea.width - width);
  const y = Math.min(p.y + 24, workArea.y + workArea.height - height);
  w.setPosition(Math.max(workArea.x, x), Math.max(workArea.y, y));
  w.showInactive();
  clearTimeout(popupTimer);
  popupTimer = setTimeout(() => w.hide(), overlaySettings().seconds * 1000);
}

function checkText(text) {
  const item = parseItemText(text);
  const verdict = checkItem(item, settings.build, {
    guide: settings.guide,
    prices: prices(),
    basesByClass: basesByFilterClass(gameData()),
    uniquesByBase: pobData()?.uniquesByBase,
    modsData: datasets.mods.value,
  });
  return { item: { name: item.name, baseType: item.baseType, itemClass: item.itemClass, rarity: item.rarity, itemLevel: item.itemLevel }, ...verdict };
}

// Cheat sheet for the guide: the best tier of each target modifier.
function withBestTiers(gear) {
  const data = datasets.mods.value;
  if (!data) return gear;
  return gear.map((g) => ({
    ...g,
    hints: (g.mods ?? []).map((m) => bestTierFor(m, data, g.itemClass)).filter(Boolean).slice(0, 4),
  }));
}

// Electron has no clipboard-change event, so poll it while the check is on.
function startClipboardWatch() {
  clipWatcher?.stop();
  clipWatcher = null;
  trace("clipboard watch", overlaySettings().itemCheck ? "on" : "off");
  if (!overlaySettings().itemCheck) return;
  clipWatcher = createClipboardWatcher(() => clipboard.readText(), (text) => showItemResult(checkText(text)), {
    onChange: (text, isItem) => {
      trace("clipboard changed", JSON.stringify(text.slice(0, 60)), isItem);
      // Shown in the app so players can see what the check last saw.
      lastClip = { at: new Date().toISOString(), isItem, preview: text.replace(/\s+/g, " ").trim().slice(0, 70) };
      send("clip", lastClip);
    },
    onError: (err) => {
      trace("clipboard error", err?.message ?? String(err));
      lastClip = { at: new Date().toISOString(), isItem: false, error: err?.message ?? String(err) };
      send("clip", lastClip);
    },
  });
}

function guidePayload() {
  const g = settings.guide;
  const level = settings.build.characterLevel;
  const progress = settings.guideProgress ?? { nodes: {}, gear: {}, gems: {}, rewards: {} };
  const rewards = pobData()?.questRewards ?? [];
  const campaign = {
    zone: settings.zone ?? null,
    rewards: rewards.map((r) => ({ ...r, id: rewardId(r), done: !!progress.rewards?.[rewardId(r)], here: settings.zone ? r.area.toLowerCase() === settings.zone.name?.toLowerCase() : false })),
    open: openRewards(rewards, progress.rewards ?? {}, settings.zone?.act).length,
  };
  if (!g) return { guide: null, level, campaign, progress };
  const auto = specForLevel(g.specs, level);
  const idx = settings.guideSpecIndex ?? g.specs.indexOf(auto);
  return {
    level,
    character: settings.character,
    guide: {
      from: g.from,
      className: g.className,
      ascendancy: g.ascendancy,
      gear: withBestTiers(g.gear),
      skills: g.skills.map((sk) => ({ ...sk, gems: sk.gems.map((gem) => ({ ...gem, info: pobData()?.gems?.[gem.name] ?? null })) })),
      specs: g.specs.map((s) => ({ title: s.title, level: s.level, nodeCount: s.nodeCount })),
    },
    campaign,
    weaponClasses: settings.build.weaponClasses,
    specIndex: idx,
    autoSpecIndex: g.specs.indexOf(auto),
    spec: g.specs[idx] ?? null,
    progress,
    treeLoaded: !!tree(),
  };
}

function sendGuide() {
  if (guideWin && !guideWin.isDestroyed()) guideWin.webContents.send("guide", guidePayload());
}

function toggleGuide(force) {
  if (!guideWin || guideWin.isDestroyed()) {
    const b = settings.overlay?.guideBounds;
    guideWin = overlayWindow({ width: b?.width ?? 360, height: b?.height ?? 560, x: b?.x, y: b?.y, resizable: true, minWidth: 280, minHeight: 240 });
    guideWin.loadFile(join(here, "ui", "guide.html"));
    const remember = () => {
      settings.overlay.guideBounds = guideWin.getBounds();
      saveSettings().catch(() => {});
    };
    guideWin.on("moved", remember);
    guideWin.on("resized", remember);
  }
  const show = force ?? !guideWin.isVisible();
  if (show) {
    guideWin.showInactive();
    sendGuide();
  } else {
    guideWin.hide();
  }
}

function registerHotkey() {
  globalShortcut.unregisterAll();
  const key = overlaySettings().hotkey;
  try {
    if (!globalShortcut.register(key, () => toggleGuide())) console.error("Hotkey in use:", key);
  } catch (err) {
    console.error("Bad hotkey:", key, err.message);
  }
}

ipcMain.handle("guide-state", () => guidePayload());

ipcMain.handle("library", async (_e, className) => {
  // Build files in the game's Build Planner folder.
  let files = [];
  try {
    files = (await readdir(buildPlannerDir())).filter((f) => f.toLowerCase().endsWith(".build"));
  } catch {
    // folder doesn't exist yet
  }
  const planner = [];
  for (const f of files) {
    try {
      const { build, info } = parseBuildFile(await readFile(join(buildPlannerDir(), f), "utf8"), { tree: tree(), pobData: pobData() });
      planner.push({ label: `${build.className} / ${build.ascendancy}: ${info.name}`, source: `buildfile:${f}`, className: build.className });
    } catch {
      planner.push({ label: `${f} (can't read)`, source: `buildfile:${f}`, className: null });
    }
  }
  planner.sort((a, b) => (a.className === className ? 0 : 1) - (b.className === className ? 0 : 1) || a.label.localeCompare(b.label));
  return {
    ...libraryOptions(datasets.builds.value?.builds ?? [], settings.myBuilds ?? [], className),
    planner,
    find: findBuildLinks(className),
  };
});
ipcMain.handle("open-build-planner-folder", async () => {
  await mkdir(buildPlannerDir(), { recursive: true });
  return shell.openPath(buildPlannerDir());
});
ipcMain.handle("library-forget", async (_e, source) => {
  settings.myBuilds = (settings.myBuilds ?? []).filter((b) => b.source !== source);
  await saveSettings();
  return true;
});
// Only the build sites the app lists can be opened.
ipcMain.handle("open-external", (_e, url) => {
  if (IMPORT_HOSTS.test(String(url))) shell.openExternal(url);
});
ipcMain.handle("guide-toggle", async (_e, { kind, id }) => {
  settings.guideProgress ??= { nodes: {}, gear: {}, gems: {}, rewards: {} };
  const bucket = (settings.guideProgress[kind] ??= {});
  if (bucket[id]) delete bucket[id];
  else bucket[id] = true;
  await saveSettings();
  sendGuide();
  return guidePayload();
});
ipcMain.handle("guide-spec", async (_e, index) => {
  settings.guideSpecIndex = index === null || index === undefined ? null : Number(index);
  await saveSettings();
  sendGuide();
  return guidePayload();
});
ipcMain.handle("guide-show", (_e, show) => toggleGuide(show));
ipcMain.handle("guide-clear", async () => {
  settings.guide = null;
  settings.guideProgress = { rewards: settings.guideProgress?.rewards ?? {} };
  await saveSettings();
  sendGuide();
  return publicState();
});
ipcMain.handle("overlay-settings", async (_e, changes) => {
  settings.overlay = { ...overlaySettings(), ...changes };
  await saveSettings();
  startClipboardWatch();
  registerHotkey();
  return publicState();
});
ipcMain.handle("try-item-check", () => {
  const sample = `Item Class: ${settings.build.weaponClasses[0] ?? "Daggers"}
Rarity: Rare
Grim Edge
${basesByFilterClass(gameData())[settings.build.weaponClasses[0]]?.at(-1)?.name ?? "Moon Dagger"}
--------
Item Level: 81
--------
Adds 1 to 70 Lightning Damage
+57 to Accuracy Rating
15% increased Light Radius
12% increased Attack Speed`;
  showItemResult(checkText(sample));
  return true;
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
  win.on("closed", () => app.quit());
}

app.whenReady().then(async () => {
  await loadSettings();
  await loadLocalData();
  await startWatching();
  createWindow();
  startClipboardWatch();
  registerHotkey();
  refreshData();
});

// Closing the main window quits, overlays included.
app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => {
  stopWatching?.();
  clipWatcher?.stop();
  globalShortcut.unregisterAll();
});
