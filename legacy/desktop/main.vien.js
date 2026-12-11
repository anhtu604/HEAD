const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { installOfflineLock } = require("./offline-lock");

installOfflineLock();
app.commandLine.appendSwitch("lang", "vi");
if (typeof app.setAppUserModelId === "function") app.setAppUserModelId("vn.vadp.head");

ipcMain.handle("dashboard-choose-save-path", async (_event, defaultName) => {
  try {
    const fileName = path.win32.basename(String(defaultName || "__SNAPSHOT_NAME__"));
    const r = await dialog.showSaveDialog({
      title: "Xuất Dashboard",
      defaultPath: fileName,
      filters: [{ name: "HTML Dashboard", extensions: ["html"] }]
    });
    return { ok: true, canceled: r.canceled, filePath: r.filePath || "" };
  } catch (e) { return { ok:false, canceled:false, error:String(e && e.message || e) }; }
});

ipcMain.handle("dashboard-write-html", async (_event, payload) => {
  try {
    const filePath = payload?.filePath;
    if (typeof filePath !== "string" || !path.isAbsolute(filePath)) {
      throw new Error("Thiếu đường dẫn lưu file.");
    }
    if (process.platform === "win32" && !/^[a-z]:[/\\]/i.test(filePath)) {
      throw new Error("Chỉ được lưu file vào đường dẫn ổ đĩa cục bộ.");
    }
    await fs.promises.writeFile(filePath, String(payload.html || ""), "utf8");
    return { ok:true, filePath };
  } catch (e) { return { ok:false, error:String(e && e.message || e) }; }
});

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
      preload: path.join(__dirname, "preload.js"),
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
