const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const { installOfflineLock } = require("./offline-lock");

installOfflineLock();
app.commandLine.appendSwitch("lang", "vi");
if (typeof app.setAppUserModelId === "function") app.setAppUserModelId("vn.vadp.head");

function createWindow() {
  const win = new BrowserWindow({
    width: 1500,
    height: 950,
    minWidth: 1100,
    minHeight: 700,
    autoHideMenuBar: true,
    title: "__WINDOW_TITLE__",
    icon: path.join(__dirname, "icon.png"),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      webviewTag: false,
      devTools: !app.isPackaged,
    },
  });
  win.loadFile(path.join(__dirname, "dashboard.html"));
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
