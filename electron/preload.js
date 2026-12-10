const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("dashboardAPI", {
  chooseSavePath: (defaultName, filters) =>
    ipcRenderer.invoke("dashboard-choose-save-path", defaultName, filters),
  writeFile: (payload) => ipcRenderer.invoke("dashboard-write-file", payload),
  writeDashboard: (payload) => ipcRenderer.invoke("dashboard-write-html", payload),
  getPreference: (key) => ipcRenderer.invoke("dashboard-get-preference", key),
  setPreference: (key, value) => ipcRenderer.invoke("dashboard-set-preference", key, value),
});
