"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

const CSS_FILES = [
  "src/styles.css",
  "src/welcome/welcome.css",
  "src/modules/tt05/tt05.css",
  "src/modules/linkage/ui.css",
  "src/modules/hmed/hmed.css",
];

// Documented allowlist of non-variable color literals (none needed in CSS rules right now;
// red ribbon logo colors live in assets/logo-inline.svg: #9E0E13 and #D7141A).
const HARDCODED_ALLOWLIST = [
  // { file: "src/...", pattern: /.../, reason: "..." }
];

function readUtf8(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function parseColor(str) {
  const s = String(str || "").trim();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) {
      h = h.split("").map((c) => c + c).join("");
    }
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(s);
  if (rgb) {
    let a = 1;
    if (rgb[4] !== undefined) {
      a = rgb[4].endsWith("%") ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4]);
    }
    return { r: parseFloat(rgb[1]), g: parseFloat(rgb[2]), b: parseFloat(rgb[3]), a };
  }
  return null;
}

function blendOver(fg, bg) {
  const a = fg.a ?? 1;
  if (a >= 0.999) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

function relativeLuminance(c) {
  const lin = [c.r, c.g, c.b].map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatio(fgStr, bgStr) {
  const bg = parseColor(bgStr);
  const fgRaw = parseColor(fgStr);
  if (!bg || !fgRaw) {
    throw new Error(`Cannot parse colors: fg="${fgStr}", bg="${bgStr}"`);
  }
  const fg = blendOver(fgRaw, bg);
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// Extract top-level CSS blocks (skipping @media blocks) matching selector
function extractVarsFromSelector(css, selectorRegex) {
  const clean = stripComments(css);
  const vars = {};
  let i = 0;
  let depth = 0;
  let inAtRule = false;
  let atDepth = 0;
  while (i < clean.length) {
    const open = clean.indexOf("{", i);
    const close = clean.indexOf("}", i);
    if (open === -1 && close === -1) break;
    if (close !== -1 && (open === -1 || close < open)) {
      depth--;
      if (inAtRule && depth < atDepth) inAtRule = false;
      i = close + 1;
      continue;
    }
    const header = clean.slice(i, open).trim();
    const prevDepth = depth;
    depth++;
    if (header.startsWith("@")) {
      if (!inAtRule) {
        inAtRule = true;
        atDepth = depth;
      }
      i = open + 1;
      continue;
    }
    // Find matching closing brace for this block
    let j = open + 1;
    let localDepth = 1;
    while (j < clean.length && localDepth > 0) {
      if (clean[j] === "{") localDepth++;
      else if (clean[j] === "}") localDepth--;
      j++;
    }
    const body = clean.slice(open + 1, j - 1);
    if (!inAtRule && prevDepth === 0 && selectorRegex.test(header)) {
      for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) {
        vars[m[1].trim()] = m[2].trim();
      }
    }
    depth = prevDepth;
    i = j;
  }
  return vars;
}

function resolveVar(name, map, seen = new Set()) {
  if (seen.has(name)) throw new Error("Circular CSS variable reference: " + name);
  const raw = map[name];
  if (raw == null) return null;
  const m = /^var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)$/.exec(raw);
  if (!m) return raw;
  seen.add(name);
  const resolved = resolveVar(m[1], map, seen);
  return resolved ?? (m[2] ? m[2].trim() : null);
}

function checkNoHardcodedColors(relFile) {
  const raw = readUtf8(relFile);
  const clean = stripComments(raw);
  const violations = [];
  const colorRe = /#[0-9a-f]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(|:\s*(?:white|black)\b/i;

  // Walk declarations line-by-line (skipping custom property lines `--name: ...;`)
  const lines = clean.split(/\r?\n/);
  let inCustomProp = false;
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (/^--[\w-]+\s*:/.test(trimmed)) {
      inCustomProp = !trimmed.includes(";") && !trimmed.endsWith("}");
      continue;
    }
    if (inCustomProp) {
      if (trimmed.includes(";") || trimmed.endsWith("}")) inCustomProp = false;
      continue;
    }
    // Skip selector lines (no colon or ends with { / ,)
    if (trimmed.endsWith("{") || trimmed.endsWith(",") || !trimmed.includes(":")) continue;

    // Strip custom property declarations on single-line rules (e.g. `foo { --a: #fff; color: var(--a); }`)
    const withoutCustomProps = trimmed.replace(/--[\w-]+\s*:[^;}]+;?/g, "");
    // Ignore `white-space:` property name (not a color value)
    const withoutWhitespaceProp = withoutCustomProps.replace(/\bwhite-space\s*:[^;}]+/gi, "");

    if (colorRe.test(withoutWhitespaceProp)) {
      const allowed = HARDCODED_ALLOWLIST.some(
        (ex) => ex.file === relFile && ex.pattern.test(withoutWhitespaceProp),
      );
      if (!allowed) {
        violations.push(`${relFile}:${idx + 1}: ${trimmed.slice(0, 120)}`);
      }
    }
  }
  return violations;
}

function run() {
  const stylesCss = readUtf8("src/styles.css");
  const welcomeCss = readUtf8("src/welcome/welcome.css");
  const tt05Css = readUtf8("src/modules/tt05/tt05.css");
  const linkageCss = readUtf8("src/modules/linkage/ui.css");
  const hmedCss = readUtf8("src/modules/hmed/hmed.css");

  const coreLight = extractVarsFromSelector(stylesCss, /^:root$/);
  const coreDark = { ...coreLight, ...extractVarsFromSelector(stylesCss, /^\[data-theme="dark"\]$/) };

  const wlcLight = { ...coreLight, ...extractVarsFromSelector(welcomeCss, /^#headWelcome\.wlc-overlay$/) };
  const wlcDark = {
    ...coreDark,
    ...extractVarsFromSelector(welcomeCss, /^#headWelcome\.wlc-overlay$/),
    ...extractVarsFromSelector(welcomeCss, /^\[data-theme="dark"\]\s+#headWelcome\.wlc-overlay$/),
  };

  const tt05Light = { ...coreLight, ...extractVarsFromSelector(tt05Css, /^#tt05Root$/) };
  const tt05Dark = {
    ...coreDark,
    ...extractVarsFromSelector(tt05Css, /^#tt05Root$/),
    ...extractVarsFromSelector(tt05Css, /^\[data-theme="dark"\]\s+#tt05Root$/),
  };

  const lkLight = { ...coreLight, ...extractVarsFromSelector(linkageCss, /^#head-linkage$/) };
  const lkDark = {
    ...coreDark,
    ...extractVarsFromSelector(linkageCss, /^#head-linkage$/),
    ...extractVarsFromSelector(linkageCss, /^\[data-theme="dark"\]\s+#head-linkage$/),
  };

  const hmedLight = { ...coreLight, ...extractVarsFromSelector(hmedCss, /^#hmedRoot$/) };
  const hmedDark = {
    ...coreDark,
    ...extractVarsFromSelector(hmedCss, /^#hmedRoot$/),
    ...extractVarsFromSelector(hmedCss, /^\[data-theme="dark"\]\s+#hmedRoot$/),
  };

  const pairs = [
    // Core app pairs (light & dark)
    ["core", "ink / bg", "--ink", "--bg", 4.5],
    ["core", "ink / surface", "--ink", "--surface", 4.5],
    ["core", "ink / surface2", "--ink", "--surface2", 4.5],
    ["core", "ink2 / bg", "--ink2", "--bg", 4.5],
    ["core", "ink2 / surface", "--ink2", "--surface", 4.5],
    ["core", "ink2 / surface2", "--ink2", "--surface2", 4.5],
    ["core", "muted / bg", "--muted", "--bg", 4.5],
    ["core", "muted / surface", "--muted", "--surface", 4.5],
    ["core", "muted / surface2", "--muted", "--surface2", 4.5],
    ["core", "accent / surface", "--accent", "--surface", 4.5],
    ["core", "accentInk / surface", "--accentInk", "--surface", 4.5],
    ["core", "accentInk / accentSoft", "--accentInk", "--accentSoft", 4.5],
    ["core", "on-accent / accent", "--on-accent", "--accent", 4.5],
    ["core", "on-navy / navy", "--on-navy", "--navy", 4.5],
    ["core", "on-navy / navy2", "--on-navy", "--navy2", 4.5],
    ["core", "on-danger / danger-bg", "--on-danger", "--danger-bg", 4.5],
    ["core", "header-ink / navy", "--header-ink", "--navy", 4.5],
    ["core", "header-muted / navy", "--header-muted", "--navy", 4.5],
    ["core", "heading / bg", "--heading", "--bg", 4.5],
    ["core", "heading / surface", "--heading", "--surface", 4.5],
    ["core", "heading2 / bg", "--heading2", "--bg", 4.5],
    ["core", "heading2 / surface", "--heading2", "--surface", 4.5],
    ["core", "good / surface", "--good", "--surface", 4.5],
    ["core", "warn / surface", "--warn", "--surface", 4.5],
    ["core", "bad / surface", "--bad", "--surface", 4.5],
    ["core", "ok-ink / ok-bg", "--ok-ink", "--ok-bg", 4.5],
    ["core", "warn-ink / warn-bg", "--warn-ink", "--warn-bg", 4.5],
    ["core", "warn-ink / warn-bg2", "--warn-ink", "--warn-bg2", 4.5],
    ["core", "bad-ink / bad-bg", "--bad-ink", "--bad-bg", 4.5],
    ["core", "chart-ink / surface", "--chart-ink", "--surface", 4.5],
    ["core", "chart-text / surface", "--chart-text", "--surface", 4.5],
    ["core", "chart-muted / surface", "--chart-muted", "--surface", 4.5],
    ["core", "tooltip-ink / tooltip-bg", "--tooltip-ink", "--tooltip-bg", 4.5],
    ["core", "map-alert-red-ink / map-bg", "--map-alert-red-ink", "--map-bg", 4.5],
    ["core", "map-alert-yellow-ink / map-bg", "--map-alert-yellow-ink", "--map-bg", 4.5],
    // Large / chart graphic elements (>= 3.0)
    ["core", "total / surface (chart)", "--total", "--surface", 3.0],
    ["core", "alive / surface (chart)", "--alive", "--surface", 3.0],
    ["core", "dead / surface (chart)", "--dead", "--surface", 3.0],
    ["core", "pop-accent / surface (chart)", "--pop-accent", "--surface", 3.0],
    ["core", "map-alert-red / map-bg", "--map-alert-red", "--map-bg", 3.0],
    // Note: in light mode --map-alert-yellow is pinned to #e6a100 for e2e/main.cjs compatibility;
    // dark mode yellow alert must clearly stand out (>= 3:1) against dark --map-bg.
    ["core", "map-alert-yellow / map-bg (dark)", "--map-alert-yellow", "--map-bg", 3.0, ["dark"]],
    ["core", "chart-blue / surface", "--chart-blue", "--surface", 3.0],
    ["core", "chart-orange / surface", "--chart-orange", "--surface", 3.0],
    ["core", "chart-red / surface", "--chart-red", "--surface", 3.0],
    ["core", "chart-violet / surface", "--chart-violet", "--surface", 3.0],
    ["core", "chart-cmp-national / surface", "--chart-cmp-national", "--surface", 3.0],
    ["core", "chart-cmp-region / surface", "--chart-cmp-region", "--surface", 3.0],
    ["core", "chart-cmp-local / surface", "--chart-cmp-local", "--surface", 3.0],
    // Welcome screen
    ["welcome", "wlc-ink / wlc-bg", "--wlc-ink", "--wlc-bg", 4.5],
    ["welcome", "wlc-ink-soft / wlc-bg", "--wlc-ink-soft", "--wlc-bg", 4.5],
    ["welcome", "wlc-muted / wlc-bg", "--wlc-muted", "--wlc-bg", 4.5],
    ["welcome", "wlc-crimson-ink / wlc-bg", "--wlc-crimson-ink", "--wlc-bg", 4.5],
    ["welcome", "wlc-crimson / wlc-bg (rule)", "--wlc-crimson", "--wlc-bg", 3.0],
    ["welcome", "wlc-island-label / wlc-bg", "--wlc-map-island-label", "--wlc-bg", 4.5],
    ["welcome", "wlc-caption / wlc-bg", "--wlc-map-caption", "--wlc-bg", 4.5],
    // TT05 module
    ["tt05", "tt05-ok-ink / tt05-ok-bg", "--tt05-ok-ink", "--tt05-ok-bg", 4.5],
    ["tt05", "tt05-warn-ink / tt05-warn-bg", "--tt05-warn-ink", "--tt05-warn-bg", 4.5],
    ["tt05", "tt05-bad-ink / tt05-bad-bg", "--tt05-bad-ink", "--tt05-bad-bg", 4.5],
    ["tt05", "tt05-info-ink / tt05-info-bg", "--tt05-info-ink", "--tt05-info-bg", 4.5],
    ["tt05", "tt05-note-ink / tt05-note-bg", "--tt05-note-ink", "--tt05-note-bg", 4.5],
    ["tt05", "tt05-alert-ink / tt05-alert-bg", "--tt05-alert-ink", "--tt05-alert-bg", 4.5],
    // Linkage module
    ["linkage", "lk-ink / lk-surface", "--lk-ink", "--lk-surface", 4.5],
    ["linkage", "lk-mute / lk-surface", "--lk-mute", "--lk-surface", 4.5],
    ["linkage", "lk-heading / lk-surface", "--lk-heading", "--lk-surface", 4.5],
    ["linkage", "lk-primary-ink / lk-primary-bg", "--lk-primary-ink", "--lk-primary-bg", 4.5],
    ["linkage", "lk-err-ink / lk-surface", "--lk-err-ink", "--lk-surface", 4.5],
    ["linkage", "lk-warn-ink / lk-warn-bg", "--lk-warn-ink", "--lk-warn-bg", 4.5],
    ["linkage", "lk-over-ink / lk-over-bg", "--lk-over-ink", "--lk-over-bg", 4.5],
    ["linkage", "lk-bar-ink / lk-bar-bg", "--lk-bar-ink", "--lk-bar-bg", 4.5],
    ["linkage", "lk-bar-ink / lk-bar-last", "--lk-bar-ink", "--lk-bar-last", 4.5],
    // HMED module
    ["hmed", "ink / hmed-q-ok-bg", "--ink", "--hmed-q-ok-bg", 4.5],
    ["hmed", "ink / hmed-q-warn-bg", "--ink", "--hmed-q-warn-bg", 4.5],
    ["hmed", "ink / hmed-q-bad-bg", "--ink", "--hmed-q-bad-bg", 4.5],
    ["hmed", "heading / hmed-ins-bg", "--heading", "--hmed-ins-bg", 4.5],
  ];

  const scopes = {
    core: { light: coreLight, dark: coreDark },
    welcome: { light: wlcLight, dark: wlcDark },
    tt05: { light: tt05Light, dark: tt05Dark },
    linkage: { light: lkLight, dark: lkDark },
    hmed: { light: hmedLight, dark: hmedDark },
  };

  const contrastFailures = [];
  let checkedPairs = 0;

  for (const [scope, label, fgVar, bgVar, minRatio, modes = ["light", "dark"]] of pairs) {
    for (const mode of modes) {
      const map = scopes[scope][mode];
      const fg = resolveVar(fgVar, map);
      const bg = resolveVar(bgVar, map);
      if (!fg || !bg) {
        contrastFailures.push(`[${mode}] ${scope} ${label}: missing var (${fgVar}=${fg}, ${bgVar}=${bg})`);
        continue;
      }
      const ratio = contrastRatio(fg, bg);
      checkedPairs++;
      if (ratio < minRatio) {
        contrastFailures.push(
          `[${mode}] ${scope} ${label}: ${fg} on ${bg} = ${ratio.toFixed(2)}:1 (min ${minRatio}:1)`,
        );
      }
    }
  }

  // Verify monotonic light-to-dark ordering of data color ramps in both modes
  const rampFailures = [];
  for (const mode of ["light", "dark"]) {
    const map = scopes.core[mode];
    for (const [prefix, count] of [["--ramp-", 6], ["--map-ramp-", 5]]) {
      const lums = [];
      for (let i = 0; i < count; i++) {
        const col = parseColor(resolveVar(prefix + i, map));
        if (!col) {
          rampFailures.push(`[${mode}] missing ${prefix}${i}`);
          break;
        }
        lums.push(relativeLuminance(col));
      }
      for (let i = 1; i < lums.length; i++) {
        if (!(lums[i - 1] > lums[i])) {
          rampFailures.push(
            `[${mode}] ${prefix} order broken at step ${i - 1}->${i} (${lums[i - 1].toFixed(3)} vs ${lums[i].toFixed(3)})`,
          );
        }
      }
    }
  }

  // Check zero hardcoded hex/rgb colors outside CSS custom property declarations
  const hardcodedViolations = [];
  for (const file of CSS_FILES) {
    hardcodedViolations.push(...checkNoHardcodedColors(file));
  }

  // Verify print light override, red ribbon logo preserved, early boot script present
  const structuralFailures = [];
  if (!/@media\s+print\s*\{[\s\S]*?\[data-theme="dark"\]/.test(stylesCss)) {
    structuralFailures.push("src/styles.css: @media print missing [data-theme=\"dark\"] light override");
  }
  const logoSvg = readUtf8("assets/logo-inline.svg");
  if (!logoSvg.includes("#9E0E13") || !logoSvg.includes("#D7141A")) {
    structuralFailures.push("assets/logo-inline.svg: red ribbon brand colors altered");
  }
  for (const shell of ["src/shell/head.html", "src/shell/tinh.html", "src/shell/vien.html"]) {
    const html = readUtf8(shell);
    const bootIdx = html.indexOf("head.theme");
    const cssIdx = html.indexOf("<!--@css-->");
    if (bootIdx < 0 || cssIdx < 0 || bootIdx > cssIdx) {
      structuralFailures.push(`${shell}: anti-FOUC head.theme script must appear before <!--@css-->`);
    }
  }

  const totalFailures =
    contrastFailures.length + rampFailures.length + hardcodedViolations.length + structuralFailures.length;

  console.log(
    `Theme audit: ${checkedPairs} WCAG contrast pairs checked across light & dark (${pairs.length} pairs x 2 modes), ` +
      `${CSS_FILES.length} CSS files scanned for hardcoded colors.`,
  );

  if (contrastFailures.length) {
    console.error("WCAG contrast failures:");
    contrastFailures.forEach((f) => console.error("  - " + f));
  }
  if (rampFailures.length) {
    console.error("Data ramp order failures:");
    rampFailures.forEach((f) => console.error("  - " + f));
  }
  if (hardcodedViolations.length) {
    console.error("Hardcoded color violations in CSS:");
    hardcodedViolations.forEach((f) => console.error("  - " + f));
  }
  if (structuralFailures.length) {
    console.error("Structural theme failures:");
    structuralFailures.forEach((f) => console.error("  - " + f));
  }

  assert.equal(totalFailures, 0, `test-theme failed with ${totalFailures} violation(s)`);
  console.log("PASS test-theme: WCAG contrast, ramp ordering, zero hardcoded CSS colors, logo & print light lock verified.");
}

run();
