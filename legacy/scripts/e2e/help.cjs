"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "../..");
const output = path.join(root, "out", "e2e-help");
const sampleData = path.resolve(root, "..", "HIV_INFO_DATA_mau.xlsx");

function launch() {
  const release = path.resolve(
    root,
    "..",
    "HIV_Surveillance_Dashboard_TINH_v9.17.1.exe",
    "source code",
    "HIV_Dashboard_v9.17.1",
    "HIV_Dashboard_v9.17.1",
    "TINH",
    "app",
  );
  const candidates = [
    process.env.ELECTRON_PATH,
    ...[root, release].map((base) => path.join(base, "node_modules", "electron", "dist", "electron.exe")),
  ].filter(Boolean);
  const executable = candidates.find((file) => fs.statSync(file, { throwIfNoEntry: false })?.isFile());
  assert.ok(executable, "Không tìm thấy electron.exe");
  const env = { ...process.env, HIV_OFFLINE_AUDIT: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  const { spawn } = require("node:child_process");
  const child = spawn(executable, [__filename, "--run-electron"], { cwd: root, env, stdio: "inherit" });
  const timeout = setTimeout(() => {
    console.error("Hết 180 giây chờ kiểm thử e2e help.");
    process.exitCode = 124;
    child.kill();
  }, 180_000);
  child.once("error", (err) => {
    clearTimeout(timeout);
    console.error(err);
    process.exitCode = 1;
  });
  child.once("exit", (code) => {
    clearTimeout(timeout);
    process.exitCode ||= code ?? 1;
  });
}

async function runElectron() {
  const { app } = require("electron");
  const build = path.join(root, "out", "HEAD");
  const dashboard = pathToFileURL(path.join(build, "dashboard.html")).href;
  assert.ok(fs.existsSync(sampleData), "Thiếu tệp mẫu: " + sampleData);

  fs.mkdirSync(output, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "head-e2e-help-"));
  app.setAppPath(build);
  app.setPath("userData", profile);
  app.setPath("sessionData", profile);
  process.env.HIV_OFFLINE_AUDIT = "1";

  let win;
  const errors = [];

  app.on("browser-window-created", (_event, candidate) => {
    if (win) return;
    win = candidate;
    win.setSize(1440, 920);
    const contents = win.webContents;
    contents.setBackgroundThrottling(false);
    contents.on("preload-error", (_e, _f, err) => errors.push("Preload: " + String(err)));
    contents.on("render-process-gone", (_e, details) => errors.push("Renderer: " + details.reason));
    contents.on("console-message", (event, level, message) => {
      const msg = typeof event?.message === "string" ? event.message : message;
      const lvl = typeof event?.level === "string" || typeof event?.level === "number" ? event.level : level;
      if (lvl === "error" || lvl === 3 || /content security policy|\brefused\b/i.test(msg || "")) {
        console.error("[renderer console]", msg);
        errors.push("Console/CSP: " + msg);
      }
    });
  });

  const pause = (ms = 160) => new Promise((r) => setTimeout(r, ms));
  async function wait(label, probe, timeout = 30_000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (errors.length) throw new Error(errors.join("\n"));
      const res = await probe();
      if (res) return res;
      await pause(120);
    }
    throw new Error("Hết thời gian chờ: " + label);
  }

  require(path.join(build, "main.js"));
  await wait("khởi động HEAD", () => win && win.webContents.getURL() === dashboard && !win.webContents.isLoadingMainFrame());
  const page = (fn, ...args) => win.webContents.executeJavaScript("(" + fn + ")(..." + JSON.stringify(args) + ")", true);

  async function setTheme(mode) {
    await page((m) => {
      const btn = document.querySelector(`#headThemeSwitch [data-theme-mode="${m}"]`) ||
        document.querySelector(`#wlcThemeSwitch [data-theme-mode="${m}"]`);
      if (btn) btn.click();
    }, mode);
    await wait("đổi theme " + mode, () => page((m) => document.documentElement.getAttribute("data-theme") === m, mode));
    await pause(220);
  }

  async function capture(filename) {
    await pause(180);
    const img = await win.webContents.capturePage();
    const full = path.join(output, filename);
    fs.writeFileSync(full, img.toPNG());
    assert.ok(fs.statSync(full).size > 5000, "Ảnh chụp quá nhỏ: " + filename);
    return full;
  }

  // 1. Check Help button on welcome screen
  await wait("nút Hướng dẫn trên màn hình chọn tuyến", () =>
    page(() => {
      const b = document.getElementById("wlcHelpOpenBtn");
      return Boolean(b && b.getClientRects().length > 0);
    }),
  );
  console.log("[e2e-help] PASS nút ? Hướng dẫn hiện trên màn hình chọn tuyến");

  // Open help from welcome screen -> should open sec-1
  await page(() => document.getElementById("wlcHelpOpenBtn").click());
  const wlcSec = await wait("mở hướng dẫn từ màn hình chọn tuyến", () =>
    page(() => {
      const m = document.getElementById("headHelpModal");
      if (!m || m.hidden) return null;
      return window.HEADHelp?.getActiveSection();
    }),
  );
  assert.equal(wlcSec, "sec-1", "Mở từ màn hình chọn tuyến phải vào mục 1 (Giới thiệu)");
  await page(() => document.getElementById("helpCloseBtn").click());
  await pause(120);

  // 2. Select tier TINH -> TP. Hồ Chí Minh (79) and enter dashboard
  await wait("danh sách tỉnh trên màn hình chào", () =>
    page(() => {
      const card = document.querySelector('#wlcTierCards [data-tier="TINH"]');
      if (card && card.getAttribute("aria-pressed") !== "true") card.click();
      const sel = document.getElementById("wlcProvinceSelect");
      return Boolean(sel && sel.options.length > 5);
    }),
  );
  await page(() => {
    const sel = document.getElementById("wlcProvinceSelect");
    const opt = [...sel.options].find((o) => o.value === "79" || /hồ chí minh/i.test(o.textContent));
    if (!opt) throw new Error("Không thấy TP. Hồ Chí Minh trong danh sách tỉnh");
    sel.value = opt.value;
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    document.getElementById("wlcSkipBtn").click();
  });
  await wait("vào dashboard", () =>
    page(() => {
      const wlc = document.getElementById("headWelcome");
      return Boolean(wlc && (wlc.hidden || wlc.classList.contains("is-hidden")));
    }),
  );

  // 3. Load & analyze sample HIV INFO file
  const bytesB64 = fs.readFileSync(sampleData).toString("base64");
  await page((b64, name) => {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const file = new File([arr], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const dt = new DataTransfer();
    dt.items.add(file);
    const input = document.getElementById("file");
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, bytesB64, path.basename(sampleData));
  await wait("nút Phân tích bật", () => page(() => !document.getElementById("analyze").disabled));
  await page(() => document.getElementById("analyze").click());
  await wait("phân tích hoàn tất", () =>
    page(() => /^\d+/.test((document.getElementById("total")?.textContent || "").trim())),
  );
  console.log("[e2e-help] PASS nạp & phân tích dữ liệu mẫu TP.HCM");

  // 4. Test button click and F1 shortcut + context-aware section per tab
  await setTheme("light");
  await page(() => document.getElementById("helpOpenBtn").click());
  const dashSec = await wait("mở hướng dẫn ở tab Tình hình dịch", () =>
    page(() => {
      const m = document.getElementById("headHelpModal");
      return m && !m.hidden ? window.HEADHelp.getActiveSection() : null;
    }),
  );
  assert.equal(dashSec, "sec-6-dash", "Tab Tình hình dịch phải mở mục sec-6-dash");
  await page(() => document.getElementById("helpCloseBtn").click());
  await pause(120);

  // Switch to Quality tab and open with F1 key
  await page(() => document.querySelector('#tabs [data-tab="quality"]').click());
  await pause(200);
  win.webContents.sendInputEvent({ type: "keyDown", keyCode: "F1" });
  win.webContents.sendInputEvent({ type: "keyUp", keyCode: "F1" });
  const qualitySec = await wait("mở hướng dẫn bằng phím F1 ở tab Chất lượng", () =>
    page(() => {
      const m = document.getElementById("headHelpModal");
      return m && !m.hidden ? window.HEADHelp.getActiveSection() : null;
    }),
  );
  assert.equal(qualitySec, "sec-6-quality", "F1 trên tab Chất lượng phải mở mục sec-6-quality");
  console.log("[e2e-help] PASS mở bằng nút Hướng dẫn & phím tắt F1 đúng ngữ cảnh");

  // Switch to Problem tab -> verify sec-6-problem
  await page(() => document.getElementById("helpCloseBtn").click());
  await page(() => document.querySelector('#tabs [data-tab="problem"]').click());
  await pause(200);
  await page(() => document.getElementById("helpOpenBtn").click());
  const problemSec = await wait("mở hướng dẫn ở tab Vấn đề", () =>
    page(() => (!document.getElementById("headHelpModal").hidden ? window.HEADHelp.getActiveSection() : null)),
  );
  assert.equal(problemSec, "sec-6-problem", "Tab Vấn đề phải mở mục sec-6-problem");

  // 5. Search "PHCR" -> verify results found
  const searchRes = await page(() => {
    const inp = document.getElementById("helpSearchInput");
    inp.value = "PHCR";
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    const marks = document.querySelectorAll("#helpMain mark.help-mark").length;
    const status = document.getElementById("helpSearchStatus")?.textContent?.trim() || "";
    const tocCount = document.querySelectorAll('#helpToc .help-toc-btn:not([hidden])').length;
    return { marks, status, tocCount };
  });
  assert.ok(searchRes.marks > 0, "Tìm từ 'PHCR' phải đánh dấu ít nhất 1 kết quả");
  assert.ok(/Tìm thấy \d+ kết quả/.test(searchRes.status), "Trạng thái tìm kiếm phải hiện số kết quả: " + searchRes.status);
  console.log("[e2e-help] PASS tìm kiếm 'PHCR':", searchRes.status, `(${searchRes.marks} mark)`);

  // Capture guide screenshots (light & dark) showing PHCR search / guide
  await capture("guide-light.png");
  await setTheme("dark");
  await capture("guide-dark.png");
  await setTheme("light");
  await page(() => document.getElementById("helpCloseBtn").click());
  await pause(150);

  // 6. Switch to Report tab, verify context open + hover ⓘ of "Xuất báo cáo Word" (#tierWordBtn)
  await page(() => document.querySelector('#tabs [data-tab="report"]').click());
  await wait("nút Xuất báo cáo Word và biểu tượng ⓘ", () =>
    page(() => {
      const btn = document.getElementById("tierWordBtn");
      const tip = document.querySelector('.helpTipBtn[data-help-tip-key="tierWordBtn"]');
      return Boolean(btn && !btn.hidden && tip && !tip.hidden && tip.getClientRects().length > 0);
    }),
  );

  async function hoverTierWordTip() {
    const pos = await page(() => {
      const tip = document.querySelector('.helpTipBtn[data-help-tip-key="tierWordBtn"]');
      tip.scrollIntoView({ block: "center" });
      const r = tip.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    });
    win.webContents.sendInputEvent({ type: "mouseMove", x: pos.x, y: pos.y });
    await pause(120);
    // Also dispatch mouseenter in case headless cursor focus didn't fire pointer hover
    const bubbleState = await page(() => {
      const tip = document.querySelector('.helpTipBtn[data-help-tip-key="tierWordBtn"]');
      const bub = document.getElementById("headHelpBubble");
      if (!bub || bub.hidden) {
        tip.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false }));
      }
      const b = document.getElementById("headHelpBubble");
      return {
        visible: Boolean(b && !b.hidden && b.getClientRects().length > 0),
        title: document.getElementById("helpBubbleTitle")?.textContent?.trim() || "",
        text: document.getElementById("helpBubbleText")?.textContent?.trim() || "",
        linkText: document.getElementById("helpBubbleLink")?.textContent?.trim() || "",
        describedBy: tip.getAttribute("aria-describedby") || "",
      };
    });
    assert.ok(bubbleState.visible, "Rê chuột vào ⓘ của nút Xuất báo cáo Word phải hiện bong bóng");
    assert.ok(bubbleState.text.includes("NĐ30"), "Bong bóng phải mô tả đúng chức năng Xuất báo cáo Word");
    assert.ok(bubbleState.linkText.includes("Xem hướng dẫn"), "Bong bóng phải có link Xem hướng dẫn");
    assert.equal(bubbleState.describedBy, "headHelpBubble", "Biểu tượng ⓘ phải gắn aria-describedby");
    return bubbleState;
  }

  const tipInfo = await hoverTierWordTip();
  console.log("[e2e-help] PASS rê chuột vào ⓘ nút Xuất báo cáo Word:", tipInfo.title);
  await capture("tooltip-light.png");

  await setTheme("dark");
  await hoverTierWordTip();
  await capture("tooltip-dark.png");
  await setTheme("light");

  // Also test keyboard focus on ⓘ
  const kbOk = await page(() => {
    const tip = document.querySelector('.helpTipBtn[data-help-tip-key="tierWordBtn"]');
    tip.dispatchEvent(new MouseEvent("mouseleave", { bubbles: false }));
    document.getElementById("headHelpBubble").hidden = true;
    tip.focus();
    const b = document.getElementById("headHelpBubble");
    return Boolean(b && !b.hidden && tip.getAttribute("aria-describedby") === "headHelpBubble");
  });
  assert.ok(kbOk, "Focus bàn phím vào ⓘ phải mở bong bóng chú thích");

  // 7. Switch to tier VIEN (IPHCM) and verify A6 section is hidden
  await page(() => document.getElementById("wlcChangeTierBtn").click());
  await wait("màn hình đổi tuyến mở lại", () =>
    page(() => {
      const wlc = document.getElementById("headWelcome");
      return Boolean(wlc && !wlc.hidden && !wlc.classList.contains("is-hidden"));
    }),
  );
  await page(() => {
    document.querySelector('#wlcTierCards [data-tier="VIEN"]').click();
  });
  await wait("danh sách Viện hiển thị", () =>
    page(() => {
      const sel = document.getElementById("wlcInstituteSelect");
      return Boolean(sel && sel.options.length > 2);
    }),
  );
  await page(() => {
    const sel = document.getElementById("wlcInstituteSelect");
    sel.value = "IPHCM";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    document.getElementById("wlcSkipBtn").click();
  });
  await wait("đã chuyển sang tuyến Viện", () =>
    page(() => window.HEADTier && window.HEADTier.id === "VIEN"),
  );

  await page(() => window.HEADHelp.open("sec-6"));
  await pause(150);
  const vienCheck = await page(() => {
    const a6Sec = document.getElementById("sec-6-a6");
    const a6Toc = document.querySelector('#helpToc [data-help-nav="sec-6-a6"]');
    const lkSec = document.getElementById("sec-6-linkage");
    const pill = document.getElementById("helpTierPill")?.textContent || "";
    return {
      a6SecHidden: Boolean(a6Sec && a6Sec.hidden && a6Sec.getClientRects().length === 0),
      a6TocHidden: Boolean(a6Toc && a6Toc.hidden && a6Toc.getClientRects().length === 0),
      lkSecHidden: Boolean(lkSec && lkSec.hidden && lkSec.getClientRects().length === 0),
      pill,
    };
  });
  assert.ok(vienCheck.a6SecHidden, "Ở tuyến Viện phần nội dung A6 phải bị ẩn");
  assert.ok(vienCheck.a6TocHidden, "Ở tuyến Viện mục lục A6 phải bị ẩn");
  assert.ok(vienCheck.lkSecHidden, "Ở tuyến Viện phần Ghép nối phải bị ẩn");
  console.log("[e2e-help] PASS tuyến Viện ẩn A6 & Ghép nối:", vienCheck.pill);

  // Check offline audit log & errors
  const auditFile = path.join(profile, "offline-audit.log");
  const blocked = fs.existsSync(auditFile)
    ? fs.readFileSync(auditFile, "utf8").split(/\r?\n/).filter(Boolean).length
    : 0;
  assert.equal(blocked, 0, `Không được có request mạng bị chặn (offline-audit.log có ${blocked} dòng)`);
  assert.equal(errors.length, 0, "Không được có lỗi console/CSP: " + errors.join("; "));

  console.log("PASS e2e-help: Tất cả kiểm tra giao diện Hướng dẫn & chú thích đạt 100%.");
  app.exit(0);
}

if (process.argv.includes("--run-electron")) {
  runElectron().catch((err) => {
    console.error("FAIL e2e-help:", err);
    try {
      require("electron").app.exit(1);
    } catch {
      process.exit(1);
    }
  });
} else {
  launch();
}
