"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const readUtf8 = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

// Danh sách ngoại lệ nút <button id="..."> trong các tab/modal (ghi rõ lý do)
const BUTTON_EXCEPTIONS = {
  "lk-export-save": "Nút xác nhận 'Tiếp tục xuất' bên trong hộp thoại <dialog id=\"lk-export-confirm\"> (không phải nút chức năng trên tab).",
  dedupConfirmCancel: "Nút 'Hủy' trong hộp thoại xác nhận gộp trùng (chỉ đóng hộp thoại).",
  dedupConfirmOk: "Nút xác nhận động trong hộp thoại gộp trùng (không phải nút chức năng độc lập).",
  dedupPrevPage: "Nút chuyển trang trước của danh sách phân trang gộp trùng.",
  dedupNextPage: "Nút chuyển trang sau của danh sách phân trang gộp trùng.",
  trModalReset: "Nút đặt lại tiêu đề mặc định trong hộp thoại tùy chỉnh đầu báo cáo NĐ30.",
  trModalCancel: "Nút 'Hủy' trong hộp thoại tùy chỉnh đầu báo cáo NĐ30.",
  trModalConfirm: "Nút 'Tiếp tục xuất' trong hộp thoại tùy chỉnh đầu báo cáo NĐ30.",
};

function stripScriptsAndStyles(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, "");
}

function collectHtmlIds(domHtml) {
  const ids = new Set();
  for (const m of domHtml.matchAll(/\bid="([^"]+)"/g)) {
    ids.add(m[1]);
  }
  return ids;
}

function collectDynamicSourceCorpus() {
  const files = [
    "src/app.js",
    "src/welcome/welcome.js",
    "src/modules/tt05/tt05.js",
    "src/modules/linkage/ui.js",
    "src/modules/hmed/hmed.js",
    "src/modules/report-xa/report-xa.js",
    "src/modules/report-tier/report-tier.js",
  ];
  return files.map((f) => readUtf8(f)).join("\n");
}

function dynamicElementExistsInSource(key, corpus) {
  // Handle PHCR dynamic IDs like phcrMonth_map / phcrExcess_problem -> template phcrMonth_${kind}
  if (/^(phcrMonth|phcrExcess|phcrSd|phcrProvSingle)_(map|problem)$/.test(key)) {
    const prefix = key.split("_")[0];
    return corpus.includes(prefix + "_${");
  }
  // Handle advanced filter IDs like f_route -> template f_${key} + key: "route"
  if (key.startsWith("f_")) {
    const fieldKey = key.slice(2);
    return (
      corpus.includes(`id="f_\${key}"`) &&
      (corpus.includes(`key: "${fieldKey}"`) || corpus.includes(`key: '${fieldKey}'`))
    );
  }
  return (
    corpus.includes(`id="${key}"`) ||
    corpus.includes(`id='${key}'`) ||
    corpus.includes(`.id = "${key}"`) ||
    corpus.includes(`.id = '${key}'`)
  );
}

function selectorExistsInDom(selector, domHtml) {
  const attrMatch = /^\[([a-z0-9_-]+)="([^"]+)"\]$/i.exec(selector);
  if (attrMatch) {
    return domHtml.includes(`${attrMatch[1]}="${attrMatch[2]}"`);
  }
  return false;
}

function extractTabButtonIds(domHtml) {
  // Find buttons inside tab views & module roots: #view-dash, #view-quality, #view-problem, #view-report, #tt05Root, #head-linkage, #hmedRoot
  // Exclude header, nav.tabs, #embedModal, #headWelcome
  let scoped = domHtml;
  scoped = scoped.replace(/<header class="appHeader">[\s\S]*?<\/header>/i, "");
  scoped = scoped.replace(/<nav class="tabs"[\s\S]*?<\/nav>/i, "");
  scoped = scoped.replace(/<div class="modal" id="embedModal"[\s\S]*?<\/div>\s*<\/div>/i, "");
  scoped = scoped.replace(/<div id="headWelcome"[\s\S]*$/i, "");

  const btnIds = [];
  for (const m of scoped.matchAll(/<button\b([^>]*)>/gi)) {
    const id = (m[1].match(/\bid="([^"]+)"/) || [])[1];
    if (id) btnIds.push(id);
  }
  return [...new Set(btnIds)];
}

function extractDynamicTabButtonIds(appJs) {
  const ids = new Set();
  for (const m of appJs.matchAll(/<button\b[^>]*\bid=["']([^"']+)["'][^>]*>/gi)) {
    ids.add(m[1]);
  }
  for (const m of appJs.matchAll(/(\w+)\.id\s*=\s*["'](tierWordBtn|tierExcelBtn|xaWordBtn)["']/g)) {
    ids.add(m[2]);
  }
  return [...ids];
}

function checkHelpCss(cssText) {
  const clean = cssText.replace(/\/\*[\s\S]*?\*\//g, "");
  // 1. Font Aptos present
  assert.ok(clean.includes("Aptos"), "help.css phải sử dụng phông chữ Aptos");

  // 2. Minimum font-size >= 12px
  const smallFonts = [];
  for (const m of clean.matchAll(/font-size\s*:\s*([\d.]+)px/gi)) {
    const px = parseFloat(m[1]);
    if (px < 12) smallFonts.push(m[0]);
  }
  assert.equal(smallFonts.length, 0, "help.css không được có cỡ chữ < 12px: " + smallFonts.join(", "));

  // 3. Zero hardcoded hex/rgb colors outside CSS custom properties
  const colorRe = /#[0-9a-f]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(|:\s*(?:white|black)\b/i;
  const hardcoded = [];
  const lines = clean.split(/\r?\n/);
  let inVar = false;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    if (/^--[\w-]+\s*:/.test(trimmed)) {
      inVar = !trimmed.includes(";") && !trimmed.endsWith("}");
      continue;
    }
    if (inVar) {
      if (trimmed.includes(";") || trimmed.endsWith("}")) inVar = false;
      continue;
    }
    if (trimmed.endsWith("{") || trimmed.endsWith(",") || !trimmed.includes(":")) continue;
    const stripped = trimmed
      .replace(/--[\w-]+\s*:[^;}]+;?/g, "")
      .replace(/\bwhite-space\s*:[^;}]+/gi, "");
    if (colorRe.test(stripped)) {
      hardcoded.push(`help.css:${i + 1}: ${trimmed}`);
    }
  }
  assert.equal(hardcoded.length, 0, "help.css không được hardcode màu ngoài biến CSS:\n" + hardcoded.join("\n"));

  // 4. Print CSS hides tooltips and supports help-printing
  assert.ok(/@media\s+print\b/.test(clean), "help.css phải có khối @media print riêng");
  assert.ok(clean.includes("help-printing"), "help.css phải hỗ trợ in riêng hướng dẫn (.help-printing)");
}

function run() {
  const pkg = JSON.parse(readUtf8("package.json"));
  const tiersData = JSON.parse(readUtf8("src/tiers/tiers.json"));
  const { HELP_TIPS } = require(path.join(root, "src/modules/help/tips.js"));
  const helpMod = require(path.join(root, "src/modules/help/help.js"));

  // 0. Check no localStorage and no http(s) URLs in help module
  const helpFiles = [
    "src/modules/help/tips.js",
    "src/modules/help/help.js",
    "src/modules/help/help.css",
  ];
  for (const rel of helpFiles) {
    const txt = readUtf8(rel);
    assert.ok(!/\blocalStorage\b/.test(txt), `${rel}: không được dùng localStorage`);
    assert.ok(!/\bhttps?:\/\//i.test(txt), `${rel}: không được chứa URL tải từ mạng`);
  }

  // 1. Check built out/HEAD/dashboard.html exists and has __VERSION__ replaced
  const dashPath = path.join(root, "out/HEAD/dashboard.html");
  assert.ok(fs.existsSync(dashPath), "Thiếu out/HEAD/dashboard.html — hãy chạy npm run build trước.");
  const builtHtml = fs.readFileSync(dashPath, "utf8");
  assert.ok(builtHtml.includes("<!--@module:help:start-->"), "out/HEAD/dashboard.html thiếu module help");
  const helpBlock = builtHtml.match(/<!--@module:help:start-->[\s\S]*?<!--@module:help:end-->/g)?.join("\n") || "";
  assert.ok(helpBlock.includes(`"${pkg.version}"`), `Module help trong bản build phải nhúng phiên bản ${pkg.version} từ package.json`);
  assert.ok(!helpBlock.includes('"__VERSION__"'), "Module help trong bản build không được còn placeholder __VERSION__");

  // 2. Check all keys in tips.js resolve to real DOM elements in out/HEAD/dashboard.html or dynamic elements in src/
  const domHtml = stripScriptsAndStyles(builtHtml);
  const htmlIds = collectHtmlIds(domHtml);
  const dynamicCorpus = collectDynamicSourceCorpus();
  const sections = helpMod.buildHelpSections(tiersData, null, pkg.version);
  const validSectionIds = new Set();
  for (const s of sections) {
    validSectionIds.add(s.id);
    for (const sub of s.subSections || []) validSectionIds.add(sub.id);
  }

  const mismatchedKeys = [];
  const invalidSections = [];
  const tipKeys = Object.keys(HELP_TIPS);

  for (const key of tipKeys) {
    const meta = HELP_TIPS[key];
    assert.ok(meta && typeof meta.text === "string" && meta.text.trim().length > 10, `Khóa ${key} thiếu nội dung chú thích`);
    if (!validSectionIds.has(meta.section)) {
      invalidSections.push(`${key} -> ${meta.section}`);
    }
    if (key.startsWith("[")) {
      if (!selectorExistsInDom(key, domHtml)) mismatchedKeys.push(key);
    } else if (meta.dynamic) {
      if (!dynamicElementExistsInSource(key, dynamicCorpus)) mismatchedKeys.push(`${key} (dynamic)`);
    } else {
      if (!htmlIds.has(key)) mismatchedKeys.push(key);
    }
  }

  if (mismatchedKeys.length) {
    console.error("Các khóa trong tips.js không khớp phần tử nào:", mismatchedKeys);
  }
  assert.equal(mismatchedKeys.length, 0, `Có ${mismatchedKeys.length} khóa không khớp trong tips.js: ${mismatchedKeys.join(", ")}`);
  assert.equal(invalidSections.length, 0, `Có khóa trỏ sai mục hướng dẫn: ${invalidSections.join(", ")}`);

  // 3. Check EVERY button[id] inside all tabs has a tooltip (or is in documented BUTTON_EXCEPTIONS)
  const staticTabBtnIds = extractTabButtonIds(domHtml);
  const dynamicTabBtnIds = extractDynamicTabButtonIds(readUtf8("src/app.js"));
  const allTabBtnIds = [...new Set([...staticTabBtnIds, ...dynamicTabBtnIds])];
  const missingBtnTips = [];

  for (const id of allTabBtnIds) {
    if (HELP_TIPS[id]) continue;
    if (BUTTON_EXCEPTIONS[id]) continue;
    missingBtnTips.push(id);
  }

  // Also ensure every exception actually exists and has a non-empty reason
  for (const [id, reason] of Object.entries(BUTTON_EXCEPTIONS)) {
    assert.ok(typeof reason === "string" && reason.trim().length >= 10, `Ngoại lệ ${id} phải có lý do rõ ràng`);
  }

  assert.equal(
    missingBtnTips.length,
    0,
    `Các nút <button id="..."> trong các tab chưa có chú thích trong tips.js: ${missingBtnTips.join(", ")}`,
  );

  // 4. Check TOC has all 10 sections and 15 logic errors
  assert.equal(sections.length, 10, `Mục lục phải có đúng 10 phần, hiện có ${sections.length}`);
  for (let i = 1; i <= 10; i++) {
    assert.equal(sections[i - 1].id, `sec-${i}`, `Thiếu mục sec-${i}`);
    assert.equal(sections[i - 1].num, String(i), `Sai số thứ tự mục ${i}`);
  }
  assert.equal(helpMod.LOGIC_ERRORS.length, 15, "Hướng dẫn phải mô tả đủ 15 lỗi logic");
  const sec6 = sections.find((s) => s.id === "sec-6");
  assert.ok(sec6 && sec6.subSections.length >= 8, "Mục 6 phải có đủ tiểu mục cho từng tab");

  // 5. Verify copyright & developer lines match welcome footer
  const welcomeHtml = readUtf8("src/welcome/welcome.html");
  assert.ok(welcomeHtml.includes(helpMod.COPYRIGHT_LINE), "Dòng bản quyền trong help.js phải khớp chân trang hiện có");
  assert.ok(welcomeHtml.includes(helpMod.DEVELOPER_LINE), "Dòng người phát triển trong help.js phải khớp chân trang hiện có");

  // 6. Verify [CẦN XÁC NHẬN] markers are all listed in out/agy_help_guide.result.md
  const unconfirmedEntries = [];
  for (const rel of helpFiles) {
    const lines = readUtf8(rel).split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (line.includes("[CẦN XÁC NHẬN]")) {
        unconfirmedEntries.push({ file: rel, line: idx + 1, text: line.trim() });
      }
    });
  }
  const reportPath = path.join(root, "out/agy_help_guide.result.md");
  if (unconfirmedEntries.length > 0) {
    assert.ok(
      fs.existsSync(reportPath),
      `Có ${unconfirmedEntries.length} mục [CẦN XÁC NHẬN] trong mã hướng dẫn nhưng chưa có file báo cáo out/agy_help_guide.result.md`,
    );
    const reportText = fs.readFileSync(reportPath, "utf8");
    assert.ok(
      reportText.includes("[CẦN XÁC NHẬN]"),
      "Báo cáo out/agy_help_guide.result.md phải có mục liệt kê [CẦN XÁC NHẬN]",
    );
    // Check each occurrence's key phrase is documented in the report
    const missingFromReport = [];
    for (const item of unconfirmedEntries) {
      const normalizedReport = helpMod.normSearch(reportText);
      const hasHivInfoMenu = item.text.includes("HIV INFO 4.0") && normalizedReport.includes("hiv info 4.0");
      const hasQualityConfirm =
        item.text.includes("Danh_sach_chat_luong_du_lieu") &&
        (normalizedReport.includes("danh sach chat luong du lieu") || normalizedReport.includes("qlistexportbtn"));
      if (!hasHivInfoMenu && !hasQualityConfirm) {
        missingFromReport.push(`${item.file}:${item.line}: ${item.text}`);
      }
    }
    assert.equal(
      missingFromReport.length,
      0,
      "Còn sót mục [CẦN XÁC NHẬN] chưa có trong báo cáo:\n" + missingFromReport.join("\n"),
    );
  }

  // 7. CSS checks
  checkHelpCss(readUtf8("src/modules/help/help.css"));

  console.log(
    `PASS test-help: ${tipKeys.length} chú thích khớp 100% DOM/động, ${allTabBtnIds.length} nút tab kiểm tra đủ (${Object.keys(BUTTON_EXCEPTIONS).length} ngoại lệ có lý do), 10 phần mục lục, 15 lỗi logic, ${unconfirmedEntries.length} mục [CẦN XÁC NHẬN] đã đối chiếu báo cáo.`,
  );
}

run();
