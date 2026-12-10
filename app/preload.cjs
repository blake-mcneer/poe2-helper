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
});
