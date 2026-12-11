// Exposes a small, fixed API to the window. The page gets no Node access.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("poe2", {
  getState: () => ipcRenderer.invoke("get-state"),
  defaultBuild: (className) => ipcRenderer.invoke("default-build", className),
  saveBuild: (build) => ipcRenderer.invoke("save-build", build),
  shareBuild: (build) => ipcRenderer.invoke("share-build", build),
  importBuild: (text) => ipcRenderer.invoke("import-build", text),
  preview: (build, phase) => ipcRenderer.invoke("preview", { build, phase }),
  pickLog: () => ipcRenderer.invoke("pick-log"),
  openFilterFolder: () => ipcRenderer.invoke("open-filter-folder"),
  onState: (fn) => ipcRenderer.on("state", (_e, state) => fn(state)),
  library: (className) => ipcRenderer.invoke("library", className),
  libraryForget: (source) => ipcRenderer.invoke("library-forget", source),
  openExternal: (url) => ipcRenderer.invoke("open-external", url),
  openBuildPlannerFolder: () => ipcRenderer.invoke("open-build-planner-folder"),
  // Overlay
  overlaySettings: (changes) => ipcRenderer.invoke("overlay-settings", changes),
  tryItemCheck: () => ipcRenderer.invoke("try-item-check"),
  showGuide: (show) => ipcRenderer.invoke("guide-show", show),
  clearGuide: () => ipcRenderer.invoke("guide-clear"),
  guideState: () => ipcRenderer.invoke("guide-state"),
  guideToggle: (kind, id) => ipcRenderer.invoke("guide-toggle", { kind, id }),
  guideSpec: (index) => ipcRenderer.invoke("guide-spec", index),
  onGuide: (fn) => ipcRenderer.on("guide", (_e, g) => fn(g)),
  onClip: (fn) => ipcRenderer.on("clip", (_e, c) => fn(c)),
  onItemResult: (fn) => ipcRenderer.on("item-result", (_e, r) => fn(r)),
});
