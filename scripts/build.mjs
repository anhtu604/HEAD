import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = fileURLToPath(new URL("../", import.meta.url));

const payloadFiles = {
  pl_xlsx: "src/vendor/xlsx.js",
  pl_chart: "src/vendor/chart.js",
  pl_maprows: "src/data/maprows.json",
  pl_geo: "src/data/geo.json",
  pl_pptx: "src/vendor/pptxgen.js",
};

function readText(file) {
  return readFileSync(join(root, file), "utf8");
}

function replaceOnce(source, token, replacement, file) {
  const count = source.split(token).length - 1;
  if (count !== 1) {
    throw new Error(file + ": expected exactly one " + token + ", found " + count);
  }
  return source.replace(token, () => replacement);
}

function inlineTag(tag, content, file, attributes = "") {
  const closing = "</" + tag;
  if (content.toLowerCase().includes(closing)) {
    throw new Error(file + ": inline content contains " + closing);
  }
  return "<" + tag + attributes + ">" + content + "</" + tag + ">";
}

function restoreCssSpelling(css) {
  // Restore the original spellings changed by Prettier. Match comments,
  // strings and unquoted URLs whole so their contents stay intact.
  return css.replace(
    /\/\*[\s\S]*?\*\/|\burl\([^'")]*\)|input\[type="range"\]|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|(?<![\w.#%\\-])-?0(?=\.\d)|;(?=\s*})/gi,
    (token) => {
      if (token === 'input[type="range"]') return "input[type=range]";
      if (token === ";") return "";
      return /^-?0$/.test(token) ? token.slice(0, -1) : token;
    },
  );
}

export function removeFeatureBlocks(source, comments, file, blank = () => "") {
  const starts = [];
  const parts = [];
  let offset = 0;
  let count = 0;
  for (const { text, start, end } of comments) {
    const marker = /^\s*@feature:([^:\s<>]+):(start|end)\s*$/.exec(text);
    if (!marker) continue;
    const [, name, boundary] = marker;
    if (boundary === "start") {
      starts.push({ name, start });
      continue;
    }
    const open = starts.pop();
    if (open?.name !== name) {
      const expected = open ? "; expected @feature:" + open.name + ":end" : "; no open block";
      throw new Error(file + ": unexpected @feature:" + name + ":end" + expected);
    }
    count++;
    if (starts.length === 0) {
      parts.push(source.slice(offset, open.start), blank(source.slice(open.start, end)));
      offset = end;
    }
  }
  if (starts.length > 0) {
    throw new Error(file + ": missing @feature:" + starts.at(-1).name + ":end");
  }
  parts.push(source.slice(offset));
  return { source: parts.join(""), count };
}

export function removeHtmlFeatures(source, file) {
  // Skip script and style bodies, where HTML comment syntax can appear as text.
  const comments = [];
  for (const match of source.matchAll(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>|<!--([\s\S]*?)-->/gi)) {
    if (match[2] !== undefined) {
      comments.push({ text: match[2], start: match.index, end: match.index + match[0].length });
    }
  }
  return removeFeatureBlocks(source, comments, file);
}

export function removeHtmlModules(source, file) {
  // Strip build-injected <!--@module:<id>:start-->...<!--@module:<id>:end--> blocks
  // and any leftover <!--@mod:...--> shell markers.
  const strippedBlocks = source.replace(
    /<!--@module:([^:\s<>]+):start-->[\s\S]*?<!--@module:\1:end-->/g,
    "",
  );
  if (/<!--@module:[^:\s<>]+:(?:start|end)-->/.test(strippedBlocks)) {
    throw new Error(file + ": unbalanced @module start/end comment");
  }
  return strippedBlocks.replace(/<!--@mod:[^>\s]+-->/g, "");
}

function readOptionalModuleFile(file) {
  try {
    return readText(file);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    console.warn("Module file missing (skipped): " + file);
    return null;
  }
}

function loadModuleManifest() {
  const manifestFile = "src/modules/modules.json";
  const raw = readOptionalModuleFile(manifestFile);
  if (raw === null) return [];
  const parsed = JSON.parse(raw);
  const list = Array.isArray(parsed) ? parsed : parsed?.modules;
  if (!Array.isArray(list)) {
    throw new Error(manifestFile + ": expected an array of module definitions");
  }
  return list;
}

function normalizeModMarker(marker) {
  if (typeof marker !== "string" || !marker.trim()) {
    throw new Error("Module html entry missing marker");
  }
  const trimmed = marker.trim();
  return trimmed.startsWith("<!--") ? trimmed : "<!--@mod:" + trimmed + "-->";
}

function applyModulePlaceholders(text, variant, version) {
  return text.replaceAll("__VARIANT__", variant).replaceAll("__VERSION__", version);
}

function wrapModule(id, content) {
  return "<!--@module:" + id + ":start-->" + content + "<!--@module:" + id + ":end-->";
}

function collectModulesForVariant(modules, variant, version) {
  const cssBlocks = [];
  const jsBlocks = [];
  const htmlByMarker = new Map();

  for (const mod of modules) {
    if (!mod || !mod.id) continue;
    if (Array.isArray(mod.variants) && !mod.variants.includes(variant)) continue;

    const cssParts = [];
    for (const cssFile of mod.css || []) {
      const content = readOptionalModuleFile(cssFile);
      if (content === null) continue;
      cssParts.push(applyModulePlaceholders(content, variant, version));
    }
    if (cssParts.length) {
      cssBlocks.push(wrapModule(mod.id, inlineTag("style", cssParts.join("\n"), "module:" + mod.id + ":css")));
    }

    const htmlPerMarker = new Map();
    for (const entry of mod.html || []) {
      const content = readOptionalModuleFile(entry.file);
      if (content === null) continue;
      const token = normalizeModMarker(entry.marker);
      const rendered = applyModulePlaceholders(content, variant, version);
      if (!htmlPerMarker.has(token)) htmlPerMarker.set(token, []);
      htmlPerMarker.get(token).push(rendered);
    }
    for (const [token, parts] of htmlPerMarker.entries()) {
      if (!htmlByMarker.has(token)) htmlByMarker.set(token, []);
      htmlByMarker.get(token).push(wrapModule(mod.id, parts.join("")));
    }

    const jsTags = [];
    for (const jsFile of mod.js || []) {
      const content = readOptionalModuleFile(jsFile);
      if (content === null) continue;
      jsTags.push(inlineTag("script", applyModulePlaceholders(content, variant, version), jsFile));
    }
    if (jsTags.length) {
      jsBlocks.push(wrapModule(mod.id, jsTags.join("")));
    }
  }

  return {
    css: cssBlocks.join(""),
    js: jsBlocks.join(""),
    htmlByMarker,
  };
}

function renderModuleMarkers(source, shellFile, htmlByMarker, original) {
  if (original) {
    return source.replace(/<!--@mod:[^>\s]+-->/g, "");
  }
  const seen = new Set();
  const out = source.replace(/<!--@mod:[^>\s]+-->/g, (marker) => {
    seen.add(marker);
    return (htmlByMarker.get(marker) || []).join("");
  });
  for (const marker of htmlByMarker.keys()) {
    if (!seen.has(marker)) {
      throw new Error(shellFile + ": missing module marker " + marker);
    }
  }
  return out;
}

function renderShell(source, shellFile, replacements) {
  const remaining = new Set(replacements.keys());
  const html = source.replace(/<!--@(?:css|payload:[^>]+|app)-->/g, (marker) => {
    if (!replacements.has(marker)) {
      throw new Error(shellFile + ": unexpected marker " + marker);
    }
    if (!remaining.delete(marker)) {
      throw new Error(shellFile + ": duplicate marker " + marker);
    }
    return replacements.get(marker);
  });
  if (remaining.size > 0) {
    throw new Error(shellFile + ": missing marker(s) " + [...remaining].join(", "));
  }
  return html;
}

const variants = ["HEAD", "TINH", "VIEN"];
const legacyVariants = ["TINH", "VIEN"];
const originalTitle = "HIV Surveillance Dashboard";
const originalVersion = "9.17.1";
const editionLabel = {
  HEAD: "Bản hợp nhất",
  TINH: "Bản TỈNH",
  VIEN: "Bản dành cho VIỆN",
};
const welcomeVariantLabel = {
  HEAD: "4 TUYẾN",
  TINH: "BẢN TỈNH",
  VIEN: "BẢN VIỆN",
};

// default-src closes all resource types without a specific exception.
// script-src permits the inline app and decompressed vendors, plus Blob scripts used locally.
// style-src permits the inline stylesheet, injected styles, and style attributes.
// img-src permits the data favicon and local SVG/PNG images created in memory.
// font-src permits embedded fonts and leaves system fonts available.
// connect-src prevents remote connections. Response(Blob.stream()) reads memory and never fetches.
// worker-src permits the Blob worker used to parse imported data.
// frame-src permits the sibling biên bản on file: even when 'self' does not match file:.
// child-src preserves a fallback for local frames and Blob workers on older browsers.
// base-uri prevents injected <base> from changing relative URLs.
// form-action prevents form submissions. Blob <a download> links save via Chromium's download path.
const policy = [
  "default-src 'none'",
  "script-src 'unsafe-inline' blob:",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "connect-src data: blob:",
  "worker-src blob:",
  "frame-src file:",
  "child-src 'self' blob:",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");
export const cspMeta = '<meta http-equiv="Content-Security-Policy" content="' + policy + '">';

function readOptionalAsset(name, encoding) {
  try {
    return readFileSync(join(root, "assets", name), encoding);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    console.warn("Asset missing: assets/" + name);
    return null;
  }
}

function brandShell(html, file, title, variant, version, branding, logo, favicon) {
  html = replaceOnce(html, "<title>" + originalTitle + " v" + originalVersion + " — " + variant + "</title>",
    "<title>" + title + "</title>", file);
  html = replaceOnce(html, "<h1>Dashboard giám sát HIV</h1>", "<h1>" + branding.appName + "</h1>", file);
  html = replaceOnce(html, ">" + editionLabel[variant] + " · v" + originalVersion + " · ",
    ">" + branding.tagline + " · " + editionLabel[variant] + " · v" + version + " · ", file);
  html = replaceOnce(html, '<div class="logo">HIV</div>', '<div class="logo">' + logo + "</div>", file);
  if (favicon) {
    html = replaceOnce(html, "</head>", '<link rel="icon" href="data:image/png;base64,' +
      favicon.toString("base64") + '"></head>', file);
  }
  return html;
}

function buildWelcomeCss() {
  const file = "src/welcome/welcome.css";
  return inlineTag("style", readText(file), file);
}

function buildTiersBlock() {
  const file = "src/tiers/tiers.json";
  const parsed = JSON.parse(readText(file));
  // Escape '<' so embedded JSON can never close the enclosing script tag.
  // Hydrate <script type="application/json" id="headTiers"> at runtime so the
  // built HTML stays compliant with offline-check.cjs's strict script-tag allowlist.
  const jsonLiteral = JSON.stringify(parsed).replace(/</g, "\\u003c");
  const js =
    '(() => {"use strict";' +
    "const data=" + jsonLiteral + ";" +
    "window.__HEAD_TIERS_DATA__=data;" +
    'if(!document.getElementById("headTiers")){' +
    'const el=document.createElement("script");' +
    'el.type="application/json";' +
    'el.id="headTiers";' +
    "el.textContent=JSON.stringify(data);" +
    "(document.head||document.documentElement).appendChild(el);" +
    "}})();";
  return wrapModule("tiers", inlineTag("script", js, file));
}

function buildWelcomeBlock(welcomeCssTag, welcomeHtmlSource, welcomeJsTag, variant, version, logo) {
  const htmlFile = "src/welcome/welcome.html";
  let html = replaceOnce(welcomeHtmlSource, "__WELCOME_LOGO__", logo ?? "", htmlFile);
  html = replaceOnce(html, "__VERSION__", version, htmlFile);
  html = replaceOnce(html, "__VARIANT_LABEL__", welcomeVariantLabel[variant], htmlFile);
  return "<!--@welcome:start-->" + welcomeCssTag + html + welcomeJsTag + "<!--@welcome:end-->";
}

function buildMinutes() {
  const file = "src/bien_ban_v29.html";
  const start = '<html lang="vi"><meta charset="utf-8">';
  const html = replaceOnce(readText(file), start, '<html lang="vi"><head><meta charset="utf-8">' + cspMeta, file);
  return replaceOnce(html, "</style><header>", "</style></head><header>", file);
}

export function build({ selected = ["HEAD"], brand = "red-ribbon" } = {}) {
  const { version } = JSON.parse(readText("package.json"));
  const branding = JSON.parse(readText("branding.json"));
  const original = brand === "original";
  const htmlFeatureCounts = {};
  const output = original ? "out-verify" : "out";
  const appName = original ? originalTitle : branding.appName;
  const filePrefix = branding.appName.replaceAll(" ", "_");
  const logo = original ? null : (readOptionalAsset("logo-inline.svg", "utf8") ?? branding.appName);
  const favicon = original ? null : readOptionalAsset("icon-64.png");
  const icon = original ? null : readOptionalAsset("icon.png");
  const cssFile = "src/styles.css";
  const appFile = "src/app.js";
  const css = inlineTag("style", restoreCssSpelling(readText(cssFile)), cssFile);
  const welcomeCssTag = original ? null : buildWelcomeCss();
  const welcomeHtmlSource = original ? null : readText("src/welcome/welcome.html");
  const welcomeJsTag = original ? null : inlineTag("script", readText("src/welcome/welcome.js"), "src/welcome/welcome.js");
  const tiersBlock = original ? "" : buildTiersBlock();
  const modules = original ? [] : loadModuleManifest();
  const minutes = buildMinutes();
  let appSource = readText(appFile);
  if (!original) {
    appSource = replaceOnce(appSource, "Nguồn: HIV INFO · " + originalTitle,
      "Nguồn: HIV INFO · " + appName, appFile);
    appSource = replaceOnce(appSource, "Nguồn: HIV INFO, xử lý bằng " + originalTitle,
      "Nguồn: HIV INFO, xử lý bằng " + appName, appFile);
    appSource = replaceOnce(appSource, "HIV_Dashboard_Nhung_Web_", filePrefix + "_Nhung_Web_", appFile);
  }
  const payloads = Object.entries(payloadFiles).map(([id, file]) => {
    const encoded = gzipSync(readFileSync(join(root, file))).toString("base64");
    const tag = inlineTag("script", encoded, file, ' type="application/octet-stream" id="' + id + '"');
    return ["<!--@payload:" + id + "-->", tag];
  });

  for (const variant of selected) {
    const lower = variant.toLowerCase();
    const isUnified = variant === "HEAD";
    const shellFile = "src/shell/" + lower + ".html";
    const mainFile = isUnified ? "electron/main.js" : "electron/main." + lower + ".js";
    const title = isUnified ? appName + " v" + version : appName + " v" + version + " — " + variant;
    let app = replaceOnce(appSource, '"__VARIANT__"', JSON.stringify(variant), appFile);
    app = replaceOnce(app, '"__VERSION__"', JSON.stringify(version), appFile);
    const charset = '<head><meta charset="utf-8">';
    let shell = replaceOnce(readText(shellFile), charset, charset + cspMeta, shellFile);
    if (original) {
      const features = removeHtmlFeatures(shell, shellFile);
      shell = features.source;
      htmlFeatureCounts[variant] = features.count;
    }
    if (!original) shell = brandShell(shell, shellFile, title, variant, version, branding, logo, favicon);
    const welcomeBlock = original
      ? ""
      : buildWelcomeBlock(
          welcomeCssTag,
          welcomeHtmlSource,
          welcomeJsTag,
          variant,
          version,
          logo,
        );
    const modAssets = original
      ? { css: "", js: "", htmlByMarker: new Map() }
      : collectModulesForVariant(modules, variant, version);
    const shellWithMods = renderModuleMarkers(shell, shellFile, modAssets.htmlByMarker, original);
    const html = renderShell(shellWithMods, shellFile, new Map([
      ["<!--@css-->", css + modAssets.css],
      ...payloads,
      ["<!--@app-->", inlineTag("script", app, appFile) + modAssets.js + tiersBlock + welcomeBlock],
    ]));

    let main = replaceOnce(readText(mainFile), '"__WINDOW_TITLE__"', JSON.stringify(title), mainFile);
    if (isUnified || variant === "VIEN") {
      const snapshotName = original ? "HIV_Dashboard_Snapshot.html" : filePrefix + "_Snapshot.html";
      main = replaceOnce(main, '"__SNAPSHOT_NAME__"', JSON.stringify(snapshotName), mainFile);
    }
    const appPackage = {
      name: isUnified ? "head" : "head-" + lower,
      version,
      main: "main.js",
    };
    if (!original) appPackage.productName = branding.productName[variant] || branding.appName;

    const outDir = join(root, output, variant);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "dashboard.html"), html);
    writeFileSync(join(outDir, "main.js"), main);
    writeFileSync(join(outDir, "package.json"), JSON.stringify(appPackage, null, 2) + "\n");
    writeFileSync(join(outDir, "bien_ban_v29.html"), minutes);
    copyFileSync(join(root, "electron", "offline-lock.js"), join(outDir, "offline-lock.js"));
    if (icon) {
      writeFileSync(join(outDir, "icon.png"), icon);
    } else {
      rmSync(join(outDir, "icon.png"), { force: true });
    }
    if (isUnified || variant === "VIEN") {
      copyFileSync(join(root, "electron", "preload.js"), join(outDir, "preload.js"));
    }
    console.log("Built " + output + "/" + variant + "/dashboard.html");
  }
  return htmlFeatureCounts;
}

export function buildFromArgs(args) {
  const original = args.includes("--brand=original");
  let variantFlag = null;
  const positional = [];
  for (const arg of args) {
    if (arg === "--brand=original") continue;
    if (arg.startsWith("--variant=")) {
      variantFlag = arg.slice("--variant=".length).toUpperCase();
    } else {
      positional.push(arg.toUpperCase());
    }
  }
  let selected;
  if (variantFlag) {
    selected = [variantFlag];
  } else if (positional.length) {
    selected = positional;
  } else {
    selected = original ? legacyVariants : ["HEAD"];
  }
  if (positional.length > 1 || (variantFlag && positional.length > 0) ||
      selected.some((variant) => !variants.includes(variant))) {
    throw new Error("Usage: node scripts/build.mjs [head|tinh|vien|--variant=tinh|vien] [--brand=original]");
  }
  return build({ selected, brand: original ? "original" : "red-ribbon" });
}

if (typeof process !== "undefined" && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    buildFromArgs(process.argv.slice(2));
  } catch (error) {
    console.error("Build failed: " + error.message);
    process.exitCode = 1;
  }
}
