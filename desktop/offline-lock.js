const { app, session } = require("electron");
const { appendFileSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");
const { fileURLToPath } = require("node:url");

const deadProxy = "http://127.0.0.1:9";
const configuredSessions = new WeakSet();
let blockedRequests = 0;

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function isLocalFile(url) {
  if (url?.protocol !== "file:" || url.hostname) return false;
  try {
    // A hostless file URL can still encode a Windows UNC path.
    return !/^[/\\]{2}/.test(fileURLToPath(url));
  } catch {
    return false;
  }
}

function auditBlockedRequest(url) {
  blockedRequests += 1;
  const entry = [new Date().toISOString(), url?.protocol || "invalid", url?.host || "-"];
  try {
    const userData = app.getPath("userData");
    mkdirSync(userData, { recursive: true });
    appendFileSync(join(userData, "offline-audit.log"), entry.join(" ") + "\n");
  } catch {
    console.error("Offline audit: could not write to offline-audit.log");
  }
}

function lockSession(ses) {
  if (configuredSessions.has(ses)) return;
  ses.webRequest.onBeforeRequest((details, callback) => {
    const url = parseUrl(details.url);
    const allowed = isLocalFile(url) || url?.protocol === "data:" || url?.protocol === "blob:";
    if (!allowed) auditBlockedRequest(url);
    callback({ cancel: !allowed });
  });
  ses.setSpellCheckerEnabled(false);
  ses.setSpellCheckerDictionaryDownloadURL(deadProxy + "/");
  ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.setDevicePermissionHandler(() => false);
  configuredSessions.add(ses);
}

function blockNavigation(event, url) {
  if (!isLocalFile(parseUrl(event.url ?? url))) event.preventDefault();
}

function installOfflineLock() {
  for (const flag of [
    "disable-background-networking",
    "disable-component-update",
    "disable-domain-reliability",
    "disable-sync",
    "no-pings",
    "dns-prefetch-disable",
    "disable-quic",
    "disable-breakpad",
  ]) {
    app.commandLine.appendSwitch(flag);
  }
  app.commandLine.appendSwitch(
    "disable-features",
    "AutofillServerCommunication,OptimizationHints,MediaRouter,SpareRendererForSitePerProcess",
  );
  app.commandLine.appendSwitch("host-resolver-rules", "MAP * ~NOTFOUND");
  app.commandLine.appendSwitch("proxy-server", deadProxy);
  app.commandLine.appendSwitch("proxy-bypass-list", "<-loopback>");
  app.commandLine.appendSwitch("force-webrtc-ip-handling-policy", "disable_non_proxied_udp");

  app.on("session-created", lockSession);
  app.once("ready", () => lockSession(session.defaultSession));
  app.on("web-contents-created", (_event, contents) => {
    contents.on("will-attach-webview", (event) => event.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
    contents.on("will-navigate", blockNavigation);
    contents.on("will-frame-navigate", blockNavigation);
    contents.on("will-redirect", blockNavigation);
  });
  app.on("quit", () => {
    if (process.env.HIV_OFFLINE_AUDIT === "1") {
      console.log("HIV_OFFLINE_AUDIT blocked_requests=" + blockedRequests);
    }
  });
}

module.exports = { installOfflineLock };
