// Reads Path of Exile 2's Client.txt log (read-only, allowed by the game's rules)
// to find level-ups. A level-up line looks like:
//   2026/12/11 20:14:03 123456 abc [INFO Client 1234] : Blakeshadow (Shadow) is now level 12

import { open, stat } from "node:fs/promises";

const LEVEL_UP = /\] : (.+?) \(([^)]+)\) is now level (\d+)/;

export function parseLevelUp(line) {
  const m = LEVEL_UP.exec(line);
  if (!m) return null;
  return { character: m[1], className: m[2], level: Number(m[3]) };
}

// Zone changes. The log has both a "Generating level N area "ID"" line and a
// "You have entered NAME." line; either is enough.
const GENERATING = /Generating level (\d+) area "([^"]+)"/;
const ENTERED = /\] : You have entered (.+?)\.\s*$/;

export function parseZone(line) {
  let m = GENERATING.exec(line);
  if (m) return { areaId: m[2], level: Number(m[1]) };
  m = ENTERED.exec(line);
  if (m) return { name: m[1] };
  return null;
}

export function lastZone(text) {
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const hit = parseZone(lines[i]);
    if (hit) return hit;
  }
  return null;
}

// Finds the most recent level-up in a chunk of log text.
export function lastLevelUp(text) {
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const hit = parseLevelUp(lines[i]);
    if (hit) return hit;
  }
  return null;
}

// Common install locations for the log. The app also lets people pick it by hand.
export function candidateLogPaths(env = process.env) {
  const pf86 = env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
  const pf = env.ProgramFiles || "C:\\Program Files";
  return [
    `${pf86}\\Steam\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt`,
    `${pf}\\Steam\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt`,
    `${pf86}\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt`,
    `${pf}\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt`,
    "D:\\SteamLibrary\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt",
    "E:\\SteamLibrary\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt",
  ];
}

async function readRange(path, start, end) {
  const fh = await open(path, "r");
  try {
    const length = end - start;
    const buf = Buffer.alloc(length);
    await fh.read(buf, 0, length, start);
    return buf.toString("utf8");
  } finally {
    await fh.close();
  }
}

// Reads only the tail of the file, since Client.txt can grow to gigabytes.
export async function readTail(path, maxBytes = 2 * 1024 * 1024) {
  const { size } = await stat(path);
  return readRange(path, Math.max(0, size - maxBytes), size);
}

// Polls the log for new lines and calls onLevelUp for each level-up.
// Polling (every couple of seconds) is used because file-change events are
// unreliable for a file the game keeps open.
export function watchLog(path, onLevelUp, { intervalMs = 2000, onError = () => {}, onZone = () => {} } = {}) {
  let offset = null;
  let busy = false;
  let partial = "";

  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const { size } = await stat(path);
      if (offset === null || size < offset) offset = size; // first run, or log was reset
      if (size > offset) {
        const text = partial + (await readRange(path, offset, size));
        offset = size;
        const lines = text.split(/\r?\n/);
        partial = lines.pop();
        for (const line of lines) {
          const hit = parseLevelUp(line);
          if (hit) onLevelUp(hit);
          const zone = parseZone(line);
          if (zone) onZone(zone);
        }
      }
    } catch (err) {
      onError(err);
    } finally {
      busy = false;
    }
  };

  tick();
  const timer = setInterval(tick, intervalMs);
  return () => clearInterval(timer);
}
