(() => {
  "use strict";

  const overlay = document.getElementById("headWelcome");
  if (!overlay) return;

  const canvas = document.getElementById("wlcMapCanvas");
  const startBtn = document.getElementById("wlcStartBtn");
  const skipBtn = document.getElementById("wlcSkipBtn");
  const fileInput = document.getElementById("file");
  const pickBtn = document.getElementById("pickBtn");

  const tierCardsWrap = document.getElementById("wlcTierCards");
  const tierButtons = tierCardsWrap
    ? Array.from(tierCardsWrap.querySelectorAll("[data-tier]"))
    : [];
  const areaHint = document.getElementById("wlcAreaHint");
  const areaFields = document.getElementById("wlcAreaFields");
  const provinceField = document.getElementById("wlcProvinceField");
  const provinceSelect = document.getElementById("wlcProvinceSelect");
  const communeField = document.getElementById("wlcCommuneField");
  const communeSelect = document.getElementById("wlcCommuneSelect");
  const instituteField = document.getElementById("wlcInstituteField");
  const instituteSelect = document.getElementById("wlcInstituteSelect");
  const instituteBasis = document.getElementById("wlcInstituteBasis");
  const nationalField = document.getElementById("wlcNationalField");
  const scopeNote = document.getElementById("wlcScopeNote");

  const LON0 = 101.9;
  const LON1 = 117.7;
  const LAT0 = 6.7;
  const LAT1 = 23.6;
  const K = Math.cos((15.5 * Math.PI) / 180);
  const MAP_FONT = 'Aptos, "Segoe UI", Roboto, Arial, sans-serif';

  const viCollator = new Intl.Collator("vi", {
    numeric: true,
    sensitivity: "base",
  });

  let closing = false;
  let geoState = null;
  let resizeRaf = 0;
  let lastEmittedKey = "";

  const uiState = {
    tierId: null,
    provinceCode: "",
    communeCode: "",
    instituteId: "",
  };

  document.body.classList.add("wlc-lock");

  function fmtViInt(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  function deepFreeze(obj) {
    if (!obj || typeof obj !== "object" || Object.isFrozen(obj)) return obj;
    Object.freeze(obj);
    for (const key of Object.keys(obj)) {
      deepFreeze(obj[key]);
    }
    return obj;
  }

  function cloneJson(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function readTiersConfig() {
    const scriptEl = document.getElementById("headTiers");
    if (scriptEl && scriptEl.textContent.trim()) {
      try {
        return JSON.parse(scriptEl.textContent);
      } catch (_err) {
        // Fallback to window payload below
      }
    }
    if (window.__HEAD_TIERS_DATA__) {
      return window.__HEAD_TIERS_DATA__;
    }
    return null;
  }

  const tiersData = readTiersConfig();

  function getInstituteById(id) {
    if (!id || !tiersData || !tiersData.institutes || !Array.isArray(tiersData.institutes.list)) {
      return null;
    }
    return tiersData.institutes.list.find((item) => item.id === id) || null;
  }

  function getProvinceByCode(code) {
    if (!code || !geoState) return null;
    return geoState.provinceByCode.get(code) || null;
  }

  function getCommuneByCode(prov, code) {
    if (!prov || !code) return null;
    return prov.communeByCode.get(code) || null;
  }

  function ensureHeaderControls() {
    const actions = document.querySelector(".hdrActions");
    if (!actions) return { badge: null, label: null, changeBtn: null };

    let badge = document.getElementById("headTierBadge");
    let label = document.getElementById("headTierLabel");
    if (!badge) {
      badge = document.createElement("div");
      badge.id = "headTierBadge";
      badge.className = "wlc-tier-badge";
      badge.hidden = true;

      const dot = document.createElement("span");
      dot.className = "wlc-tier-dot";
      dot.setAttribute("aria-hidden", "true");

      label = document.createElement("span");
      label.id = "headTierLabel";
      label.className = "wlc-tier-label";

      badge.appendChild(dot);
      badge.appendChild(label);
      const themeSw = document.getElementById("headThemeSwitch");
      if (themeSw && themeSw.parentElement === actions) {
        actions.insertBefore(badge, themeSw);
      } else {
        actions.appendChild(badge);
      }
    }

    let changeBtn = document.getElementById("wlcChangeTierBtn");
    if (!changeBtn) {
      changeBtn = document.createElement("button");
      changeBtn.type = "button";
      changeBtn.id = "wlcChangeTierBtn";
      changeBtn.className = "btn ghost wlc-reopen";
      changeBtn.textContent = "Đổi tuyến";
      changeBtn.addEventListener("click", openWelcome);
      const themeSw = document.getElementById("headThemeSwitch");
      if (themeSw && themeSw.parentElement === actions) {
        actions.insertBefore(changeBtn, themeSw);
      } else {
        actions.appendChild(changeBtn);
      }
    }

    return { badge, label, changeBtn };
  }

  function formatHeaderTierText(selection) {
    if (!selection) return "";
    const { id, area, config } = selection;
    const prefix = (config && config.shortLabel) || id;
    if (id === "XA" && area.communeName && area.provinceName) {
      return prefix + " · " + area.communeName + ", " + area.provinceName;
    }
    if (id === "TINH" && area.provinceName) {
      return prefix + " · " + area.provinceName;
    }
    if (id === "VIEN") {
      const inst = getInstituteById(area.institute);
      return prefix + " · " + (inst ? inst.shortName || inst.name : area.institute);
    }
    if (id === "TW") {
      return prefix + " · Toàn quốc";
    }
    return prefix;
  }

  function updateHeaderTierDisplay(selection) {
    const { badge, label, changeBtn } = ensureHeaderControls();
    if (!badge || !label) return;
    if (!selection) {
      badge.hidden = true;
      if (changeBtn) changeBtn.textContent = "Chọn tuyến";
      return;
    }
    const text = formatHeaderTierText(selection);
    label.textContent = text;
    badge.title = text;
    badge.hidden = false;
    if (changeBtn) changeBtn.textContent = "Đổi tuyến";
  }

  function applyTabVisibility(allowedTabs) {
    if (!Array.isArray(allowedTabs)) return;
    const allow = new Set(allowedTabs);
    const tabButtons = document.querySelectorAll("#tabs [data-tab]");
    let activeHidden = false;
    let firstVisible = null;

    tabButtons.forEach((btn) => {
      const tabId = btn.getAttribute("data-tab");
      if (!tabId) return;
      const visible = allow.has(tabId);
      btn.hidden = !visible;
      btn.classList.toggle("tier-hidden", !visible);
      if (visible && !firstVisible) firstVisible = btn;
      if (!visible && btn.classList.contains("active")) activeHidden = true;
    });

    if (activeHidden && firstVisible) {
      firstVisible.click();
    }
  }

  async function loadSavedPreference() {
    try {
      const api = window.dashboardAPI;
      if (!api || typeof api.getPreference !== "function") return null;
      return await Promise.resolve(api.getPreference("tierSelection"));
    } catch (_err) {
      return null;
    }
  }

  function savePreference(selection) {
    try {
      const api = window.dashboardAPI;
      if (!api || typeof api.setPreference !== "function") return;
      const payload = {
        id: selection.id,
        area: {
          provinceCode: selection.area.provinceCode,
          provinceName: selection.area.provinceName,
          communeCode: selection.area.communeCode,
          communeName: selection.area.communeName,
          institute: selection.area.institute,
        },
      };
      Promise.resolve(api.setPreference("tierSelection", payload)).catch(() => {});
    } catch (_err) {
      // Ignore preference storage errors
    }
  }

  function buildSelectionObject() {
    if (!uiState.tierId || !tiersData || !tiersData.tiers) return null;
    const tierCfg = tiersData.tiers[uiState.tierId];
    if (!tierCfg) return null;

    const area = {
      provinceCode: null,
      provinceName: null,
      communeCode: null,
      communeName: null,
      institute: null,
    };

    if (uiState.tierId === "XA") {
      const prov = getProvinceByCode(uiState.provinceCode);
      const comm = getCommuneByCode(prov, uiState.communeCode);
      if (!prov || !comm) return null;
      area.provinceCode = prov.code;
      area.provinceName = prov.name;
      area.communeCode = comm.code;
      area.communeName = comm.name;
    } else if (uiState.tierId === "TINH") {
      const prov = getProvinceByCode(uiState.provinceCode);
      if (!prov) return null;
      area.provinceCode = prov.code;
      area.provinceName = prov.name;
    } else if (uiState.tierId === "VIEN") {
      const inst = getInstituteById(uiState.instituteId);
      if (!inst) return null;
      area.institute = inst.id;
    } else if (uiState.tierId === "TW") {
      // National scope requires no area code
    } else {
      return null;
    }

    const configCopy = cloneJson(tierCfg);
    if (uiState.tierId === "VIEN") {
      const inst = getInstituteById(uiState.instituteId);
      if (inst) configCopy.selectedInstitute = cloneJson(inst);
    }

    return deepFreeze({
      id: uiState.tierId,
      area,
      config: configCopy,
    });
  }

  function applyCurrentSelection({ persist = true } = {}) {
    const selection = buildSelectionObject();
    if (startBtn) {
      startBtn.disabled = !selection;
    }
    updateScopeNote(selection);
    if (!selection) {
      drawMap();
      return null;
    }

    const selKey = [
      selection.id,
      selection.area.provinceCode || "",
      selection.area.communeCode || "",
      selection.area.institute || "",
    ].join("|");

    window.HEADTier = selection;
    applyTabVisibility(selection.config.tabs);
    updateHeaderTierDisplay(selection);
    if (persist) savePreference(selection);
    if (selKey !== lastEmittedKey) {
      lastEmittedKey = selKey;
      document.dispatchEvent(
        new CustomEvent("head:tier-selected", {
          detail: selection,
          bubbles: false,
        }),
      );
    }
    drawMap();
    return selection;
  }

  function updateScopeNote(selection) {
    if (!scopeNote) return;
    if (!uiState.tierId || !tiersData || !tiersData.tiers || !tiersData.tiers[uiState.tierId]) {
      scopeNote.textContent = "";
      return;
    }
    const cfg = tiersData.tiers[uiState.tierId];
    const parts = [cfg.tabs.length + " tab"];
    if (!cfg.allowIdentifiedExports) {
      parts.push("Chỉ số tổng hợp (không xuất định danh)");
    } else {
      parts.push(cfg.scope.compareUnitLabel);
    }
    if (selection && selection.id === "VIEN") {
      const inst = getInstituteById(selection.area.institute);
      if (inst) parts.unshift(inst.provinces.length + " tỉnh/TP");
    }
    scopeNote.textContent = parts.join(" · ");
  }

  function populateInstitutes() {
    if (!instituteSelect || !tiersData || !tiersData.institutes) return;
    instituteSelect.innerHTML = "";
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "— Chọn Viện khu vực —";
    instituteSelect.appendChild(placeholder);

    for (const inst of tiersData.institutes.list || []) {
      const opt = document.createElement("option");
      opt.value = inst.id;
      opt.textContent =
        inst.name + " (" + inst.provinces.length + " tỉnh/TP · " + inst.regionLabel + ")";
      instituteSelect.appendChild(opt);
    }
    if (instituteBasis) {
      const lb = tiersData.institutes.legalBasis;
      instituteBasis.textContent =
        lb && lb.number && lb.dateVi
          ? "Theo QĐ " + lb.number + " ngày " + lb.dateVi
          : "Theo QĐ 1108/QĐ-BYT ngày 21/4/2026";
    }
  }

  function populateProvinces() {
    if (!provinceSelect || !geoState) return;
    const prev = uiState.provinceCode;
    provinceSelect.innerHTML = "";
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "— Chọn tỉnh/thành phố —";
    provinceSelect.appendChild(placeholder);

    for (const prov of geoState.provincesSorted) {
      const opt = document.createElement("option");
      opt.value = prov.code;
      opt.textContent = prov.name + " (" + prov.communes.length + " xã/phường)";
      provinceSelect.appendChild(opt);
    }

    if (prev && geoState.provinceByCode.has(prev)) {
      provinceSelect.value = prev;
    }
  }

  function populateCommunes(provinceCode) {
    if (!communeSelect) return;
    communeSelect.innerHTML = "";
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = provinceCode ? "— Chọn xã/phường —" : "— Chọn tỉnh trước —";
    communeSelect.appendChild(placeholder);

    const prov = getProvinceByCode(provinceCode);
    if (!prov) {
      communeSelect.disabled = true;
      return;
    }

    for (const comm of prov.communesSorted) {
      const opt = document.createElement("option");
      opt.value = comm.code;
      opt.textContent = comm.name;
      communeSelect.appendChild(opt);
    }
    communeSelect.disabled = false;
    if (uiState.communeCode && prov.communeByCode.has(uiState.communeCode)) {
      communeSelect.value = uiState.communeCode;
    }
  }

  function syncTierCardsAndAreaUi() {
    const id = uiState.tierId;
    for (const btn of tierButtons) {
      const active = btn.getAttribute("data-tier") === id;
      btn.classList.toggle("is-selected", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }

    if (!id) {
      if (areaHint) areaHint.hidden = false;
      if (areaFields) areaFields.hidden = true;
      return;
    }

    if (areaHint) areaHint.hidden = true;
    if (areaFields) {
      areaFields.hidden = false;
      areaFields.classList.toggle("is-single", id !== "XA");
    }
    if (provinceField) provinceField.hidden = id !== "XA" && id !== "TINH";
    if (communeField) communeField.hidden = id !== "XA";
    if (instituteField) instituteField.hidden = id !== "VIEN";
    if (nationalField) nationalField.hidden = id !== "TW";

    if (id === "XA") {
      populateCommunes(uiState.provinceCode);
    }
  }

  function selectTier(tierId, { persist = true } = {}) {
    if (!tiersData || !tiersData.tiers || !tiersData.tiers[tierId]) return;
    uiState.tierId = tierId;
    if (tierId !== "XA") uiState.communeCode = "";
    if (tierId !== "XA" && tierId !== "TINH") uiState.provinceCode = "";
    if (tierId !== "VIEN") uiState.instituteId = "";
    if (provinceSelect) provinceSelect.value = uiState.provinceCode;
    if (communeSelect) communeSelect.value = uiState.communeCode;
    if (instituteSelect) instituteSelect.value = uiState.instituteId;

    syncTierCardsAndAreaUi();
    applyCurrentSelection({ persist });
  }

  for (const btn of tierButtons) {
    btn.addEventListener("click", () => {
      const tierId = btn.getAttribute("data-tier");
      selectTier(tierId);
    });
  }

  if (provinceSelect) {
    provinceSelect.addEventListener("change", () => {
      uiState.provinceCode = provinceSelect.value;
      uiState.communeCode = "";
      if (uiState.tierId === "XA") {
        populateCommunes(uiState.provinceCode);
      }
      applyCurrentSelection();
    });
  }

  if (communeSelect) {
    communeSelect.addEventListener("change", () => {
      uiState.communeCode = communeSelect.value;
      applyCurrentSelection();
    });
  }

  if (instituteSelect) {
    instituteSelect.addEventListener("change", () => {
      uiState.instituteId = instituteSelect.value;
      applyCurrentSelection();
    });
  }

  function closeWelcome() {
    if (overlay.hidden || closing) return;
    closing = true;
    overlay.classList.add("is-leaving");
    updateHeaderTierDisplay(window.HEADTier || null);
    window.setTimeout(() => {
      overlay.hidden = true;
      overlay.classList.remove("is-leaving");
      document.body.classList.remove("wlc-lock");
      closing = false;
    }, 300);
  }

  function openWelcome() {
    closing = false;
    overlay.classList.remove("is-leaving");
    overlay.hidden = false;
    document.body.classList.add("wlc-lock");
    window.requestAnimationFrame(drawMap);
  }

  if (startBtn && pickBtn) {
    startBtn.addEventListener("click", () => {
      const selection = buildSelectionObject();
      if (!selection) return;
      applyCurrentSelection({ persist: true });
      pickBtn.click();
    });
  }

  if (skipBtn) {
    skipBtn.addEventListener("click", () => {
      if (buildSelectionObject()) {
        applyCurrentSelection({ persist: true });
      }
      closeWelcome();
    });
  }

  if (fileInput) {
    fileInput.addEventListener("change", (ev) => {
      const files = ev.target && ev.target.files;
      if (files && files.length > 0) {
        closeWelcome();
      }
    });
  }

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !overlay.hidden && !closing) {
      closeWelcome();
    }
  });

  function updateBbox(bbox, lon, lat) {
    if (lon < bbox[0]) bbox[0] = lon;
    if (lat < bbox[1]) bbox[1] = lat;
    if (lon > bbox[2]) bbox[2] = lon;
    if (lat > bbox[3]) bbox[3] = lat;
  }

  async function decodeGeoPayload() {
    const el = document.getElementById("pl_geo");
    if (!el || typeof DecompressionStream === "undefined") return null;

    const raw = atob(el.textContent.trim());
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);

    const buf = await new Response(
      new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).arrayBuffer();
    const data = new Uint8Array(buf);

    const lf = data.indexOf(10);
    if (lf < 0) return null;
    const header = JSON.parse(new TextDecoder().decode(data.subarray(0, lf)));
    const q = header.q;
    let pos = lf + 1;

    const rd = () => {
      let c = 0;
      let m = 1;
      let d = 0;
      do {
        d = data[pos++];
        c += (d & 127) * m;
        m *= 128;
      } while (d & 128);
      return c % 2 ? -(c + 1) / 2 : c / 2;
    };

    const rings = [];
    const provinces = [];
    const provinceByCode = new Map();
    let nComm = 0;
    const nProv = header.p.length;

    for (let pi = 0; pi < nProv; pi++) {
      const pEntry = header.p[pi];
      const provCode = String(pEntry[0]);
      const provName = String(pEntry[1]);
      const commsRaw = pEntry[2];
      nComm += commsRaw.length;

      const provRingStart = rings.length;
      const provBbox = [Infinity, Infinity, -Infinity, -Infinity];
      const communes = [];
      const communeByCode = new Map();

      for (let ci = 0; ci < commsRaw.length; ci++) {
        const cEntry = commsRaw[ci];
        const commCode = String(cEntry[0]);
        const commName = String(cEntry[1]);
        const commShort = String(cEntry[2] || commName);
        const polys = cEntry[3];

        const commRingStart = rings.length;
        const commBbox = [Infinity, Infinity, -Infinity, -Infinity];

        for (let ki = 0; ki < polys.length; ki++) {
          const poly = polys[ki];
          for (let ri = 0; ri < poly.length; ri++) {
            const count = poly[ri];
            const pts = new Float32Array(count * 2);
            let fx = 0;
            let fz = 0;
            for (let vi = 0; vi < count; vi++) {
              fx += rd();
              fz += rd();
              const lon = fx / q;
              const lat = fz / q;
              pts[vi * 2] = lon;
              pts[vi * 2 + 1] = lat;
              updateBbox(commBbox, lon, lat);
              updateBbox(provBbox, lon, lat);
            }
            if (count >= 3) rings.push(pts);
          }
        }

        const commObj = {
          code: commCode,
          name: commName,
          shortName: commShort,
          ringStart: commRingStart,
          ringEnd: rings.length,
          bbox: commBbox,
        };
        communes.push(commObj);
        communeByCode.set(commCode, commObj);
      }

      const communesSorted = communes.slice().sort((a, b) => viCollator.compare(a.name, b.name));
      const cLons = [];
      const cLats = [];
      for (let ci = 0; ci < communes.length; ci++) {
        const bb = communes[ci].bbox;
        if (Number.isFinite(bb[0])) {
          cLons.push((bb[0] + bb[2]) / 2);
          cLats.push((bb[1] + bb[3]) / 2);
        }
      }
      cLons.sort((a, b) => a - b);
      cLats.sort((a, b) => a - b);
      const mid = Math.floor(cLons.length / 2);
      const anchor = cLons.length
        ? [cLons[mid], cLats[mid]]
        : [(provBbox[0] + provBbox[2]) / 2, (provBbox[1] + provBbox[3]) / 2];

      const provObj = {
        code: provCode,
        name: provName,
        communes,
        communesSorted,
        communeByCode,
        ringStart: provRingStart,
        ringEnd: rings.length,
        bbox: provBbox,
        anchor,
      };
      provinces.push(provObj);
      provinceByCode.set(provCode, provObj);
    }

    const provincesSorted = provinces.slice().sort((a, b) => viCollator.compare(a.name, b.name));
    return { rings, nProv, nComm, provinces, provincesSorted, provinceByCode };
  }

  function traceRingRange(ctx, rings, start, end, projX, projY) {
    for (let i = start; i < end; i++) {
      const pts = rings[i];
      ctx.moveTo(projX(pts[0]), projY(pts[1]));
      for (let j = 2; j < pts.length; j += 2) {
        ctx.lineTo(projX(pts[j]), projY(pts[j + 1]));
      }
      ctx.closePath();
    }
  }

  function readMapTheme() {
    const cs = getComputedStyle(overlay);
    const v = (name, fb) => cs.getPropertyValue(name).trim() || fb;
    return {
      crimson: v("--wlc-crimson", "#d7141a"),
      mapFill: v("--wlc-map-fill", "rgba(232, 226, 212, 0.11)"),
      mapFillDim: v("--wlc-map-fill-dim", "rgba(232, 226, 212, 0.075)"),
      mapStroke: v("--wlc-map-stroke", "rgba(232, 226, 212, 0.52)"),
      mapStrokeDim: v("--wlc-map-stroke-dim", "rgba(232, 226, 212, 0.36)"),
      hiFill: v("--wlc-map-hi-fill", "rgba(215, 20, 26, 0.18)"),
      hiProv: v("--wlc-map-hi-prov", "rgba(215, 20, 26, 0.26)"),
      hiSoft: v("--wlc-map-hi-soft", "rgba(215, 20, 26, 0.12)"),
      hiComm: v("--wlc-map-hi-comm", "rgba(215, 20, 26, 0.65)"),
      hiStrokeSoft: v("--wlc-map-hi-stroke-soft", "rgba(215, 20, 26, 0.65)"),
      twStroke: v("--wlc-map-tw-stroke", "rgba(215, 20, 26, 0.48)"),
      tickHi: v("--wlc-map-tick-hi", "rgba(232, 226, 212, 0.52)"),
      tickLo: v("--wlc-map-tick-lo", "rgba(232, 226, 212, 0.26)"),
      label: v("--wlc-map-label", "rgba(232, 226, 212, 0.76)"),
      islandLine: v("--wlc-map-island-line", "rgba(232, 226, 212, 0.48)"),
      islandLabel: v("--wlc-map-island-label", "#ece6d9"),
      caption: v("--wlc-map-caption", "#b8b1a2"),
      captionHi: v("--wlc-map-caption-hi", "#ece6d9"),
      calloutBg: v("--wlc-callout-bg", "rgba(9, 27, 46, 0.92)"),
      calloutBorder: v("--wlc-callout-border", "rgba(215, 20, 26, 0.8)"),
      calloutInk: v("--wlc-callout-ink", "#ece6d9"),
    };
  }

  function drawCallout(ctx, anchorX, anchorY, text, W, H, OX, OY, mw, ty, u, mapFont, mt) {
    const fontPx = Math.max(12, Math.min(13.5, 12 * u));
    ctx.font = "600 " + fontPx.toFixed(1) + "px " + mapFont;
    const textW = ctx.measureText(text).width;
    const padX = 7;
    const boxW = textW + padX * 2;
    const boxH = fontPx + 8;

    // Place callout to the right unless near eastern edge / islands
    const placeLeft = anchorX + 26 + boxW > W - 8;
    let bx = placeLeft ? anchorX - 24 - boxW : anchorX + 24;
    bx = Math.max(OX + 4, Math.min(W - boxW - 6, bx));
    let by = anchorY - boxH / 2 - 8 * u;
    by = Math.max(OY + 4, Math.min(ty - boxH - 8, by));

    const connectX = placeLeft ? bx + boxW : bx;
    const connectY = by + boxH / 2;

    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY);
    ctx.lineTo(connectX, connectY);
    ctx.strokeStyle = mt.calloutBorder;
    ctx.lineWidth = 0.85;
    ctx.stroke();

    ctx.fillStyle = mt.calloutBg;
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeStyle = mt.calloutBorder;
    ctx.lineWidth = 0.85;
    ctx.strokeRect(bx, by, boxW, boxH);

    ctx.fillStyle = mt.calloutInk;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(text, bx + padX, by + boxH / 2 + 0.5);
  }

  function drawMap() {
    if (!canvas || overlay.hidden) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;

    const mt = readMapTheme();
    const dpr = window.devicePixelRatio || 1;
    const W = rect.width;
    const H = rect.height;
    const targetW = Math.round(W * dpr);
    const targetH = Math.round(H * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const padL = Math.max(54, Math.min(76, W * 0.09));
    const padR = Math.max(10, Math.min(24, W * 0.02));
    const padT = Math.max(6, Math.min(20, H * 0.02));
    const padB = Math.max(66, Math.min(86, H * 0.105));

    const availW = Math.max(10, W - padL - padR);
    const availH = Math.max(10, H - padT - padB);
    const sx = availW / ((LON1 - LON0) * K);
    const sy = availH / (LAT1 - LAT0);
    const S = Math.min(sx, sy);
    const mw = (LON1 - LON0) * K * S;
    const mh = (LAT1 - LAT0) * S;
    const OX = padL + (availW - mw) / 2;
    const OY = padT + (availH - mh) / 2;
    const u = S / 43.2;

    const projX = (lon) => OX + (lon - LON0) * K * S;
    const projY = (lat) => OY + (LAT1 - lat) * S;

    const selectedProv = getProvinceByCode(uiState.provinceCode);
    const selectedComm = getCommuneByCode(selectedProv, uiState.communeCode);
    const selectedInst = uiState.tierId === "VIEN" ? getInstituteById(uiState.instituteId) : null;
    const hasHighlight = Boolean(selectedProv || selectedInst || uiState.tierId === "TW");

    // Base Vietnam administrative polygons
    if (geoState && geoState.rings.length > 0) {
      ctx.beginPath();
      traceRingRange(ctx, geoState.rings, 0, geoState.rings.length, projX, projY);
      ctx.fillStyle = hasHighlight ? mt.mapFillDim : mt.mapFill;
      ctx.fill();
      ctx.strokeStyle = hasHighlight ? mt.mapStrokeDim : mt.mapStroke;
      ctx.lineWidth = Math.max(0.35, 0.42 * u);
      ctx.lineJoin = "round";
      ctx.stroke();

      // Highlight selected Institute (all assigned provinces)
      if (selectedInst) {
        ctx.beginPath();
        const instLons = [];
        const instLats = [];
        for (const pMeta of selectedInst.provinces || []) {
          const pObj = getProvinceByCode(pMeta.code);
          if (!pObj) continue;
          traceRingRange(ctx, geoState.rings, pObj.ringStart, pObj.ringEnd, projX, projY);
          if (pObj.anchor && Number.isFinite(pObj.anchor[0])) {
            instLons.push(pObj.anchor[0]);
            instLats.push(pObj.anchor[1]);
          }
        }
        ctx.fillStyle = mt.hiFill;
        ctx.fill();
        ctx.strokeStyle = mt.crimson;
        ctx.lineWidth = Math.max(0.7, 0.78 * u);
        ctx.lineJoin = "round";
        ctx.stroke();

        if (instLons.length > 0) {
          instLons.sort((a, b) => a - b);
          instLats.sort((a, b) => a - b);
          const mid = Math.floor(instLons.length / 2);
          const cx = projX(instLons[mid]);
          const cy = projY(instLats[mid]);
          const tag =
            (selectedInst.shortName || selectedInst.name).toUpperCase() +
            " · " +
            selectedInst.provinces.length +
            " TỈNH/TP";
          drawCallout(ctx, cx, cy, tag, W, H, OX, OY, mw, OY + mh + Math.max(8, 13 * u), u, MAP_FONT, mt);
        }
      }

      // Highlight selected Province (TINH or parent province of XA)
      if (selectedProv) {
        ctx.beginPath();
        traceRingRange(ctx, geoState.rings, selectedProv.ringStart, selectedProv.ringEnd, projX, projY);
        ctx.fillStyle = selectedComm ? mt.hiSoft : mt.hiProv;
        ctx.fill();
        ctx.strokeStyle = selectedComm ? mt.hiStrokeSoft : mt.crimson;
        ctx.lineWidth = Math.max(0.75, (selectedComm ? 0.75 : 0.95) * u);
        ctx.lineJoin = "round";
        ctx.stroke();

        if (!selectedComm && selectedProv.anchor && Number.isFinite(selectedProv.anchor[0])) {
          const cx = projX(selectedProv.anchor[0]);
          const cy = projY(selectedProv.anchor[1]);
          const tag =
            selectedProv.name.toUpperCase() + " · " + selectedProv.communes.length + " XÃ/PHƯỜNG";
          drawCallout(ctx, cx, cy, tag, W, H, OX, OY, mw, OY + mh + Math.max(8, 13 * u), u, MAP_FONT, mt);
        }
      }

      // Highlight selected Commune (XA) with crisp crimson fill + survey reticle
      if (selectedComm && selectedProv) {
        ctx.beginPath();
        traceRingRange(ctx, geoState.rings, selectedComm.ringStart, selectedComm.ringEnd, projX, projY);
        ctx.fillStyle = mt.hiComm;
        ctx.fill();
        ctx.strokeStyle = mt.crimson;
        ctx.lineWidth = Math.max(1.05, 1.25 * u);
        ctx.lineJoin = "round";
        ctx.stroke();

        if (Number.isFinite(selectedComm.bbox[0])) {
          const cx = projX((selectedComm.bbox[0] + selectedComm.bbox[2]) / 2);
          const cy = projY((selectedComm.bbox[1] + selectedComm.bbox[3]) / 2);
          const ringR = Math.max(5.5, 6.5 * u);

          ctx.beginPath();
          ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = mt.crimson;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
          ctx.fillStyle = mt.crimson;
          ctx.fill();

          const tag = selectedComm.name.toUpperCase() + " · " + selectedProv.name.toUpperCase();
          drawCallout(ctx, cx, cy, tag, W, H, OX, OY, mw, OY + mh + Math.max(8, 13 * u), u, MAP_FONT, mt);
        }
      }

      // Subtle national crimson survey corner brackets for TW
      if (uiState.tierId === "TW") {
        ctx.beginPath();
        traceRingRange(ctx, geoState.rings, 0, geoState.rings.length, projX, projY);
        ctx.strokeStyle = mt.twStroke;
        ctx.lineWidth = Math.max(0.45, 0.52 * u);
        ctx.stroke();

        const bLen = Math.max(10, 14 * u);
        const x0 = OX + 2;
        const y0 = OY + 2;
        const x1 = OX + mw - 2;
        const y1 = OY + mh - 2;
        ctx.beginPath();
        ctx.moveTo(x0, y0 + bLen); ctx.lineTo(x0, y0); ctx.lineTo(x0 + bLen, y0);
        ctx.moveTo(x1 - bLen, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + bLen);
        ctx.moveTo(x0, y1 - bLen); ctx.lineTo(x0, y1); ctx.lineTo(x0 + bLen, y1);
        ctx.moveTo(x1 - bLen, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - bLen);
        ctx.strokeStyle = mt.crimson;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }

    const tickPx = Math.max(12, Math.min(13, 12 * u));
    ctx.font = "400 " + tickPx.toFixed(1) + "px " + MAP_FONT;

    // Latitude ticks on left of map frame
    const tx = OX - Math.max(11, 17 * u);
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    for (let lat = 7; lat <= 23; lat++) {
      const y = projY(lat);
      const longTick = lat % 2 === 0;
      const len = (longTick ? 9 : 4.5) * Math.max(0.75, u);
      ctx.beginPath();
      ctx.moveTo(tx, y);
      ctx.lineTo(tx + len, y);
      ctx.strokeStyle = longTick ? mt.tickHi : mt.tickLo;
      ctx.lineWidth = 0.75;
      ctx.stroke();
      if (longTick) {
        const label = (lat < 10 ? "0" : "") + lat + "°N";
        ctx.fillStyle = mt.label;
        ctx.fillText(label, tx - Math.max(4, 6 * u), y);
      }
    }

    // Longitude ticks below map frame
    const ty = OY + mh + Math.max(8, 13 * u);
    ctx.textBaseline = "top";
    ctx.textAlign = "center";
    for (let lon = 102; lon <= 117; lon++) {
      const x = projX(lon);
      const longTick = lon % 3 === 0;
      const len = (longTick ? 8 : 4) * Math.max(0.75, u);
      ctx.beginPath();
      ctx.moveTo(x, ty);
      ctx.lineTo(x, ty + len);
      ctx.strokeStyle = longTick ? mt.tickHi : mt.tickLo;
      ctx.lineWidth = 0.75;
      ctx.stroke();
      if (longTick) {
        ctx.fillStyle = mt.label;
        ctx.fillText(lon + "°E", x, ty + Math.max(9, 11 * u));
      }
    }

    // Always draw Hoang Sa & Truong Sa markers and labels
    const labPx = Math.max(12, Math.min(13.5, 12 * u));
    ctx.font = "600 " + labPx.toFixed(1) + "px " + MAP_FONT;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    const drawIsland = (name, lon, lat, dxBase, dyBase) => {
      const x = projX(lon);
      const y = projY(lat);
      const r = Math.max(1.8, 2.2 * u);
      const textW = ctx.measureText(name).width;
      let dx = dxBase * u;
      const dy = dyBase * u;
      if (x + dx + textW > W - 4) {
        dx = Math.max(12, W - 4 - textW - x);
      }

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = mt.crimson;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x + r + 2, y);
      ctx.lineTo(x + dx - 4, y + dy);
      ctx.strokeStyle = mt.islandLine;
      ctx.lineWidth = 0.75;
      ctx.stroke();

      ctx.fillStyle = mt.islandLabel;
      ctx.fillText(name, x + dx, y + dy);
    };

    drawIsland("QĐ. HOÀNG SA", 111.9, 16.4, 35, -30);
    drawIsland("QĐ. TRƯỜNG SA", 114.2, 9.6, 30, 35);

    // Caption below longitude ticks
    if (geoState) {
      const caption =
        "VIỆT NAM  ·  " +
        geoState.nProv +
        " TỈNH/THÀNH PHỐ  ·  " +
        fmtViInt(geoState.nComm) +
        " XÃ/PHƯỜNG/ĐẶC KHU";
      let capPx = Math.max(12, Math.min(13, 12 * u));
      ctx.font = "500 " + capPx.toFixed(1) + "px " + MAP_FONT;
      let cw = ctx.measureText(caption).width;
      const maxCapW = Math.max(180, W - 8);
      if (cw > maxCapW) {
        capPx = Math.max(12, capPx * (maxCapW / cw));
        ctx.font = "500 " + capPx.toFixed(1) + "px " + MAP_FONT;
        cw = ctx.measureText(caption).width;
      }
      const capY = Math.min(H - capPx - 2, ty + Math.max(30, 33 * u));
      const capX = Math.min(W - 4, Math.max(cw + 4, OX + mw));
      ctx.textBaseline = "top";
      ctx.textAlign = "right";
      ctx.fillStyle = uiState.tierId === "TW" ? mt.captionHi : mt.caption;
      ctx.fillText(caption, capX, capY);
      canvas.setAttribute(
        "aria-label",
        caption + " — gồm quần đảo Hoàng Sa và quần đảo Trường Sa",
      );
    }
  }

  function scheduleDraw() {
    if (resizeRaf) return;
    resizeRaf = window.requestAnimationFrame(() => {
      resizeRaf = 0;
      drawMap();
    });
  }

  window.addEventListener("resize", scheduleDraw);
  document.addEventListener("head:theme-changed", () => {
    window.requestAnimationFrame(drawMap);
  });
  if (window.HEADTheme && typeof window.HEADTheme.syncButtons === "function") {
    window.HEADTheme.syncButtons();
  }

  async function restoreSavedPreference() {
    const saved = await loadSavedPreference();
    if (!saved || typeof saved !== "object" || !saved.id) return;
    if (!tiersData || !tiersData.tiers || !tiersData.tiers[saved.id]) return;

    const area = saved.area || {};
    uiState.tierId = saved.id;
    uiState.provinceCode = area.provinceCode ? String(area.provinceCode) : "";
    uiState.communeCode = area.communeCode ? String(area.communeCode) : "";
    uiState.instituteId = area.institute ? String(area.institute) : "";

    if (provinceSelect) provinceSelect.value = uiState.provinceCode;
    if (instituteSelect) instituteSelect.value = uiState.instituteId;
    syncTierCardsAndAreaUi();
    if (communeSelect && uiState.communeCode) {
      communeSelect.value = uiState.communeCode;
    }
    applyCurrentSelection({ persist: false });
  }

  // Initialize institutes immediately and decode geo payload right away
  populateInstitutes();
  syncTierCardsAndAreaUi();
  if (startBtn) startBtn.disabled = true;

  window.requestAnimationFrame(() => {
    drawMap();
  });

  (async () => {
    try {
      geoState = await decodeGeoPayload();
    } catch (_err) {
      geoState = null;
    }
    if (geoState) {
      populateProvinces();
      if (uiState.tierId === "XA" && uiState.provinceCode) {
        populateCommunes(uiState.provinceCode);
      }
    }
    await restoreSavedPreference();
    drawMap();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(drawMap).catch(() => {});
    }
  })();
})();
