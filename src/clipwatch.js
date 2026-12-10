// Watches the clipboard for copied Path of Exile items. Electron has no
// clipboard-change event, so this polls. It must never throw: the clipboard
// can hold images, files or nothing, and reads can fail while another program
// has it open.

import { looksLikeItem } from "./itemcheck.js";

export function createClipboardWatcher(read, onItem, { intervalMs = 350, onError = () => {}, onChange = () => {} } = {}) {
  const safeRead = () => {
    try {
      const v = read();
      return typeof v === "string" ? v : "";
    } catch (err) {
      onError(err);
      return null; // unknown: skip this tick
    }
  };

  let last = safeRead() ?? "";
  const tick = () => {
    const text = safeRead();
    if (text === null || text === last) return;
    last = text;
    try {
      const isItem = looksLikeItem(text);
      onChange(text, isItem);
      if (isItem) onItem(text);
    } catch (err) {
      onError(err);
    }
  };

  const timer = setInterval(tick, intervalMs);
  return { stop: () => clearInterval(timer), tick };
}
