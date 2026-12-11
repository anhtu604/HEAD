const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { gunzipSync } = require("node:zlib");

const root = join(__dirname, "..");
const payloads = new Set(["pl_xlsx", "pl_chart", "pl_maprows", "pl_geo", "pl_pptx"]);
const vendorPayloads = new Set(["pl_xlsx", "pl_chart", "pl_pptx"]);
const urlPattern = /(?:\b(?:https?|wss?):(?:\\?\/){2}|(?<![\w:/\\])(?:\\?\/){2})(?:\[[a-f\d:.%]+\]|[\p{L}\p{N}_@%\-]+(?:\.[\p{L}\p{N}_@%\-]+)*)(?::\d+)?(?:[/?#][^\s"'<>\\\x60()[\]{},;]*)?/giu;
const apiPattern = /\b(?:fetch\s*\(|XMLHttpRequest\b|WebSocket\b|EventSource\b|sendBeacon\b|importScripts\b|serviceWorker\b|RTCPeerConnection\b|(?:net|http|https)\s*\.\s*request\b)/g;
const licenseUrls = new Set([
  "https://www.chartjs.org",
  "https://github.com/kurkle/color#readme",
  "https://chartjs-plugin-datalabels.netlify.app",
  "http://sheetjs.com",
]);
const namespaces = [
  /^http:\/\/www\.w3\.org\/(?:2000\/svg|XML\/1998\/namespace|2001\/XMLSchema(?:-instance)?|TR\/REC-html40|TR\/css3-text\/|1999\/02\/22-rdf-syntax-ns#|1999\/xlink|1998\/Math\/MathML|2001\/xml-events|2002\/xforms|1999\/xhtml|2003\/g\/data-view#)$/,
  /^http:\/\/(?:schemas|sheetjs)\.openxmlformats\.org\/(?:package|officeDocument|spreadsheetml|drawingml|presentationml|wordprocessingml)\/2006\/[\w/-]+$/,
  /^http:\/\/schemas\.openxmlformats\.org\/markup-compatibility\/2006$/,
  /^http:\/\/schemas\.microsoft\.com\/office\/(?:thememl|spreadsheetml|drawing|powerpoint|mac|excel|2006|2007|2014|2017)\/[\w/-]+$/,
  /^http:\/\/purl\.(?:org\/dc\/(?:elements\/1\.1\/|terms\/|dcmitype\/)|oclc\.org\/ooxml\/(?:spreadsheetml\/main|officeDocument\/relationships\/worksheet))$/,
  /^http:\/\/docs\.oasis-open\.org\/ns\/office\/1\.2\/meta\/(?:pkg#)?$/,
  /^http:\/\/openoffice\.org\/(?:2004\/(?:office|writer|calc)|2005\/report|2009\/table|2010\/draw)$/,
  /^http:\/\/macVmlSchemaUri$/,
];

function isPptxDiagnostic(url, token) {
  if (typeof token !== "string") return false;
  if (url === "https://stuk.github.io/jszip/documentation/howto/read_zip.html") {
    return token === "Can't find end of central directory : is this a zip file ? If it is, see " + url;
  }
  if (url === "https://github.com") {
    return token.includes("should be an object. Ex: ") && token.includes("hyperlink:");
  }
  if (url === "https://gitbrent.github.io/PptxGenJS/docs/api-tables.html") {
    return token.includes("slide.addTable(") && token.endsWith("(" + url + ")");
  }
  if (url === "https://gitbrent.github.io/PptxGenJS/docs/masters.html") {
    return token.includes("object argument requires a ") && token.endsWith("(" + url + ")");
  }
  return false;
}

function failUnless(ok, message, failures) {
  if (!ok) failures.push(message);
}

function scanSource(source, label, { tokenizer, failures, warnings, vendor = false }) {
  const comments = [];
  const literals = [];
  const binaryTokens = new Set();
  if (tokenizer) {
    const stream = tokenizer(source, {
      ecmaVersion: "latest",
      onComment: (block, value, start, end) => comments.push({ block, value, start, end }),
    });
    for (let token = stream.getToken(); token.type.label !== "eof"; token = stream.getToken()) {
      if (token.type.label === "regexp" || token.type.label === "string") literals.push(token);
      if (token.type.label === "string" && token.value.length > 128) {
        const png = /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/;
        const zip = /^UEsDB[A-Za-z0-9+/]+={0,2}$/;
        if (png.test(token.value) || (label === "bien_ban_v29.html/script" && zip.test(token.value))) {
          binaryTokens.add(token);
        }
      }
    }
  }

  const lineAt = (index) => source.slice(0, index).split("\n").length;
  let commentIndex = 0;
  let literalIndex = 0;
  for (const match of source.matchAll(urlPattern)) {
    const [url] = match;
    const index = match.index;
    while (comments[commentIndex]?.end <= index) commentIndex += 1;
    while (literals[literalIndex]?.end <= index) literalIndex += 1;
    const comment = comments[commentIndex];
    const token = literals[literalIndex];
    const inLiteral = index >= token?.start && index < token.end;
    if (inLiteral && (binaryTokens.has(token) || (token.type.label === "regexp" && !/^\w+:/.test(url)))) {
      continue;
    }
    const inComment = index >= comment?.start && index < comment.end;
    if (inComment && !comment.block && index === comment.start && url.startsWith("//")) continue;

    const isLicense = inComment && comment.block && comment.value.startsWith("!") &&
      /(?:copyright|©|\(c\))/i.test(comment.value) && licenseUrls.has(url);
    const isDeadProxy = label === "offline-lock.js" && /^http:\/\/127\.0\.0\.1:9\/?$/.test(url);
    const isNamespace = namespaces.some((pattern) => pattern.test(url));
    // PptxGenJS embeds these URLs in exact diagnostic strings shown to the user.
    const isDiagnostic = label === "dashboard.html/pl_pptx" && inLiteral && isPptxDiagnostic(url, token.value);
    if (!isLicense && !isDeadProxy && !isNamespace && !isDiagnostic) {
      failures.push(label + ":" + lineAt(index) + " URL " + url.slice(0, 160));
    }
  }

  // Remove comments for API and policy checks, preserving offsets and newlines.
  const parts = [];
  let offset = 0;
  for (const comment of comments) {
    parts.push(source.slice(offset, comment.start), source.slice(comment.start, comment.end).replace(/[^\r\n]/g, " "));
    offset = comment.end;
  }
  parts.push(source.slice(offset));
  const code = parts.join("");
  for (const match of code.matchAll(apiPattern)) {
    const target = vendor ? warnings : failures;
    const context = code.slice(Math.max(0, match.index - 35), match.index + match[0].length + 40)
      .replace(/\s+/g, " ").trim();
    target.push(label + ":" + lineAt(match.index) + " API " + match[0] + " [" + context + "]");
  }
  return code;
}

function scanHtml(html, label, options, expectedPayloads = new Set()) {
  const found = new Set();
  const shell = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (_tag, attrs, body) => {
    if (!attrs.trim()) {
      scanSource(body, label + "/script", options);
    } else {
      const match = /^\s*type="application\/octet-stream"\s+id="([^"]+)"\s*$/.exec(attrs);
      const id = match?.[1];
      if (!expectedPayloads.has(id) || found.has(id)) {
        options.failures.push(label + ": unexpected or duplicate script " + attrs);
        return "";
      }
      found.add(id);
      const vendor = vendorPayloads.has(id);
      const decoded = gunzipSync(Buffer.from(body.trim(), "base64"));
      const scanOptions = { ...options, vendor, tokenizer: vendor ? options.tokenizer : null };
      if (id === "pl_geo") {
        // The UTF-8 JSON index ends at LF. The rest is binary coordinate deltas.
        const end = decoded.indexOf(10);
        if (end < 0) throw new Error(label + ": malformed geometry payload");
        const index = decoded.subarray(0, end).toString("utf8");
        JSON.parse(index);
        scanSource(index, label + "/" + id, scanOptions);
      } else {
        scanSource(decoded.toString("utf8"), label + "/" + id, scanOptions);
      }
    }
    return "";
  });
  for (const id of expectedPayloads) {
    failUnless(found.has(id), label + ": missing " + id, options.failures);
  }
  scanSource(shell.replace(/"data:image\/png;base64,[A-Za-z0-9+/]+={0,2}"/g, '"data:image/png;base64,"'),
    label, { ...options, tokenizer: null });
}

function checkOfflinePolicy(main, lock, failures) {
  const checks = [
    [main, /require\("\.\/offline-lock"\)[\s\S]*?installOfflineLock\(\)[\s\S]*?app\.whenReady\(\)/,
      "offline lock installed before app.whenReady()"],
    [main, /\bspellcheck:\s*false\b/, "spellcheck disabled in webPreferences"],
    [main, /\bdevTools:\s*!app\.isPackaged\b/, "DevTools disabled in packaged builds"],
    [main, /\bwebviewTag:\s*false\b/, "webview disabled in webPreferences"],
    [main, /\bnodeIntegration:\s*false\b/, "renderer Node integration disabled"],
    [main, /\bcontextIsolation:\s*true\b/, "context isolation enabled"],
    [main, /\bsandbox:\s*true\b/, "renderer sandbox enabled"],
    [lock, /appendSwitch\("host-resolver-rules",\s*"MAP \* ~NOTFOUND"\)/, "DNS blocked"],
    [lock, /const deadProxy = "http:\/\/127\.0\.0\.1:9"/, "dead proxy address"],
    [lock, /appendSwitch\("proxy-server",\s*deadProxy\)/, "dead proxy enforced"],
    [lock, /appendSwitch\("proxy-bypass-list",\s*"<-loopback>"\)/, "proxy enforced for loopback"],
    [lock, /app\.on\("session-created",\s*lockSession\)/, "all new sessions locked"],
    [lock, /app\.once\("ready",\s*\(\) => lockSession\(session\.defaultSession\)\)/, "default session locked"],
    [lock, /ses\.webRequest\.onBeforeRequest\([\s\S]*?cancel:\s*!allowed/, "requests blocked outside allowlist"],
    [lock, /const allowed = isLocalFile\(url\) \|\| url\?\.protocol === "data:" \|\| url\?\.protocol === "blob:";/,
      "request allowlist limited to local file, data and blob"],
    [lock, /ses\.setPermissionRequestHandler\([^;\n]+=>\s*callback\(false\)\)/, "permission requests denied"],
    [lock, /ses\.setPermissionCheckHandler\(\(\) => false\)/, "permission checks denied"],
    [lock, /ses\.setSpellCheckerEnabled\(false\)/, "session spellcheck disabled"],
    [lock, /ses\.setSpellCheckerDictionaryDownloadURL\(deadProxy\s*\+\s*"\/"\)/, "dictionary download directed to dead proxy"],
  ];
  for (const [code, pattern, label] of checks) {
    failUnless(pattern.test(code), "Offline policy missing: " + label, failures);
  }
}

function checkNoEmbeddedTt05(dashboard, failures) {
  failUnless(!/8\s*tỉnh/i.test(dashboard), 'dashboard.html must not contain "8 tỉnh"', failures);
  failUnless(!/Tổng hợp KVPN/i.test(dashboard), 'dashboard.html must not contain "Tổng hợp KVPN"', failures);
  const blocks = [...dashboard.matchAll(/<!--@module:tt05:start-->([\s\S]*?)<!--@module:tt05:end-->/g)].map((m) => m[1]);
  if (blocks.length) {
    const tt05Block = blocks.join("\n");
    failUnless(!/\bKVPN\b/i.test(tt05Block), 'TT05 module block must not contain "KVPN"', failures);
    failUnless(!/"rows":\[\[/.test(tt05Block), "TT05 module block must not contain embedded data rows", failures);
    failUnless(tt05Block.includes('"rows":[]'), "TT05 module block must initialize with empty DATA.rows", failures);
  }
}

async function offlineCheck(tokenizer = require("acorn").tokenizer, output = join(root, "out"), targetVariants) {
  const { cspMeta } = await import("./build.mjs");
  const list = Array.isArray(targetVariants) && targetVariants.length ? targetVariants : ["HEAD"];
  const rows = [];
  for (const variant of list) {
    const failures = [];
    const warnings = [];
    const options = { tokenizer, failures, warnings };
    const read = (file) => readFileSync(join(output, variant, file), "utf8");
    try {
      const dashboard = read("dashboard.html");
      const minutes = read("bien_ban_v29.html");
      for (const [file, html] of [["dashboard.html", dashboard], ["bien_ban_v29.html", minutes]]) {
        failUnless(html.split(cspMeta).length === 2 && html.indexOf(cspMeta) < html.indexOf("</head>"),
          file + ": missing build CSP in head", failures);
      }
      scanHtml(dashboard, "dashboard.html", options, payloads);
      checkNoEmbeddedTt05(dashboard, failures);
      scanHtml(minutes, "bien_ban_v29.html", options);
      const main = scanSource(read("main.js"), "main.js", options);
      const lock = scanSource(read("offline-lock.js"), "offline-lock.js", options);
      if (variant === "HEAD" || variant === "VIEN") scanSource(read("preload.js"), "preload.js", options);
      checkOfflinePolicy(main, lock, failures);
    } catch (error) {
      failures.push(error.message);
    }
    for (const warning of new Set(warnings)) console.warn(variant + " WARN " + warning);
    for (const failure of new Set(failures)) console.error(variant + " FAIL " + failure);
    rows.push({ Variant: variant, Result: failures.length === 0 ? "PASS" : "FAIL",
      Warnings: new Set(warnings).size });
  }
  console.table(rows);
  return rows.every((row) => row.Result === "PASS");
}

module.exports = { offlineCheck };

if (require.main === module) {
  const args = process.argv.slice(2);
  const targets = args.includes("--all")
    ? ["HEAD", "TINH", "VIEN"]
    : args.length
      ? args.map((a) => a.toUpperCase())
      : ["HEAD"];
  offlineCheck(undefined, undefined, targets).then((passed) => {
    if (!passed) process.exitCode = 1;
  }).catch((error) => {
    console.error("Offline check failed: " + error.message);
    process.exitCode = 1;
  });
}
