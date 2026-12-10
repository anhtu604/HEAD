const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { installOfflineLock } = require("./offline-lock");

installOfflineLock();
app.commandLine.appendSwitch("lang", "vi");
if (typeof app.setAppUserModelId === "function") app.setAppUserModelId("vn.vadp.head");

const approvedSavePaths = new Set();
const allowedExtensions = new Set(["xlsx", "pptx", "html", "htm", "docx", "csv", "json", "png", "svg"]);
const allowedTierIds = new Set(["XA", "TINH", "VIEN", "TW"]);
const allowedInstitutes = new Set(["NIHE", "IPNT", "TIHE", "IPHCM"]);

function sanitizeFilename(name) {
  const base = path.win32.basename(String(name || "HEAD_Export.xlsx"));
  return base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_") || "HEAD_Export.xlsx";
}

function sanitizeFilters(rawFilters, fileName) {
  const out = [];
  if (Array.isArray(rawFilters)) {
    for (const entry of rawFilters) {
      if (!entry || typeof entry !== "object") continue;
      const exts = Array.isArray(entry.extensions)
        ? entry.extensions
            .map((ext) => String(ext || "").toLowerCase().replace(/^\./, ""))
            .filter((ext) => allowedExtensions.has(ext))
        : [];
      if (exts.length) {
        out.push({ name: String(entry.name || exts[0].toUpperCase()).slice(0, 64), extensions: exts });
      }
    }
  }
  if (out.length) return out;
  const ext = path.extname(fileName).slice(1).toLowerCase();
  const fallback = {
    xlsx: [{ name: "Excel Workbook", extensions: ["xlsx"] }],
    pptx: [{ name: "PowerPoint Presentation", extensions: ["pptx"] }],
    html: [{ name: "HTML Document", extensions: ["html"] }],
    htm: [{ name: "HTML Document", extensions: ["html", "htm"] }],
    docx: [{ name: "Word Document", extensions: ["docx"] }],
    json: [{ name: "JSON File", extensions: ["json"] }],
  };
  return fallback[ext] || [{ name: "Tệp xuất HEAD", extensions: ["xlsx", "pptx", "html", "docx"] }];
}

function assertLocalFilePath(filePath) {
  if (typeof filePath !== "string" || !filePath.trim() || !path.isAbsolute(filePath)) {
    throw new Error("Thiếu đường dẫn lưu file hợp lệ.");
  }
  if (/^[/\\]{2}/.test(filePath)) {
    throw new Error("Không cho phép lưu tệp vào đường dẫn mạng (UNC).");
  }
  if (process.platform === "win32" && !/^[a-z]:[/\\]/i.test(filePath)) {
    throw new Error("Chỉ được lưu file vào đường dẫn ổ đĩa cục bộ.");
  }
  return path.resolve(filePath);
}

function sanitizeShortString(value, maxLen) {
  if (value == null || value === "") return null;
  const text = String(value).replace(/[\u0000-\u001f]/g, "").trim();
  return text ? text.slice(0, maxLen) : null;
}

function sanitizeTierPreference(value) {
  if (!value || typeof value !== "object") return null;
  if (!allowedTierIds.has(value.id)) return null;
  const area = value.area && typeof value.area === "object" ? value.area : {};
  return {
    id: value.id,
    area: {
      provinceCode: sanitizeShortString(area.provinceCode, 16),
      provinceName: sanitizeShortString(area.provinceName, 80),
      communeCode: sanitizeShortString(area.communeCode, 16),
      communeName: sanitizeShortString(area.communeName, 80),
      institute: allowedInstitutes.has(area.institute) ? area.institute : null,
    },
  };
}

function sanitizePhcrPreference(value) {
  if (!value || typeof value !== "object") return null;
  const minExcessRaw = Number(value.minExcess);
  const minExcess =
    Number.isFinite(minExcessRaw) && minExcessRaw >= 0 && minExcessRaw <= 1000
      ? Math.round(minExcessRaw * 100) / 100
      : 3;
  const sdMode = value.sdMode === "population" ? "population" : "sample";
  const evalMonthRaw = typeof value.evalMonth === "string" ? value.evalMonth.trim() : "";
  const evalMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(evalMonthRaw) ? evalMonthRaw : "";
  const minMonthlyByProvince = {};
  if (value.minMonthlyByProvince && typeof value.minMonthlyByProvince === "object") {
    let count = 0;
    for (const [k, v] of Object.entries(value.minMonthlyByProvince)) {
      if (count >= 40) break;
      const key = String(k || "")
        .toLowerCase()
        .replace(/[^a-z0-9 ]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 48);
      if (!key) continue;
      if (v === null || v === "") {
        minMonthlyByProvince[key] = null;
        count++;
      } else {
        const num = Number(v);
        if (Number.isFinite(num) && num >= 1 && num <= 10000) {
          minMonthlyByProvince[key] = Math.round(num);
          count++;
        }
      }
    }
  }
  return { minExcess, sdMode, evalMonth, minMonthlyByProvince };
}

function preferenceFilePath() {
  return path.join(app.getPath("userData"), "preferences.json");
}

async function readPreferencesFile() {
  try {
    const raw = await fs.promises.readFile(preferenceFilePath(), "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

ipcMain.handle("dashboard-choose-save-path", async (_event, defaultName, filters) => {
  try {
    const fileName = sanitizeFilename(defaultName || "__SNAPSHOT_NAME__");
    const safeFilters = sanitizeFilters(filters, fileName);
    const r = await dialog.showSaveDialog({
      title: "Lưu tệp xuất từ HEAD",
      defaultPath: fileName,
      filters: safeFilters,
    });
    if (!r.canceled && r.filePath) {
      const resolved = assertLocalFilePath(r.filePath);
      approvedSavePaths.add(resolved);
      return { ok: true, canceled: false, filePath: resolved };
    }
    return { ok: true, canceled: true, filePath: "" };
  } catch (e) {
    return { ok: false, canceled: false, error: String((e && e.message) || e) };
  }
});

ipcMain.handle("dashboard-write-file", async (_event, payload) => {
  try {
    const resolved = assertLocalFilePath(payload?.filePath);
    if (!approvedSavePaths.has(resolved)) {
      throw new Error("Đường dẫn chưa được người dùng xác nhận qua hộp thoại lưu file.");
    }
    approvedSavePaths.delete(resolved);
    let buffer;
    const raw = payload?.bytes;
    if (typeof raw === "string") {
      buffer = Buffer.from(raw, "utf8");
    } else if (Buffer.isBuffer(raw)) {
      buffer = raw;
    } else if (raw instanceof ArrayBuffer) {
      buffer = Buffer.from(raw);
    } else if (ArrayBuffer.isView(raw)) {
      buffer = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
    } else if (Array.isArray(raw)) {
      buffer = Buffer.from(raw);
    } else {
      throw new Error("Thiếu dữ liệu để ghi file.");
    }
    await fs.promises.writeFile(resolved, buffer);
    return { ok: true, filePath: resolved, bytes: buffer.length };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});

ipcMain.handle("dashboard-write-html", async (_event, payload) => {
  try {
    const resolved = assertLocalFilePath(payload?.filePath);
    if (!approvedSavePaths.has(resolved)) {
      throw new Error("Đường dẫn chưa được người dùng xác nhận qua hộp thoại lưu file.");
    }
    approvedSavePaths.delete(resolved);
    const html = String(payload?.html || "");
    await fs.promises.writeFile(resolved, html, "utf8");
    return { ok: true, filePath: resolved, bytes: Buffer.byteLength(html, "utf8") };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
});

ipcMain.handle("dashboard-get-preference", async (_event, key) => {
  if (key !== "tierSelection" && key !== "phcrParams") return null;
  try {
    const parsed = await readPreferencesFile();
    if (key === "tierSelection") return sanitizeTierPreference(parsed?.tierSelection);
    if (key === "phcrParams") return sanitizePhcrPreference(parsed?.phcrParams);
    return null;
  } catch {
    return null;
  }
});

ipcMain.handle("dashboard-set-preference", async (_event, key, value) => {
  if (key !== "tierSelection" && key !== "phcrParams") {
    return { ok: false, error: "Khóa cấu hình không được hỗ trợ." };
  }
  try {
    const current = await readPreferencesFile();
    const next = {};
    const existingTier = sanitizeTierPreference(current?.tierSelection);
    const existingPhcr = sanitizePhcrPreference(current?.phcrParams);
    if (existingTier) next.tierSelection = existingTier;
    if (existingPhcr) next.phcrParams = existingPhcr;
    if (key === "tierSelection") {
      const clean = sanitizeTierPreference(value);
      if (!clean) return { ok: false, error: "Cấu hình tuyến không hợp lệ." };
      next.tierSelection = clean;
    } else if (key === "phcrParams") {
      const clean = sanitizePhcrPreference(value);
      if (!clean) return { ok: false, error: "Tham số PHCR không hợp lệ." };
      next.phcrParams = clean;
    }
    const prefPath = preferenceFilePath();
    await fs.promises.mkdir(path.dirname(prefPath), { recursive: true });
    await fs.promises.writeFile(prefPath, JSON.stringify(next, null, 2) + "\n", "utf8");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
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
