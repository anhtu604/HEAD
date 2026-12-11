(() => {
  "use strict";

  function linkageWorker() {
    const engine = createLinkageEngine();
    let hmed = null;
    let hmedSources = [];
    let nextFileSeq = 0;
    let snapshot = null;

    const pause = () => new Promise(resolve => setTimeout(resolve, 0));
    async function progress(message) {
      self.postMessage({ progress: message });
      await pause();
    }
    async function parseFiles(files, label, parse) {
      const sources = [];
      for (let i = 0; i < files.length; i++) {
        await progress("Đang đọc " + label + " (" + (i + 1) + "/" + files.length + ")…");
        try {
          const bytes = new Uint8Array(await files[i].arrayBuffer());
          const workbook = XLSX.read(bytes, { type: "array", dense: true });
          sources.push(parse(workbook, { xlsx: XLSX }));
        } catch (error) {
          throw new Error(label + " (tệp " + (i + 1) + "): " + error.message);
        }
      }
      return sources;
    }
    function classifiedHmed(cutoff) {
      if (!hmed) return null;
      const patients = hmed.patients.map(patient => ({ ...patient, status: engine.classifyHmed(patient, cutoff) }));
      const meta = { ...hmed.meta, fileEntries: hmedSources.map(s => s.summary) };
      return { patients, meta, summary: engine.analyzeHmed(hmed.patients, cutoff) };
    }
    function rebuildMergedHmed(cutoff, fallback) {
      if (!hmedSources.length) {
        hmed = null;
        snapshot = null;
        return { hmed: null, cutoff: fallback || "", files: [] };
      }
      const merged = engine.mergeHmed(hmedSources.map(s => ({ ...s.parsed, fileName: s.name })));
      const effectiveCutoff = cutoff || merged.meta.maxVisitDate || fallback || "";
      const previous = hmed;
      hmed = merged;
      try {
        const classified = classifiedHmed(effectiveCutoff);
        snapshot = null;
        return { hmed: classified, cutoff: effectiveCutoff, files: hmedSources.map(s => s.summary) };
      } catch (error) {
        hmed = previous;
        throw error;
      }
    }
    const cohort = (data, confirmed) => engine.cascadePopulation({
      hivRecords: data.hiv, hmedPatients: data.patients, linkResult: data.link, deaths: data.a6Summary,
      cutoffDate: data.cutoff, dataCutoff: data.dataCutoff, confirmed,
    });
    async function perform({ action, ...job }) {
      if (action === "load") {
        const mode = job.mode === "append" ? "append" : "replace";
        const files = job.files || [];
        const baseList = mode === "append" ? hmedSources : [];
        const seenNameSize = new Set(baseList.map(s => s.name + "\0" + s.size));
        const seenHash = new Set(baseList.map(s => s.hash));
        const accepted = [];
        const skipped = [];
        const rejected = [];

        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const name = file.name || ("HMED_" + (i + 1) + ".xlsx");
          await progress("Đang đọc HMED (" + (i + 1) + "/" + files.length + "): " + name + "…");
          const size = Number(file.size) || 0;
          const nsKey = name + "\0" + size;
          if (size > 0 && seenNameSize.has(nsKey)) {
            skipped.push({ name, reason: "Trùng tên và kích thước với tệp đã nạp" });
            continue;
          }
          let bytes;
          try {
            bytes = new Uint8Array(await file.arrayBuffer());
          } catch (error) {
            rejected.push({ name, reason: "Không đọc được nội dung tệp: " + (error.message || "lỗi đọc tệp") });
            continue;
          }
          const actualSize = size || bytes.byteLength;
          const hash = engine.sha256Hex(bytes);
          if (seenNameSize.has(name + "\0" + actualSize) || seenHash.has(hash)) {
            skipped.push({ name, reason: "Nội dung tệp trùng hệt tệp đã nạp" });
            continue;
          }
          try {
            const workbook = XLSX.read(bytes, { type: "array", dense: true });
            const parsed = engine.parseHmed(workbook, { xlsx: XLSX, fileName: name });
            const id = "hf-" + (++nextFileSeq);
            const summary = {
              id,
              name,
              size: actualSize,
              patientCount: parsed.patients.length,
              facilities: parsed.meta.facilities || [],
              provinces: parsed.meta.provinces || [],
              maxVisitDate: parsed.meta.maxVisitDate || "",
              sheetsFound: parsed.meta.sheetsFound || [],
            };
            accepted.push({ id, name, size: actualSize, hash, parsed, summary });
            seenNameSize.add(name + "\0" + actualSize);
            seenHash.add(hash);
          } catch (error) {
            rejected.push({ name, reason: error.message || "Cấu trúc tệp HMED không hợp lệ." });
          }
        }

        const prevSources = hmedSources;
        if (mode === "replace") {
          if (accepted.length > 0) hmedSources = accepted;
        } else if (accepted.length > 0) {
          hmedSources = hmedSources.concat(accepted);
        }
        try {
          const rebuilt = rebuildMergedHmed(job.cutoff, job.fallback);
          return {
            ...rebuilt,
            accepted: accepted.map(s => s.summary),
            skipped,
            rejected,
          };
        } catch (error) {
          hmedSources = prevSources;
          throw error;
        }
      }
      if (action === "removeHmedFile") {
        const prevSources = hmedSources;
        hmedSources = hmedSources.filter(s => s.id !== job.fileId);
        try {
          return rebuildMergedHmed(job.cutoff, job.fallback);
        } catch (error) {
          hmedSources = prevSources;
          throw error;
        }
      }
      if (action === "clearHmedFiles") {
        hmedSources = [];
        hmed = null;
        snapshot = null;
        return { hmed: null, cutoff: job.fallback || "", files: [] };
      }
      if (action === "classify") return classifiedHmed(job.cutoff);
      if (action === "cascade") {
        if (!snapshot) throw new Error("Cần ghép lại nguồn dữ liệu.");
        return cohort(snapshot, job.confirmed);
      }
      if (action === "export") {
        if (!snapshot) throw new Error("Cần ghép lại nguồn dữ liệu trước khi xuất.");
        await progress("Đang tạo tệp Excel…");
        const { hiv, patients, a6, link, combined, cutoff, a6Summary, sources } = snapshot;
        const includeA6 = job.includeA6 !== undefined ? Boolean(job.includeA6) : snapshot.includeA6 !== false;
        if (!includeA6 && job.kind === "deaths") throw new Error("Tuyến hiện tại không sử dụng Sổ A6.");
        const exportSources = job.treatmentSourceNote ? { ...sources, treatment: job.treatmentSourceNote } : sources;
        const book = engine.buildExportWorkbooks({
          hivRecords: hiv, hmedPatients: patients, a6Rows: includeA6 ? a6 : [], linkResult: link, combined,
          cutoffDate: cutoff, deaths: a6Summary, exportKind: job.kind, sources: exportSources, xlsx: XLSX,
        });
        if (!includeA6) {
          const rebuildSheet = (headers, rows) => {
            const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows], { dateNF: "dd/mm/yyyy" });
            for (const k of Object.keys(sheet)) {
              if (k[0] === "!") continue;
              if (sheet[k] && sheet[k].t === "d" && (!sheet[k].z || /m\/d\/yy/i.test(sheet[k].z))) {
                sheet[k].z = "dd/mm/yyyy";
              }
            }
            if (rows.length) sheet["!autofilter"] = { ref: sheet["!ref"] };
            sheet["!cols"] = headers.map(header => ({ wch: Math.min(55, Math.max(16, String(header).length + 3)) }));
            return sheet;
          };
          if (job.kind === "reconciliation") {
            const a6AlertSheet = "Canh_bao_A6_chua_cap_nhat_DT";
            const a6AlertIdx = book.SheetNames.indexOf(a6AlertSheet);
            if (a6AlertIdx >= 0) {
              book.SheetNames.splice(a6AlertIdx, 1);
              delete book.Sheets[a6AlertSheet];
            }
            const oldDeathSheet = "Doi_soat_tu_vong_3_file";
            const oldDeathIdx = book.SheetNames.indexOf(oldDeathSheet);
            if (oldDeathIdx >= 0 && book.Sheets[oldDeathSheet]) {
              const aoa = XLSX.utils.sheet_to_json(book.Sheets[oldDeathSheet], { header: 1, defval: "", raw: true });
              const headers = aoa[0] || [];
              const dropHeaders = new Set([
                "Tình huống", "Sổ A6", "Ngày tử vong A6", "A6 trừ HIV INFO (ngày)", "A6 trừ HMED (ngày)",
                "Nơi tử vong A6", "Nguyên nhân chính A6", "Mã VN (ICD)", "Nhóm HIV INFO đề xuất", "Mã nhóm HIV INFO",
              ]);
              const keep = headers.map((h, i) => dropHeaders.has(h) ? -1 : i).filter(i => i >= 0);
              const actionIdx = headers.indexOf("Hướng xử lý");
              const flagIdx = headers.indexOf("Cảnh báo");
              const hivIdxCol = headers.indexOf("HIV INFO");
              const hmedIdxCol = headers.indexOf("HMED");
              const diffIdx = headers.indexOf("HMED trừ HIV INFO (ngày)");
              const hivDateIdx = headers.indexOf("Ngày tử vong HIV INFO");
              const hmedDateIdx = headers.indexOf("Ngày tử vong HMED");
              const nextHeaders = keep.map(i => headers[i]);
              const nextRows = aoa.slice(1).map(row => keep.map(i => {
                const value = row[i];
                if (i === actionIdx && /sổ\s*a6/i.test(String(value || ""))) {
                  if (row[hivIdxCol] === "Tử vong" && row[hmedIdxCol] === "Tử vong") {
                    const hasDiff = (row[diffIdx] !== "" && row[diffIdx] !== 0) || !row[hivDateIdx] || !row[hmedDateIdx];
                    return hasDiff ? "Đối chiếu ngày tử vong giữa HIV INFO và OPC" : "Khớp tử vong giữa HIV INFO và OPC";
                  }
                  return "Đối chiếu thông tin tử vong giữa HIV INFO và OPC";
                }
                if (i === flagIdx && value) {
                  return String(value).split("; ").filter(part => !/sổ\s*a6/i.test(part)).join("; ");
                }
                return value;
              }));
              const newDeathSheet = "Doi_soat_tu_vong_HIV_OPC";
              book.SheetNames[oldDeathIdx] = newDeathSheet;
              delete book.Sheets[oldDeathSheet];
              book.Sheets[newDeathSheet] = rebuildSheet(nextHeaders, nextRows);
            }
          }
          if (job.kind === "combined" && book.Sheets["Ghi chu"]) {
            const aoa = XLSX.utils.sheet_to_json(book.Sheets["Ghi chu"], { header: 1, defval: "", raw: true });
            const headers = aoa[0] || ["Nội dung", "Giá trị"];
            const nextRows = aoa.slice(1)
              .filter(row => row[0] !== "Nguồn Sổ A6")
              .map(row => row[0] === "Ngày tử vong"
                ? [row[0], String(row[1] || "").replace(/A6,\s*sau đó\s*/i, "")]
                : row);
            book.Sheets["Ghi chu"] = rebuildSheet(headers, nextRows);
          }
        }
        return XLSX.write(book, { type: "array", bookType: "xlsx", compression: true });
      }
      if (action !== "link") throw new Error("Tác vụ ghép nối không hợp lệ.");

      const started = performance.now();
      const { cutoff, files = [], sources, localProvince, includeCascade = true, includeA6 = true } = job;
      const patients = hmed?.patients || [];
      await progress("Đang chuẩn hóa dữ liệu HIV INFO…");
      const hiv = job.hiv.map(row => engine.mapHivRecord(row));
      const a6Rows = includeA6 ? engine.mergeA6(await parseFiles(files, "Sổ A6", engine.parseA6)) : [];
      await progress("Đang ghép hồ sơ HIV INFO với OPC…");
      const keyCache = new WeakMap();
      const link = engine.linkRecords(hiv, patients, { keyCache });
      const combined = engine.buildCombined(hiv, patients, link, cutoff, { localProvince });
      await progress(includeCascade
        ? (includeA6 ? "Đang đối soát tử vong và tính chuỗi 95-95-95…" : "Đang đối soát tử vong HIV INFO – OPC và tính chuỗi 95-95-95…")
        : "Đang đối soát tử vong…");
      const a6Summary = engine.reconcileDeaths(hiv, patients, a6Rows, link, cutoff, { keyCache });
      const a6 = [];
      for (const row of a6Summary.cases) {
        if (row.a6Idx == null) continue;
        const { curProvince, curCommune, deathPlace, deathCause, icd } = a6Rows[row.a6Idx];
        a6[row.a6Idx] = { curProvince, curCommune, deathPlace, deathCause, icd };
        row.vnGroup = a6Rows[row.a6Idx].vnGroup;
      }
      const data = { hiv, patients, a6, link, combined, cutoff, dataCutoff: job.dataCutoff, a6Summary, sources, includeA6 };
      const fieldView = record => ({
        sex: record.sex, birthYear: record.birthYear, dxDate: record.dxDate,
        arvDate: record.firstArvDate || record.arvDate,
        permanent: [record.permCommune, record.permProvince].filter(Boolean).join(", "),
        current: [record.curCommune, record.curProvince].filter(Boolean).join(", "),
        risk: engine.riskGroups(record.risk).join(", "),
      });
      const comparisons = link.pairs.map(pair => {
        const left = hiv[pair.hivIdx];
        const right = patients[pair.hmedIdx];
        const check = engine.crossCheck({ hiv: left, hmed: right, cutoffDate: cutoff });
        return {
          ...pair, left: fieldView(left), right: fieldView(right),
          cmnd9: right.idCheck.kind === "CMND9", check,
        };
      });
      for (const row of a6Summary.cases) row.demo = fieldView(hiv[row.hivIdx] || patients[row.hmedIdx]);
      const population = includeCascade ? cohort(data, []) : null;
      snapshot = data;
      return {
        link, combined, a6Summary, comparisons, population,
        combinedSummary: engine.summarizeCombined(combined), elapsed: performance.now() - started,
      };
    }
    self.onmessage = async ({ data: job }) => {
      if (job.action === "reset") {
        snapshot = null;
        return;
      }
      try {
        const value = await perform(job);
        self.postMessage({ id: job.id, value }, value instanceof ArrayBuffer ? [value] : []);
      } catch (error) {
        self.postMessage({ id: job.id, error: error.message || "Có lỗi khi xử lý dữ liệu." });
      }
    };
  }

  const root = document.getElementById("head-linkage");
  const engine = window.HEADLink;
  const bridge = window.HEADBridge;
  if (!root || !engine || !bridge) return;
  const $ = id => document.getElementById(id);
  const state = { hmed: null, cutoff: "", link: null, combined: null, a6Summary: null, cascade959595: null };
  const names = Object.keys(state);
  const shared = Object.freeze(Object.defineProperties({}, Object.fromEntries(
    names.map(name => [name, { enumerable: true, get: () => state[name] }]),
  )));
  Object.defineProperty(window, "HEADData", { value: shared });
  const publish = () => document.dispatchEvent(new CustomEvent("head:data-changed"));
  let worker;
  let pending;
  let requestId = 0;
  let revision = 0;
  let results;
  let busy = false;
  let taskTail = Promise.resolve();
  let activeTasks = 0;
  let activeLinkTasks = 0;
  let hmedNames = [];
  let hmedFileEntries = [];
  let lastHmedNotice = { accepted: [], skipped: [], rejected: [] };
  let a6Files = [];
  let manualCutoff = false;
  let manualTt05Period = false;
  let lastTreatmentSourceSummary = "Bản ghi sau ghép HIV INFO – HMED";
  let cachedTierProvinces = null;
  const confirmed = new Set();
  const isCascadeHidden = () => {
    const tier = window.HEADTier;
    if (tier && tier.config && typeof tier.config.hideCascade959595 === "boolean") {
      return tier.config.hideCascade959595;
    }
    return tier?.id === "XA";
  };
  const isA6Enabled = () => {
    const tier = window.HEADTier;
    if (tier && tier.config && Array.isArray(tier.config.tabs)) {
      return tier.config.tabs.includes("a6");
    }
    return tier?.id === "XA";
  };
  const isIdentifiedExportAllowed = () => window.HEADTier?.config?.allowIdentifiedExports !== false;
  const displayNumber = new Intl.NumberFormat("vi-VN");
  const n = number => displayNumber.format(number);
  const pct = number => number == null ? "–" : (100 * number).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "%";
  const ordinal = (prefix, index) => index == null ? "–" : prefix + String(index + 1).padStart(6, "0");
  const idH = index => ordinal("HV", index);
  const idO = index => ordinal("OP", index);
  const status = (message, error = false) => {
    $("lk-status").textContent = message;
    $("lk-status").dataset.error = error;
  };

  async function getWorker() {
    if (worker) return worker;
    const xlsx = await bridge.ensureLib("xlsx", { source: true });
    const script = [xlsx, "\n;\n", createLinkageEngine.toString(), "\n;(", linkageWorker.toString(), ")();"];
    const url = URL.createObjectURL(new Blob(script, { type: "text/javascript" }));
    try {
      worker = new Worker(url);
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
    const releaseUrl = () => URL.revokeObjectURL(url);
    worker.addEventListener("message", releaseUrl, { once: true });
    worker.addEventListener("error", releaseUrl, { once: true });
    worker.onmessage = ({ data }) => {
      if (data.progress) {
        status(data.progress);
        return;
      }
      if (!pending || data.id !== pending.id) return;
      const { resolve, reject } = pending;
      pending = null;
      if (data.error) reject(new Error(data.error));
      else resolve(data.value);
    };
    worker.onerror = () => {
      worker.terminate();
      worker = null;
      if (pending) {
        pending.reject(new Error("Không khởi động được bộ xử lý. Hãy nạp lại HMED và thực hiện lại thao tác."));
        pending = null;
      }
      state.hmed = null;
      hmedNames = [];
      hmedFileEntries = [];
      lastHmedNotice = { accepted: [], skipped: [], rejected: [] };
      $("lk-hmed").value = "";
      if ($("lk-hmed-add")) $("lk-hmed-add").value = "";
      syncSources();
      renderHmedFilesUi();
      invalidate();
    };
    return worker;
  }
  async function request(action, data = {}) {
    const processor = await getWorker();
    return new Promise((resolve, reject) => {
      pending = { id: ++requestId, resolve, reject };
      try {
        processor.postMessage({ id: requestId, action, ...data });
      } catch (error) {
        pending = null;
        reject(error);
      }
    });
  }

  function displayControls() {
    const a6Enabled = isA6Enabled();
    const ready = bridge.getHivRecords().length > 0;
    for (const id of ["lk-hmed", "lk-hmed-add", "lk-a6", "lk-pick-hmed", "lk-add-hmed", "lk-add-hmed-inline", "lk-clear-hmed", "lk-pick-a6", "lk-cutoff", "lk-local"]) {
      if ($(id)) $(id).disabled = busy;
    }
    if ($("lk-clear-hmed")) $("lk-clear-hmed").disabled = busy || !hmedFileEntries.length;
    for (const btn of root.querySelectorAll(".lk-file-remove")) btn.disabled = busy;
    $("lk-clear-a6").disabled = busy || !a6Enabled || !a6Files.length;
    $("lk-run").disabled = busy || !ready || !(state.hmed || (a6Enabled && a6Files.length)) || !state.cutoff;
    const allowExport = isIdentifiedExportAllowed();
    for (const button of root.querySelectorAll("[data-lk-export]")) {
      const isDeaths = button.dataset.lkExport === "deaths";
      button.hidden = !allowExport || (isDeaths && !a6Enabled);
      button.disabled = !allowExport || busy || !results || (isDeaths && (!a6Enabled || !state.a6Summary?.kpi.a6Deaths));
    }
  }
  function task(initial, action, { queue = false, busyMessage = "Đang xử lý, vui lòng đợi", dedupeKey = "" } = {}) {
    if (dedupeKey === "link" && activeLinkTasks > 0) {
      status(busyMessage);
      return Promise.resolve(false);
    }
    if (busy && !queue) {
      status(busyMessage);
      return Promise.resolve(false);
    }
    const wasIdle = activeTasks === 0;
    activeTasks++;
    if (dedupeKey === "link") activeLinkTasks++;
    if (wasIdle) {
      busy = true;
      displayControls();
      status(initial);
    }
    const execute = async () => {
      if (!wasIdle) {
        busy = true;
        displayControls();
        status(initial);
      }
      try {
        await action();
      } catch (error) {
        status(error.message || "Có lỗi khi xử lý dữ liệu.", true);
      } finally {
        activeTasks--;
        if (dedupeKey === "link") activeLinkTasks--;
        if (activeTasks === 0) busy = false;
        displayControls();
      }
    };
    const next = wasIdle ? execute() : taskTail.then(execute, execute);
    taskTail = next.catch(() => {});
    return next;
  }
  function formatIsoVi(iso, fallback = "–") {
    if (window.HEADDateVi && typeof window.HEADDateVi.fmtDateVi === "function") {
      return window.HEADDateVi.fmtDateVi(iso, fallback);
    }
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return fallback;
    const [y, m, d] = iso.split("-");
    return d + "/" + m + "/" + y;
  }
  function formatHmedSummaryText(hmedData) {
    if (!hmedData || !hmedFileEntries.length) return "";
    const meta = hmedData.meta || {};
    const fileCount = hmedFileEntries.length;
    const patientCount = hmedData.patients?.length || 0;
    if (typeof engine.formatHmedSummary === "function") {
      return engine.formatHmedSummary(meta, patientCount, fileCount);
    }
    const mergedCount = meta.mergedPatientsCount || 0;
    const suspectedCount = meta.suspectedDuplicates || 0;
    return "Đã nạp " + n(fileCount) + " file · " + n(patientCount) + " bệnh nhân · gộp " +
      n(mergedCount) + " bệnh nhân trùng giữa các file · " + n(suspectedCount) + " nghi trùng";
  }
  function renderHmedFilesUi() {
    const hasFiles = hmedFileEntries.length > 0;
    if ($("lk-add-hmed")) $("lk-add-hmed").hidden = !hasFiles;
    const panel = $("lk-hmed-files-panel");
    if (panel) panel.hidden = !hasFiles;
    if ($("lk-hmed-files-summary")) {
      $("lk-hmed-files-summary").textContent = hasFiles ? formatHmedSummaryText(state.hmed) : "";
    }
    const warnEl = $("lk-hmed-date-warn");
    const meta = state.hmed?.meta;
    if (warnEl) {
      if (hasFiles && meta?.dateSpreadWarning) {
        warnEl.textContent = "Cảnh báo: ngày khám mới nhất giữa các file lệch " + n(meta.maxDateSpreadDays) +
          " ngày (" + formatIsoVi(meta.minMaxVisitDate) + " – " + formatIsoVi(meta.maxVisitDate) + "), có thể có file xuất cũ.";
        warnEl.hidden = false;
      } else {
        warnEl.textContent = "";
        warnEl.hidden = true;
      }
    }
    const listHost = $("lk-hmed-files-list");
    if (listHost) {
      if (!hasFiles) {
        listHost.replaceChildren();
      } else {
        const rows = hmedFileEntries.map(entry => {
          const provs = entry.provinces?.length ? entry.provinces.join(", ") : "";
          const facs = entry.facilities?.length
            ? (entry.facilities.length <= 2 ? entry.facilities.join("; ") : entry.facilities.slice(0, 2).join("; ") + " (+" + (entry.facilities.length - 2) + ")")
            : "";
          const orgText = [provs, facs].filter(Boolean).join(" · ") || "Không rõ";
          const removeBtn = element("button", "Gỡ", "lk-file-remove");
          removeBtn.type = "button";
          removeBtn.dataset.removeHmedFile = entry.id;
          removeBtn.disabled = busy;
          removeBtn.setAttribute("aria-label", "Gỡ tệp " + entry.name);
          const countCell = element("span", n(entry.patientCount));
          countCell.className = "lk-num";
          return [entry.name, countCell, orgText, formatIsoVi(entry.maxVisitDate), removeBtn];
        });
        listHost.replaceChildren(table(["Tên file", "Số BN", "Tỉnh / Cơ sở", "Ngày khám mới nhất", ""], rows, false));
      }
    }
    const noticesEl = $("lk-hmed-notices");
    if (noticesEl) {
      const skipped = lastHmedNotice?.skipped || [];
      const rejected = lastHmedNotice?.rejected || [];
      if (!skipped.length && !rejected.length) {
        noticesEl.replaceChildren();
        noticesEl.hidden = true;
      } else {
        const nodes = [];
        if (skipped.length) {
          nodes.push(element("p", "Đã bỏ qua " + n(skipped.length) + " file trùng: " + skipped.map(s => s.name).join(", ") + "."));
        }
        for (const r of rejected) {
          nodes.push(element("p", "Từ chối " + r.name + ": " + r.reason, "lk-notice-err"));
        }
        noticesEl.replaceChildren(...nodes);
        noticesEl.hidden = false;
      }
    }
  }
  function syncSources() {
    const count = bridge.getHivRecords().length;
    $("lk-hiv-status").textContent = count ? "Đã phân tích " + n(count) + " hồ sơ sau gộp trùng." :
      "Chọn và phân tích tệp HIV INFO ở thanh công cụ để ghép nối.";
    $("lk-hmed-status").textContent = state.hmed && hmedFileEntries.length ?
      formatHmedSummaryText(state.hmed) :
      "Có thể chọn nhiều tệp hoặc kéo-thả tệp HMED vào đây.";
    $("lk-a6-status").textContent = a6Files.length ? "Đã chọn " + n(a6Files.length) + " tệp A6." :
      "Có thể chọn nhiều tệp từ nhiều trạm và tháng.";
  }
  function setCutoff(value) {
    if (value !== state.cutoff) manualTt05Period = false;
    state.cutoff = value;
    $("lk-cutoff").value = value;
  }
  function invalidate() {
    revision++;
    results = null;
    confirmed.clear();
    state.link = state.combined = state.a6Summary = null;
    worker?.postMessage({ action: "reset" });
    render();
    publish();
  }
  function element(tag, content, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content != null) node.textContent = content;
    return node;
  }
  function options(select, values, all = "Tất cả") {
    const current = select.value;
    const choices = [new Option(all, ""), ...values.map(value => Array.isArray(value)
      ? new Option(value[1], value[0]) : new Option(value, value))];
    select.replaceChildren(...choices);
    if (choices.some(option => option.value === current)) select.value = current;
  }
  const distinct = values => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));
  function table(headers, rows, wide) {
    const container = element("div", null, "lk-scroll" + (wide ? " lk-wide" : ""));
    const table = element("table");
    const head = table.createTHead().insertRow();
    for (const label of headers) {
      const th = element("th", label);
      th.scope = "col";
      head.append(th);
    }
    const body = table.createTBody();
    for (const row of rows) {
      const tr = body.insertRow();
      for (const value of row) {
        const td = tr.insertCell();
        if (value instanceof Node) td.append(value);
        else td.textContent = value === "" || value == null ? "–" : value;
      }
    }
    container.append(table);
    return container;
  }
  function showTable(id, headers, rows, rowView = row => row, size = 25) {
    const host = $(id);
    let page = 0;
    if (!rows.length) {
      host.replaceChildren(element("p", "Không có hồ sơ phù hợp.", "lk-note"));
      return;
    }
    const pages = Math.ceil(rows.length / size);
    const draw = () => {
      const start = page * size;
      const grid = table(headers, rows.slice(start, start + size).map(rowView), headers.length > 6);
      host.replaceChildren(grid);
      if (pages === 1) return;
      const nav = element("div", null, "lk-pager");
      const label = element("span", n(start + 1) + "–" + n(Math.min(start + size, rows.length)) + " / " + n(rows.length));
      label.setAttribute("aria-live", "polite");
      const previous = pageButton("Trước", -1, page === 0);
      const next = pageButton("Sau", 1, page === pages - 1);
      nav.append(previous, label, next);
      host.append(nav);
    };
    const pageButton = (label, offset, disabled) => {
      const button = element("button", label);
      button.type = "button";
      button.disabled = disabled;
      button.onclick = () => {
        page += offset;
        draw();
        const buttons = host.querySelectorAll(".lk-pager button");
        const preferred = buttons[offset > 0 ? 1 : 0];
        (preferred.disabled ? buttons[offset > 0 ? 0 : 1] : preferred).focus();
      };
      return button;
    };
    draw();
  }
  function cards(id, values) {
    $(id).replaceChildren(...values.map(([key, title, count]) => {
      const card = element("div", null, "lk-kpi");
      if (key) card.dataset.kpi = key;
      card.append(element("strong", count == null ? "–" : n(count)), element("span", title));
      return card;
    }));
  }
  function shortcut(label, value, action, pressed) {
    const button = element("button");
    button.type = "button";
    button.classList.add("lk-shortcut");
    button.append(element("span", n(value), "lk-count"), " ", element("span", label));
    button.onclick = action;
    if (pressed != null) button.setAttribute("aria-pressed", String(pressed));
    return button;
  }
  const warningLabels = [
    ["cmnd", "Đổi CCCD", engine.CMND_FLAG],
    ["permanent", "Lệch thường trú", engine.FLAGS.permanent],
    ["current", "Lệch hiện tại / tạm trú", engine.FLAGS.current],
    ["risk", "Lệch đối tượng", engine.FLAGS.risk],
    ["dxDate", "Lệch XNKĐ", engine.FLAGS.dxDate],
  ];
  const deathScopes = [
    ["death", "Tất cả ca tử vong"], ["a6", "Có trong A6"], ["alerts", "Cần rà soát cập nhật HIV INFO"],
    ["verify", "Cần xác minh"], ["lost", "Bỏ trị / Mất dấu cần rà soát"],
    ...Object.keys(engine.SCENARIO_ACTIONS).map(key => [key, key]),
  ];
  options($("lk-death-filter"), deathScopes);
  options($("lk-match-filter"), warningLabels.map(([key, label]) => [key, label])
    .concat(engine.TIER_LABELS.map((label, i) => ["tier" + (i + 1), "T" + (i + 1) + " · " + label])));
  const jump = id => $(id).scrollIntoView({ block: "start" });
  function switchToDeaths(scope, scroll = false) {
    if (!isA6Enabled()) {
      if (scroll) jump("lk-opc-death-section");
      return;
    }
    $("tabA6").click();
    syncTabs();
    $("lk-death-filter").value = scope;
    renderDeaths();
    if (scroll) jump("lk-death-section");
  }
  function setComparison(scope, scroll = false) {
    $("lk-match-filter").value = scope;
    renderComparison();
    if (scroll) jump("lk-comparison-section");
  }

  function renderOpc() {
    const data = state.hmed?.summary;
    cards("lk-opc-kpis", [
      ["opc-total", "Tổng ca OPC", data?.kpi.total],
      ...engine.STATES.map((label, i) => [["active", "transfer-in", "transfer-out", "lost", "missing-visit", "opc-dead", "no-episode"][i],
        label === "Tử vong" ? "Tử vong OPC" : label, data?.statuses[label]]),
    ]);
    $("lk-identity-section").hidden = !data;
    if (!data) return;
    const identities = data.identity;
    cards("lk-id-kpis", [
      ["cmnd", "CMND 9 số cần đổi", identities.cmnd9], ["cccd", "CCCD 12 số", identities.cccd12],
      ["cccd-errors", "CCCD có lỗi cấu trúc", identities.cccdErrors], ["id-invalid", "Sai định dạng", identities.invalidFormat],
      ["id-empty", "Thiếu giấy tờ", data.quality.missingId],
    ]);
    const patients = state.hmed.patients;
    const rows = patients.filter(row => row.idCheck.flags.length || row.idCheck.kind === "EMPTY");
    showTable("lk-identities", ["STT OPC", "Năm sinh", "Giới", "Loại giấy tờ", "Cần rà soát"], rows, row => [
      idO(row.idx), row.birthYear, row.sex, { CMND9: "CMND 9 số", CCCD12: "CCCD 12 số", INVALID: "Sai định dạng", EMPTY: "Thiếu" }[row.idCheck.kind],
      row.idCheck.flags.join(" · ") || "Kiểm tra và bổ sung giấy tờ",
    ]);
  }

  function isTwoSourceDeathDiscrepancy(row) {
    if (!row.deathEvidence) return false;
    if (row.communityDeath) return true;
    if (row.hivStatus === "Tử vong" && (row.hmedStatus === "Đang điều trị" || row.hmedStatus === "Chuyển đến")) return true;
    if (row.hivStatus === "Tử vong" && row.hmedStatus === "Tử vong" && (row.dateMismatch || row.missingDate)) return true;
    return row.flags.includes("Khớp nhiều – cần xác minh");
  }
  function sanitizeTwoSourceAction(row) {
    if (row.scenario === "TH5") {
      return row.dateMismatch || row.missingDate
        ? "Đối chiếu ngày tử vong giữa HIV INFO và OPC"
        : "Khớp tử vong giữa HIV INFO và OPC";
    }
    return row.action;
  }
  function sanitizeTwoSourceFlags(flags) {
    return (flags || []).filter(flag => !/sổ\s*a6/i.test(flag));
  }
  function renderOpcDeaths() {
    const section = $("lk-opc-death-section");
    if (!section) return;
    const show = !isA6Enabled() && Boolean(results && state.a6Summary);
    section.hidden = !show;
    if (!show) {
      $("lk-opc-death-kpis")?.replaceChildren();
      $("lk-opc-death-table")?.replaceChildren();
      return;
    }
    const { cases, kpi } = state.a6Summary;
    const deathCases = cases.filter(row => row.deathEvidence);
    const matchedTwo = deathCases.filter(row => row.hivStatus === "Tử vong" && row.hmedStatus === "Tử vong").length;
    const discrepancies = deathCases.filter(isTwoSourceDeathDiscrepancy);
    cards("lk-opc-death-kpis", [
      ["hiv-deaths", "Tử vong HIV INFO", kpi.hivDeaths],
      ["hmed-deaths", "Tử vong OPC", kpi.hmedDeaths],
      ["death-matched-two", "Khớp tử vong 2 nguồn", matchedTwo],
      ["death-discrepancies", "Lệch tử vong HIV INFO – OPC", discrepancies.length],
    ]);
    const details = (st, date) => [st, formatIsoVi(date, "")].filter(Boolean).join(" · ");
    showTable(
      "lk-opc-death-table",
      ["STT HIV / OPC", "Năm sinh / giới", "Xã/phường, tỉnh", "HIV INFO", "OPC", "Trạng thái / ngày đề xuất", "Hướng xử lý"],
      discrepancies,
      row => {
        const { demo } = row;
        const cleanFlags = sanitizeTwoSourceFlags(row.flags);
        return [
          pairedValue(idH(row.hivIdx), idO(row.hmedIdx)),
          [demo.birthYear, demo.sex].filter(Boolean).join(" / "),
          demo.current || demo.permanent,
          details(row.hivStatus, row.hivDate),
          details(row.hmedStatus, row.hmedDate),
          [row.targetStatus, formatIsoVi(row.standardDeathDate, ""), row.deathDateSource].filter(Boolean).join(" · "),
          [sanitizeTwoSourceAction(row), ...cleanFlags].filter(Boolean).join(" · "),
        ];
      },
    );
  }

  function renderSummary() {
    const { comparisons, combinedSummary } = results;
    const a6Enabled = isA6Enabled();
    const kpi = state.a6Summary.kpi;
    const alerts = state.a6Summary.cases.filter(row => row.communityDeath).length;
    const mismatches = comparisons.filter(row => row.check.statusFlags.length);
    const unmatched = state.link.unmatchedHmed.length + state.link.unmatchedHiv.length;
    const opcDeathDiscrepancies = state.a6Summary.cases.filter(isTwoSourceDeathDiscrepancy).length;
    $("lk-priorities").replaceChildren(
      shortcut("Rà soát cập nhật tử vong HIV INFO", alerts, () => a6Enabled ? switchToDeaths("alerts", true) : jump("lk-opc-death-section")),
      a6Enabled
        ? shortcut("Ca tử vong cần xác minh", kpi.discrepancies, () => switchToDeaths("verify", true))
        : shortcut("Lệch tử vong HIV INFO – OPC", opcDeathDiscrepancies, () => jump("lk-opc-death-section")),
      shortcut("Lệch trạng thái điều trị", mismatches.length, () => jump("lk-mismatch-section")),
      shortcut("Hồ sơ chưa ghép được", unmatched, () => jump("lk-unmatched-section")),
      shortcut("Nhóm khớp nhiều", state.link.ambiguous.length, () => jump("lk-unmatched-section")),
    );

    const statuses = new Map(engine.STATES.map(label => [label, 0]));
    const tiers = new Map(engine.TIER_LABELS.map((_, i) => [i + 1, 0]));
    for (const row of comparisons) {
      statuses.set(row.check.hmedStatus, statuses.get(row.check.hmedStatus) + 1);
      tiers.set(row.tier, tiers.get(row.tier) + 1);
    }
    showTable("lk-opc-states", ["Trạng thái", "Toàn bộ OPC", "Đã ghép"], [
      ["Tổng", state.hmed?.patients.length || 0, comparisons.length],
      ...engine.STATES.map(label => [label, state.hmed?.summary.statuses[label] || 0, statuses.get(label)]),
    ]);
    showTable("lk-tiers", ["Tầng", "Khóa bổ sung", "Số cặp", "% cặp"], engine.TIER_LABELS.map((label, i) => {
      const tier = i + 1;
      const count = tiers.get(tier);
      const button = element("button", "T" + tier);
      button.type = "button";
      button.onclick = () => setComparison("tier" + tier, true);
      return [button, label, n(count), pct(comparisons.length ? count / comparisons.length : null)];
    }));
    const groups = new Map();
    for (const item of combinedSummary.counts) {
      const parts = [item.nhom, item.subGroup, item.jurisdiction];
      const key = JSON.stringify(parts);
      if (!groups.has(key)) groups.set(key, { parts, count: 0 });
      groups.get(key).count += item.count;
    }
    showTable("lk-combined", ["Nguồn hồ sơ", "Trạng thái", "Địa bàn", "Số dòng"], [...groups.values()],
      row => [...row.parts, n(row.count)], 20);
    const connection = combinedSummary.treatmentConnection;
    $("lk-connection").textContent = "Có hồ sơ OPC đang quản lý trong nhóm HIV INFO còn sống: " + n(connection.connected) +
      " / " + n(connection.alive) + " (" + pct(connection.rate) + ").";
    $("lk-unmatched-count").textContent = "Chỉ HIV INFO: " + n(state.link.unmatchedHiv.length) + " • Chỉ OPC: " +
      n(state.link.unmatchedHmed.length) + " • Khớp nhiều: " + n(state.link.ambiguous.length) + " nhóm.";
    showTable("lk-unmatched", ["STT HIV INFO", "STT OPC", "Nhóm", "Trạng thái", "Địa bàn", "Giới", "Nhóm tuổi"],
      state.combined.filter(row => row.hivIdx == null || row.hmedIdx == null), row => [
        idH(row.hivIdx), idO(row.hmedIdx), row.nhom, row.hivStatus || row.hmedStatus,
        [row.curCommune || row.permCommune, row.curProvince || row.permProvince].filter(Boolean).join(", "),
        row.sex, row.ageGroup,
      ]);
    showTable("lk-mismatch", ["STT HIV INFO", "STT OPC", "HIV INFO", "OPC", "Ngày ARV HIV INFO / OPC", "Cảnh báo"],
      mismatches, row => [idH(row.hivIdx), idO(row.hmedIdx),
        row.check.hivStatus + " · " + (row.check.hivTreatment || "Chưa rõ điều trị"), row.check.hmedStatus,
        pairedValue(formatIsoVi(row.left.arvDate, ""), formatIsoVi(row.right.arvDate, "")), row.check.statusFlags.join(" · ")]);
  }

  function pairedValue(left, right) {
    const cell = element("div", null, "lk-cell-pair");
    for (const [name, value] of [["HIV", left], ["OPC", right]]) {
      const line = element("div");
      line.append(element("small", name + " "), document.createTextNode(value || "–"));
      cell.append(line);
    }
    return cell;
  }
  function renderComparison() {
    const { comparisons } = results;
    const filter = $("lk-match-filter").value;
    const hasFlag = (row, key, flag) => key === "cmnd" ? row.cmnd9 : row.check.flags.includes(flag);
    $("lk-warnings").replaceChildren(...warningLabels.map(([key, label, flag]) => shortcut(
      label, key === "cmnd" ? state.hmed?.summary.identity.cmnd9 || 0 : comparisons.filter(row => hasFlag(row, key, flag)).length,
      () => setComparison(filter === key ? "" : key), filter === key,
    )));
    if (filter === "cmnd") {
      showTable("lk-comparison", ["STT HIV INFO", "STT OPC", "Năm sinh", "Giới", "Địa bàn OPC", "Đề xuất"],
        (state.hmed?.patients || []).filter(row => row.idCheck.kind === "CMND9"), row => {
          const pair = results.byOpc.get(row.idx);
          return [idH(pair?.hivIdx), idO(row.idx), row.birthYear, row.sex,
            [row.curCommune, row.curProvince].filter(Boolean).join(", "), engine.CMND_FLAG];
        });
      return;
    }
    const flag = warningLabels.find(([key]) => key === filter)?.[2];
    const selected = !filter ? comparisons : comparisons.filter(row => flag ? hasFlag(row, filter, flag) : "tier" + row.tier === filter);
    const suggestions = {
      [engine.FLAGS.permanent]: "Xác minh lại địa bàn thường trú",
      [engine.FLAGS.current]: "Xác minh địa bàn đang quản lý",
      [engine.FLAGS.risk]: "Đối chiếu nhóm đối tượng",
      [engine.FLAGS.dxDate]: "Đối chiếu mốc XNKĐ",
    };
    showTable("lk-comparison", ["STT HIV / OPC", "Tầng", "Năm sinh / giới", "Thường trú", "Hiện tại / tạm trú",
      "Đối tượng", "Ngày XNKĐ", "Cờ đối soát", "Đề xuất"], selected, row => {
      const { left, right, check } = row;
      const demo = record => [record.birthYear, record.sex].filter(Boolean).join(" / ");
      const flags = row.cmnd9 ? [engine.CMND_FLAG, ...check.flags] : check.flags;
      const actions = flags.map(flag => suggestions[flag]).filter(Boolean);
      if (row.cmnd9) actions.push("Thu thập CCCD 12 số");
      if (row.tier > 1) actions.push("Xác minh cặp nghi trùng");
      if (check.statusFlags.length) actions.push("Rà soát tình trạng điều trị");
      return [pairedValue(idH(row.hivIdx), idO(row.hmedIdx)), "T" + row.tier, pairedValue(demo(left), demo(right)),
        pairedValue(left.permanent, right.permanent), pairedValue(left.current, right.current),
        pairedValue(left.risk, right.risk), pairedValue(formatIsoVi(left.dxDate, ""), formatIsoVi(right.dxDate, "")),
        flags.join(" · "), actions.join(" · ") || (flags.length ? "Đối chiếu hồ sơ nguồn" : "–")];
    });
  }
  const TT05_FIXED_NOTE = "TT05 đếm theo nơi điều trị, mẫu số HIV INFO đếm theo nơi cư trú; tỷ lệ có thể lệch hoặc vượt 100%.";
  function quarterEndDate(period) {
    const match = /^(\d{4})-([1-4])$/.exec(String(period || ""));
    if (!match) return "";
    const [, year, q] = match;
    return year + "-" + ["03-31", "06-30", "09-30", "12-31"][Number(q) - 1];
  }
  function formatTt05Period(period) {
    if (window.HEADDateVi && typeof window.HEADDateVi.fmtQuarterVi === "function") {
      return window.HEADDateVi.fmtQuarterVi(period, String(period || ""));
    }
    const match = /^(\d{4})-([1-4])$/.exec(String(period || ""));
    return match ? "Quý " + match[2] + "/" + match[1] : String(period || "");
  }
  function pickDefaultTt05Period(periods, cutoff) {
    if (!periods.length) return { period: "", mismatch: false };
    if (!cutoff) return { period: periods[periods.length - 1], mismatch: false };
    const eligible = periods.filter(p => {
      const end = quarterEndDate(p);
      return end && end <= cutoff;
    });
    if (eligible.length) return { period: eligible[eligible.length - 1], mismatch: false };
    return { period: periods[periods.length - 1], mismatch: true };
  }
  function getAllTierProvinces() {
    if (cachedTierProvinces) return cachedTierProvinces;
    let reg = window.__HEAD_TIERS_DATA__;
    if (!reg) {
      const el = document.getElementById("headTiers");
      if (el?.textContent) {
        try { reg = JSON.parse(el.textContent); } catch {}
      }
    }
    const list = [];
    const seen = new Set();
    for (const inst of reg?.institutes?.list || []) {
      for (const prov of inst.provinces || []) {
        if (!prov?.name || seen.has(prov.name)) continue;
        seen.add(prov.name);
        list.push(prov.name);
      }
    }
    cachedTierProvinces = list;
    return list;
  }
  function resolveCascadeScope(population, area) {
    const provSelect = $("lk-province");
    if (provSelect?.value) {
      const opt = provSelect.selectedOptions?.[0];
      return { mode: "filter", provinces: [opt?.textContent || provSelect.value], isMultiTier: false };
    }
    const tier = window.HEADTier || bridge.getTier?.();
    if (tier?.id === "TINH" && tier.area?.provinceName) {
      return { mode: "tier-tinh", provinces: [tier.area.provinceName], isMultiTier: false };
    }
    if (tier?.id === "VIEN" && tier.config?.selectedInstitute?.provinces?.length) {
      return {
        mode: "tier-vien",
        provinces: tier.config.selectedInstitute.provinces.map(p => p.name),
        scopeLabel: tier.config.selectedInstitute.shortName || tier.config.selectedInstitute.name || "Tuyến Viện",
        isMultiTier: true,
      };
    }
    if (tier?.id === "TW") {
      const all = getAllTierProvinces();
      if (all.length) return { mode: "tier-tw", provinces: all, scopeLabel: "Toàn quốc (TW)", isMultiTier: true };
    }
    const popProvs = [];
    const seen = new Set();
    for (const row of population || []) {
      const name = row[area + "Province"];
      const key = engine.normalize.address(name);
      if (key && !seen.has(key)) {
        seen.add(key);
        popProvs.push(name);
      }
    }
    return { mode: "population", provinces: popProvs, isMultiTier: popProvs.length > 1 };
  }
  function syncTt05Periods(periods, cutoff) {
    const select = $("lk-tt05-period");
    if (!select) return { period: "", defaultMismatch: false, afterCutoff: false };
    const previous = select.value;
    const reversed = [...periods].reverse();
    select.replaceChildren(...(reversed.length
      ? reversed.map(p => new Option(formatTt05Period(p), p))
      : [new Option("Chưa có kỳ TT05", "")]));
    const picked = pickDefaultTt05Period(periods, cutoff);
    if (manualTt05Period && previous && periods.includes(previous)) {
      select.value = previous;
    } else {
      manualTt05Period = false;
      select.value = picked.period;
    }
    const chosen = select.value;
    const endDate = quarterEndDate(chosen);
    return {
      period: chosen,
      endDate,
      defaultMismatch: !manualTt05Period && picked.mismatch,
      afterCutoff: Boolean(cutoff && endDate && endDate > cutoff),
    };
  }
  function rateCell(ratio) {
    if (ratio == null) return "–";
    const text = pct(ratio);
    if (ratio <= 1) return text;
    const span = element("span", null, "lk-rate-over");
    span.append(text, element("span", "vượt 100%", "lk-rate-over-tag"));
    return span;
  }
  function clearCascadeDom() {
    if ($("lk-cascade-source-banner")) $("lk-cascade-source-banner").textContent = "";
    const alerts = $("lk-cascade-alerts");
    if (alerts) {
      alerts.replaceChildren();
      alerts.hidden = true;
    }
    if ($("lk-source-reason")) {
      $("lk-source-reason").textContent = "";
      $("lk-source-reason").dataset.warn = "false";
    }
    if ($("lk-tt05-period-note")) {
      $("lk-tt05-period-note").textContent = "";
      $("lk-tt05-period-note").dataset.warn = "false";
    }
    $("lk-cascade-chart").replaceChildren();
    if ($("lk-cascade-defs")) $("lk-cascade-defs").replaceChildren();
    $("lk-cascade").replaceChildren();
    $("lk-cascade-note").textContent = "";
    state.cascade959595 = null;
  }
  function syncCascadeTier() {
    const hideCascade = isCascadeHidden();
    $("lk-cascade-section").hidden = hideCascade;
    const deathCascadeNote = $("lk-death-cascade-note");
    if (deathCascadeNote) deathCascadeNote.hidden = hideCascade;
    if (hideCascade) {
      clearCascadeDom();
      return;
    }
    if (!results) return;
    if (results.population) {
      populateFilters();
      renderCascade();
      return;
    }
    const currentRevision = revision;
    task("Đang tính chuỗi 95-95-95…", async () => {
      if (currentRevision !== revision || !results || isCascadeHidden() || results.population) return;
      const population = await request("cascade", { confirmed: [...confirmed] });
      if (currentRevision !== revision || !results) return;
      results.population = population;
      if (!isCascadeHidden()) {
        populateFilters();
        renderCascade();
      }
      status("Đã cập nhật chuỗi 95-95-95.");
    }, { queue: true });
  }
  function populateFilters(resetOptions = false) {
    if (isCascadeHidden() || !results?.population) return;
    const population = results.population;
    const area = $("lk-residence").value === "permanent" ? "perm" : "cur";
    const reset = ["lk-province", "lk-commune"];
    if (resetOptions) reset.forEach(id => { $(id).value = ""; });
    const places = (rows, field) => {
      const labels = new Map();
      for (const row of rows) {
        const name = row[area + field];
        const key = engine.normalize.address(name);
        if (key && !labels.has(key)) labels.set(key, name);
      }
      return [...labels].sort((a, b) => a[1].localeCompare(b[1], "vi"));
    };
    options($("lk-province"), places(population, "Province"));
    const province = $("lk-province").value;
    options($("lk-commune"), places(province ?
      population.filter(row => engine.normalize.address(row[area + "Province"]) === province) : population, "Commune"));
    options($("lk-sex"), distinct(population.map(row => row.sex)));
    options($("lk-age"), distinct(population.map(row => row.ageGroup)));
  }
  function renderCascade() {
    if (isCascadeHidden() || !results?.population) {
      $("lk-cascade-section").hidden = isCascadeHidden();
      clearCascadeDom();
      return;
    }
    $("lk-cascade-section").hidden = false;
    const filters = {
      residence: $("lk-residence").value,
      province: $("lk-province").value,
      commune: $("lk-commune").value,
      sex: $("lk-sex").value,
      ageGroup: $("lk-age").value,
    };
    const area = filters.residence === "permanent" ? "perm" : "cur";
    const scope = resolveCascadeScope(results.population, area);
    const tt05Api = window.HEADTT05;
    const periods = tt05Api?.getAvailablePeriods?.() || tt05Api?.engine?.getPeriods?.() || [];
    const periodState = syncTt05Periods(periods, state.cutoff);
    const periodLabel = formatTt05Period(periodState.period);

    const unsupportedDims = [];
    if (filters.commune) unsupportedDims.push("xã/phường");
    if (filters.sex) unsupportedDims.push("giới tính");
    if (filters.ageGroup) unsupportedDims.push("nhóm tuổi");

    let tt05Totals = null;
    if (tt05Api?.getTreatmentTotals && periodState.period) {
      tt05Totals = tt05Api.getTreatmentTotals({ provinces: scope.provinces, period: periodState.period });
    }

    let tt05Disabled = false;
    let disableReason = "";
    if (unsupportedDims.length) {
      tt05Disabled = true;
      disableReason = "Không dùng được TT05 khi đang lọc theo " + unsupportedDims.join(", ") + " (TT05 không chia theo các chiều này).";
    } else if (!periods.length || !tt05Api?.getTreatmentTotals) {
      tt05Disabled = true;
      disableReason = "Chưa có dữ liệu TT05 trong ứng dụng.";
    } else if (!tt05Totals?.hasData) {
      tt05Disabled = true;
      disableReason = scope.provinces.length === 1
        ? "Không có số liệu TT05 cho " + scope.provinces[0] + (periodLabel ? " (" + periodLabel + ")" : "") + "."
        : "Không có số liệu TT05 cho các tỉnh trong phạm vi" + (periodLabel ? " (" + periodLabel + ")" : "") + ".";
    }

    const sourceSelect = $("lk-treatment-source");
    const tt05Option = sourceSelect?.querySelector('option[value="tt05"]');
    if (tt05Option) tt05Option.disabled = tt05Disabled;
    let revertedMessage = "";
    if (tt05Disabled && sourceSelect?.value === "tt05") {
      sourceSelect.value = "linked";
      revertedMessage = "Đã tự quay về nguồn “Bản ghi sau ghép HIV INFO – HMED”: " + disableReason;
    }
    const useTt05 = !tt05Disabled && sourceSelect?.value === "tt05";

    const periodSelect = $("lk-tt05-period");
    if (periodSelect) periodSelect.disabled = !periods.length || unsupportedDims.length > 0;

    const reasonEl = $("lk-source-reason");
    if (reasonEl) {
      if (revertedMessage) {
        reasonEl.textContent = revertedMessage;
        reasonEl.dataset.warn = "true";
      } else if (tt05Disabled) {
        reasonEl.textContent = disableReason;
        reasonEl.dataset.warn = "true";
      } else if (useTt05 && tt05Totals.missingProvinces.length) {
        reasonEl.textContent = "Có số liệu TT05 cho " + tt05Totals.provinces.length + "/" +
          tt05Totals.requestedProvinces.length + " tỉnh (thiếu " + tt05Totals.missingProvinces.length + " tỉnh).";
        reasonEl.dataset.warn = "true";
      } else if (useTt05) {
        reasonEl.textContent = "Đang dùng TT05 " + periodLabel + " (" + tt05Totals.provinces.join(", ") + ").";
        reasonEl.dataset.warn = "false";
      } else {
        reasonEl.textContent = "Có sẵn TT05 " + periodLabel + " cho " + tt05Totals.provinces.length + "/" +
          tt05Totals.requestedProvinces.length + " tỉnh.";
        reasonEl.dataset.warn = "false";
      }
    }

    const cutoffVi = formatIsoVi(state.cutoff, state.cutoff || "–");
    const periodEndVi = formatIsoVi(periodState.endDate, periodState.endDate || "–");
    const periodNoteEl = $("lk-tt05-period-note");
    const periodMismatchMsg = periodState.defaultMismatch
      ? "Cảnh báo lệch kỳ: không có quý TT05 kết thúc ≤ ngày chốt " + cutoffVi + "; đang lấy quý mới nhất " + periodLabel + "."
      : periodState.afterCutoff
        ? "Cảnh báo lệch kỳ: kỳ " + periodLabel + " (kết thúc " + periodEndVi + ") sau ngày chốt " + cutoffVi + "."
        : "";
    if (periodNoteEl) {
      if (periodMismatchMsg) {
        periodNoteEl.textContent = periodMismatchMsg;
        periodNoteEl.dataset.warn = "true";
      } else if (periodState.period) {
        periodNoteEl.textContent = "Mặc định: quý gần nhất kết thúc ≤ ngày chốt (" + periodLabel + " · đến " + periodEndVi + ").";
        periodNoteEl.dataset.warn = "false";
      } else {
        periodNoteEl.textContent = "Chưa có quý TT05.";
        periodNoteEl.dataset.warn = "false";
      }
    }

    const value = engine.cascade959595({
      cutoffDate: state.cutoff,
      population: results.population,
      hivRecords: useTt05 ? bridge.getHivRecords() : undefined,
      estimate: $("lk-estimate").value,
      filters,
      treatmentSource: useTt05 ? {
        kind: "tt05",
        endDate: periodState.endDate,
        treated: tt05Totals.treated,
        viralTested: tt05Totals.viralTested,
        suppressed: tt05Totals.suppressed,
        period: tt05Totals.period,
        periodLabel: tt05Totals.periodLabel,
        provinces: tt05Totals.provinces,
        missingProvinces: tt05Totals.missingProvinces,
        units: tt05Totals.units,
      } : undefined,
    });

    const scopeProvsText = scope.provinces.length ? scope.provinces.join(", ") : "Tất cả tỉnh trong dữ liệu";
    const tt05ProvsText = useTt05
      ? (tt05Totals.provinces.join(", ") +
        (scope.isMultiTier || tt05Totals.missingProvinces.length
          ? " (" + tt05Totals.provinces.length + "/" + tt05Totals.requestedProvinces.length + " tỉnh có số liệu" +
            (tt05Totals.missingProvinces.length
              ? "; thiếu " + tt05Totals.missingProvinces.length + " tỉnh: " + tt05Totals.missingProvinces.join(", ")
              : "") + ")"
          : ""))
      : "";
    const linkedBreakdown = useTt05
      ? ""
      : "HMED: " + n(value.treatedHmed) + " · bổ sung từ HIV INFO (chưa có HMED): " + n(value.treatedHivInfo);
    const valueCutoffVi = formatIsoVi(value.cutoffDate, value.cutoffDate || "–");
    lastTreatmentSourceSummary = useTt05
      ? "Số báo cáo TT05 (Bảng 4) · Kỳ " + periodLabel + " · Số còn sống tại " + valueCutoffVi + " · Tỉnh: " + tt05ProvsText
      : "Bản ghi sau ghép HIV INFO – HMED (" + linkedBreakdown + ") · Phạm vi: " + scopeProvsText;

    const banner = $("lk-cascade-source-banner");
    if (banner) banner.textContent = "Nguồn số đang điều trị: " + lastTreatmentSourceSummary;

    const hasOver100 = [value.second95, value.coverage, value.third95].some(r => r != null && r > 1);
    const alertsHost = $("lk-cascade-alerts");
    if (alertsHost) {
      const alertLines = [];
      if (revertedMessage) alertLines.push(revertedMessage);
      if (value.arvUnknown) alertLines.push(n(value.arvUnknown) + " ca chưa xác định ARV tại " + valueCutoffVi + ".");
      if (useTt05) {
        alertLines.push(TT05_FIXED_NOTE);
        if (periodMismatchMsg) alertLines.push(periodMismatchMsg);
        if (hasOver100) {
          alertLines.push("Cảnh báo tỷ lệ vượt 100%: giữ nguyên số thực tính (không cắt về 100%) do khác biệt phạm vi nơi điều trị (TT05) và nơi cư trú (HIV INFO) hoặc lệch kỳ.");
        }
      }
      if (alertLines.length) {
        alertsHost.replaceChildren(...alertLines.map(line => element("p", line)));
        alertsHost.hidden = false;
      } else {
        alertsHost.replaceChildren();
        alertsHost.hidden = true;
      }
    }

    const chart = [
      ...(value.estimate ? [["Ước tính nhiễm HIV còn sống", value.estimate]] : []),
      ["Còn sống (HIV INFO) tại " + valueCutoffVi, value.aliveHivInfo],
      [useTt05 ? "Đang điều trị ARV (TT05 " + periodLabel + ")" : "Đang điều trị ARV", value.treated],
      [useTt05 ? "Có XN TLVR 12 tháng (TT05)" : "Có XN TLVR 12 tháng", value.viralTested],
      [useTt05 ? "Ức chế TLVR < 1.000 (TT05)" : "Ức chế TLVR < 1.000", value.suppressed],
    ];
    const max = Math.max(1, ...chart.map(([, count]) => count ?? 0));
    $("lk-cascade-chart").replaceChildren(...chart.map(([label, count]) => {
      const bar = element("div", null, "lk-bar");
      const track = element("div", null, "lk-bar-track");
      const fill = element("div", count == null ? "–" : n(count), "lk-bar-fill");
      fill.style.height = (count == null ? 0 : 100 * count / max) + "%";
      track.append(fill);
      bar.append(track, element("small", label));
      return bar;
    }));
    const a6Enabled = isA6Enabled();
    const defsHost = $("lk-cascade-defs");
    if (defsHost) {
      const defs = [
        ["Nguồn số đang điều trị ARV đang dùng", lastTreatmentSourceSummary],
        ["Mẫu số người nhiễm HIV còn sống", a6Enabled
          ? "Hồ sơ HIV INFO có ngày XNKĐ không sau ngày chốt và còn sống theo HIV INFO. Chỉ loại người tử vong theo HIV INFO; không dùng tử vong của HMED hay Sổ A6 để loại khỏi mẫu số."
          : "Hồ sơ HIV INFO có ngày XNKĐ không sau ngày chốt và còn sống theo HIV INFO. Chỉ loại người tử vong theo HIV INFO; không dùng tử vong của HMED để loại khỏi mẫu số."],
        ["95 thứ nhất (Biết tình trạng nhiễm)", "Số người nhiễm HIV còn sống theo HIV INFO ÷ Ước tính số người nhiễm HIV còn sống trong phạm vi lọc."],
        ["95 thứ hai (Đang điều trị ARV)", useTt05
          ? "Tử số lấy từ số báo cáo TT05 (Bảng 4, b4_dang_dt: hiện đang điều trị ARV cuối kỳ " + periodLabel + ") cho " + tt05ProvsText + ". Mẫu số: người nhiễm HIV còn sống theo HIV INFO. " + TT05_FIXED_NOTE
          : "Tử số chỉ gồm người đang điều trị ARV tại thời điểm chốt (" + linkedBreakdown + "): trạng thái HMED “Đang điều trị” và “Chuyển đến” (bổ sung hồ sơ HIV INFO ghi đang điều trị nếu chưa có HMED và không khớp nhiều). Người đã bỏ trị/mất dấu, chuyển đi, tử vong, chưa có đợt điều trị hoặc thiếu ngày khám không được tính. Mẫu số: người nhiễm HIV còn sống theo HIV INFO."],
        ["95 thứ ba (Ức chế TLVR < 1.000 bản sao/ml)", useTt05
          ? "Tử số lấy từ số báo cáo TT05 (Bảng 4, b4_tlvr12_ucche: ức chế TLVR 12 tháng, kỳ " + periodLabel + ") ÷ Tổng số đang điều trị ARV theo TT05 (b4_dang_dt). Độ phủ XN TLVR 12 tháng = b4_tlvr12_xn ÷ b4_dang_dt."
          : "Số người đang điều trị có kết quả XN TLVR gần nhất trong 12 tháng đến ngày chốt < 1.000 bản sao/ml (gồm Không phát hiện) ÷ Tổng số người đang điều trị ARV."],
      ];
      const list = element("dl", null, "lk-cascade-defs-list");
      for (const [term, desc] of defs) {
        list.append(element("dt", term), element("dd", desc));
      }
      defsHost.replaceChildren(list);
    }
    showTable("lk-cascade", ["Bước / chỉ số", "Số người", "Tỷ lệ", "Định nghĩa và giới hạn"], [
      ["Nguồn số đang điều trị", useTt05 ? "TT05 (Bảng 4)" : "HIV INFO – HMED", useTt05 ? periodLabel : "",
        useTt05
          ? "Số báo cáo TT05 (Bảng 4) · Kỳ " + periodLabel + " · Tỉnh: " + tt05ProvsText + "."
          : "Bản ghi sau ghép HIV INFO – HMED (" + linkedBreakdown + ") · Phạm vi: " + scopeProvsText + "."],
      ["0 · Người nhiễm HIV còn sống (HIV INFO)", n(value.aliveHivInfo), "", a6Enabled
        ? "Có ngày XNKĐ không sau ngày chốt và còn sống theo HIV INFO (chỉ loại tử vong theo HIV INFO; không trừ tử vong HMED/A6)."
        : "Có ngày XNKĐ không sau ngày chốt và còn sống theo HIV INFO (chỉ loại tử vong theo HIV INFO; không trừ tử vong HMED)."],
      ...(value.estimate ? [["95 thứ nhất · Biết tình trạng HIV", n(value.aliveHivInfo), rateCell(value.first95),
        "Mẫu số là ước tính " + n(value.estimate) + " người nhiễm HIV còn sống trong phạm vi lọc."]] : []),
      ["95 thứ hai · Đang điều trị ARV", value.treated == null ? "–" : n(value.treated), rateCell(value.second95),
        useTt05
          ? "Số báo cáo TT05 (Bảng 4, b4_dang_dt) · Kỳ " + periodLabel + " · Tỉnh: " + tt05ProvsText + ". " + TT05_FIXED_NOTE
          : linkedBreakdown + ". Chỉ tính HMED Đang điều trị hoặc Chuyển đến; không tính bỏ trị/mất dấu, chuyển đi, tử vong, chưa có đợt hoặc thiếu ngày khám. Mẫu số: còn sống theo HIV INFO."],
      ["Độ phủ xét nghiệm TLVR 12 tháng", value.viralTested == null ? "–" : n(value.viralTested), rateCell(value.coverage),
        useTt05
          ? "Số báo cáo TT05 (Bảng 4, b4_tlvr12_xn) ÷ Đang điều trị ARV TT05 (b4_dang_dt) · Kỳ " + periodLabel + "."
          : n(value.testedHmed) + " từ HMED • " + n(value.testedHivInfo) + " từ HIV INFO. Có " + n(value.interpretable) + " kết quả đọc được. Mẫu số là số đang điều trị."],
      ["95 thứ ba · Ức chế TLVR < 1.000 bản sao/ml", value.suppressed == null ? "–" : n(value.suppressed), rateCell(value.third95),
        useTt05
          ? "Số báo cáo TT05 (Bảng 4, b4_tlvr12_ucche) ÷ Đang điều trị ARV TT05 (b4_dang_dt) · Kỳ " + periodLabel + "."
          : "Dùng lần xét nghiệm gần ngày chốt nhất trong 12 tháng. Mẫu số là toàn bộ số đang điều trị."],
      ["TLVR < 200 / Không phát hiện", useTt05 ? "–" : n(value.below200) + " / " + n(value.undetected), "",
        useTt05
          ? "Bảng 4 TT05 không tách riêng ngưỡng < 200 và Không phát hiện."
          : "Không phát hiện được tính vào cả hai ngưỡng ức chế. Kết quả không có ngày nằm ngoài độ phủ."],
    ]);
    $("lk-cascade-note").textContent = "Nguồn số đang điều trị: " + lastTreatmentSourceSummary + " • Ngày chốt " + cutoffVi +
      " • " + n(value.missingDx) + " hồ sơ trong phạm vi lọc thiếu ngày xác nhận HIV. " +
      (useTt05
        ? TT05_FIXED_NOTE + (periodMismatchMsg ? " " + periodMismatchMsg : "")
        : a6Enabled
          ? "Đối soát tử vong A6/HMED hiển thị ở tab Tử vong A6 và không làm thay đổi mẫu số còn sống của chuỗi 95-95-95. Ngày xét nghiệm TLVR từ hai nguồn trùng nhau ưu tiên HMED."
          : "Đối soát tử vong HIV INFO – HMED hiển thị để rà soát hồ sơ và không làm thay đổi mẫu số còn sống của chuỗi 95-95-95. Ngày xét nghiệm TLVR từ hai nguồn trùng nhau ưu tiên HMED.");
    state.cascade959595 = {
      available: true,
      sourceKind: useTt05 ? "tt05" : "linked",
      sourceLabel: useTt05 ? "Số báo cáo TT05 (Bảng 4)" : "Bản ghi sau ghép HIV INFO – HMED",
      sourceSummary: lastTreatmentSourceSummary,
      cutoffDate: valueCutoffVi,
      periodLabel: useTt05 ? periodLabel : "",
      estimate: value.estimate ?? null,
      aliveHivInfo: value.aliveHivInfo ?? null,
      treated: value.treated ?? null,
      viralTested: value.viralTested ?? null,
      suppressed: value.suppressed ?? null,
      first95: value.first95 != null ? pct(value.first95) : "—",
      second95: value.second95 != null ? pct(value.second95) : "—",
      coverage: value.coverage != null ? pct(value.coverage) : "—",
      third95: value.third95 != null ? pct(value.third95) : "—",
      notes: [
        value.arvUnknown ? n(value.arvUnknown) + " ca chưa xác định ARV tại " + value.cutoffDate + "." : "",
        useTt05 ? TT05_FIXED_NOTE : "",
        periodMismatchMsg || "",
        useTt05 && hasOver100 ? "Tỷ lệ vượt 100% được giữ nguyên do khác biệt phạm vi nơi điều trị (TT05) và nơi cư trú (HIV INFO) hoặc lệch kỳ." : "",
      ].filter(Boolean),
    };
  }

  function deathMatches(row, scope) {
    if (!scope) return true;
    if (scope === "death") return row.deathEvidence;
    if (scope === "a6") return row.a6Idx != null;
    if (scope === "alerts") return row.communityDeath;
    if (scope === "verify") return row.deathEvidence && row.needsReview;
    if (scope === "lost") return !row.deathEvidence;
    return row.scenario === scope;
  }
  function clearA6DeathDom() {
    if ($("lk-death-results")) $("lk-death-results").hidden = true;
    for (const id of ["lk-death-kpis", "lk-death-actions", "lk-matrix", "lk-death-table"]) {
      $(id)?.replaceChildren();
    }
    if ($("lk-a6-notes")) $("lk-a6-notes").textContent = "";
  }
  function renderDeaths() {
    if (!isA6Enabled()) {
      clearA6DeathDom();
      return;
    }
    const summary = state.a6Summary;
    if (!summary) return;
    if ($("lk-death-results")) $("lk-death-results").hidden = false;
    const { cases, kpi, scenarios } = summary;
    cards("lk-death-kpis", [
      ["hiv-deaths", "Tử vong HIV INFO", kpi.hivDeaths], ["hmed-deaths", "Tử vong OPC", kpi.hmedDeaths],
      ["a6-matched", "Tử vong A6 đã ghép", kpi.a6Deaths], ["matched-three", "Khớp cả 3", kpi.matchedThree],
      ["death-discrepancies", "Số ca lệch cần xác minh", kpi.discrepancies],
      ["a6-unmatched", "Số dòng A6 không thuộc người nhiễm HIV theo kết quả ghép", summary.unmatchedA6],
    ]);
    const patterns = [
      ["Tử vong", "Tử vong", "Tử vong"], ["Còn sống", "Tử vong", "Tử vong"],
      ["Còn sống", "Đang quản lý", "Tử vong"], ["Tử vong", "Đang quản lý", "Chưa có"],
      ["Tử vong", "Tử vong", "Chưa có"], ["Còn sống", "Tử vong", "Chưa có"],
    ];
    const selected = $("lk-death-filter").value;
    $("lk-death-actions").replaceChildren(shortcut(
      "HIV INFO cần rà soát cập nhật tử vong", cases.filter(row => row.communityDeath).length,
      () => switchToDeaths("alerts", true), selected === "alerts",
    ));
    showTable("lk-matrix", ["Tình huống", "HIV INFO", "OPC", "A6", "Số ca", "Hướng xử lý"],
      Object.entries(engine.SCENARIO_ACTIONS), ([key, action]) => [
        key, ...patterns[Number(key.slice(2)) - 1],
        shortcut("Lọc " + key, scenarios[key], () => {
          $("lk-death-filter").value = key;
          renderDeaths();
          jump("lk-death-section");
        }, selected === key),
        action,
      ]);
    $("lk-a6-notes").textContent = "Số dòng chưa ghép gồm " + n(summary.ambiguousA6) +
      " dòng có nhiều ứng viên. Ngoài ngày chốt: " + n(summary.afterCutoffA6) + " dòng. " +
      "Các tình huống ngoài TH1–TH6 có trong danh sách rà soát.";
    showTable("lk-death-table", ["STT HIV / OPC", "Năm sinh / giới", "Xã/phường, tỉnh", "Tình huống",
      "HIV INFO", "OPC", "A6", "Trạng thái / ngày đề xuất", "Nhóm nguyên nhân HIV INFO", "Hướng xử lý"],
    cases.filter(row => deathMatches(row, selected)), row => {
      const { demo } = row;
      const details = (state, date) => [state, formatIsoVi(date, "")].filter(Boolean).join(" · ");
      const cause = row.proposedCause ? [
        row.proposedCause.label, row.vnGroup ? "Mã VN " + row.vnGroup : row.proposedCause.source,
        row.missingCause ? "Gợi ý bổ sung" : "Đối chiếu",
      ].filter(Boolean).join(" · ") : "";
      return [pairedValue(idH(row.hivIdx), idO(row.hmedIdx)), [demo.birthYear, demo.sex].filter(Boolean).join(" / "),
        demo.current || demo.permanent, row.scenario || "Khác",
        details(row.hivStatus, row.hivDate), details(row.hmedStatus, row.hmedDate), details(row.a6Status, row.a6Date),
        [row.targetStatus, formatIsoVi(row.standardDeathDate, ""), row.deathDateSource].filter(Boolean).join(" · "),
        cause, [row.action, ...row.flags].join(" · ")];
    });
  }

  function render() {
    renderOpc();
    const a6Enabled = isA6Enabled();
    $("lk-results").hidden = !results;
    $("lk-death-results").hidden = !results || !a6Enabled;
    const hideCascade = isCascadeHidden();
    $("lk-cascade-section").hidden = hideCascade;
    const deathCascadeNote = $("lk-death-cascade-note");
    if (deathCascadeNote) deathCascadeNote.hidden = hideCascade || !a6Enabled;
    if (results) {
      renderSummary();
      if (!hideCascade && results.population) {
        populateFilters();
        renderCascade();
      } else {
        clearCascadeDom();
      }
      renderComparison();
      renderOpcDeaths();
      renderDeaths();
    } else {
      for (const id of ["lk-comparison", "lk-mismatch", "lk-unmatched", "lk-death-table", "lk-matrix", "lk-death-actions", "lk-opc-death-kpis", "lk-opc-death-table"]) {
        $(id)?.replaceChildren();
      }
      if ($("lk-opc-death-section")) $("lk-opc-death-section").hidden = true;
      clearCascadeDom();
      if (a6Enabled) {
        cards("lk-death-kpis", [
          ["hiv-deaths", "Tử vong HIV INFO"], ["hmed-deaths", "Tử vong OPC"], ["a6-matched", "Tử vong A6 đã ghép"],
          ["matched-three", "Khớp cả 3"], ["death-discrepancies", "Số ca lệch cần xác minh"],
          ["a6-unmatched", "Số dòng A6 không thuộc người nhiễm HIV theo kết quả ghép"],
        ]);
      } else {
        clearA6DeathDom();
      }
    }
    displayControls();
  }
  function syncA6Tier() {
    const enabled = isA6Enabled();
    const tabA6 = $("tabA6");
    if (tabA6) {
      tabA6.hidden = !enabled;
      tabA6.classList.toggle("tier-hidden", !enabled);
      if (!enabled && tabA6.classList.contains("active")) {
        const tabLinkage = $("tabLinkage");
        if (tabLinkage && !tabLinkage.hidden) tabLinkage.click();
        else document.querySelector("#tabs [data-tab]:not([hidden])")?.click();
      }
    }
    if ($("lk-a6-picker")) $("lk-a6-picker").hidden = !enabled;
    if ($("lk-pick-a6")) $("lk-pick-a6").hidden = !enabled;
    if ($("lk-clear-a6")) $("lk-clear-a6").hidden = !enabled;
    if ($("lk-run")) {
      $("lk-run").textContent = enabled
        ? "Tiến hành Ghép nối & Đối soát 3 bên"
        : "Tiến hành Ghép nối HIV INFO – OPC";
    }
    if ($("lk-rule-a6-merge")) $("lk-rule-a6-merge").hidden = !enabled;
    if ($("lk-rule-death-priority")) {
      $("lk-rule-death-priority").textContent = enabled
        ? "Ngày tử vong đề xuất ưu tiên Sổ A6, HMED rồi HIV INFO. Kiểm tra tình trạng sống còn và giấy tờ trước khi cập nhật hệ thống nguồn."
        : "Ngày tử vong đề xuất ưu tiên HMED rồi HIV INFO. Kiểm tra tình trạng sống còn và giấy tờ trước khi cập nhật hệ thống nguồn.";
    }
    if (!enabled) {
      const hadA6 = a6Files.length > 0 || Boolean(state.a6Summary?.kpi?.a6Deaths);
      a6Files = [];
      if ($("lk-a6")) $("lk-a6").value = "";
      syncSources();
      if (hadA6 && results) {
        invalidate();
      }
    }
    syncTabs();
  }
  function syncTabs() {
    const linkage = $("tabLinkage").classList.contains("active");
    const a6 = isA6Enabled() && $("tabA6").classList.contains("active");
    root.hidden = !linkage && !a6;
    $("lk-linkage").hidden = !linkage;
    $("lk-a6-panel").hidden = !a6;
    if (linkage && results?.population && !isCascadeHidden()) renderCascade();
  }
  const tabs = new MutationObserver(syncTabs);
  for (const id of ["tabLinkage", "tabA6"]) tabs.observe($(id), { attributes: true, attributeFilter: ["class"] });

  function applyHmedWorkerResult(loaded, notice = null) {
    hmedFileEntries = Array.isArray(loaded.files) ? loaded.files : [];
    hmedNames = hmedFileEntries.map(f => f.name);
    lastHmedNotice = notice || { accepted: [], skipped: [], rejected: [] };
    state.hmed = loaded.hmed;
    if (state.hmed?.meta) {
      state.hmed.meta.fileEntries = hmedFileEntries;
      state.hmed.meta.lastNotice = lastHmedNotice;
    }
    setCutoff(loaded.cutoff || bridge.getCutoffDate());
    syncSources();
    renderHmedFilesUi();
    const provs = state.hmed?.meta?.provinces || [];
    options($("lk-local"), provs, "Chưa chọn");
    $("lk-local-field").hidden = provs.length < 2;
    if ($("lk-local-field").hidden) $("lk-local").value = "";
    invalidate();
  }

  function handleHmedFiles(fileList, { mode = "replace" } = {}) {
    const files = [...(fileList || [])];
    if (!files.length) return;
    return task("Đang chuẩn bị đọc HMED…", async () => {
      try {
        const loaded = await request("load", {
          files,
          mode,
          cutoff: manualCutoff ? state.cutoff : "",
          fallback: bridge.getCutoffDate(),
        });
        const notice = {
          accepted: loaded.accepted || [],
          skipped: loaded.skipped || [],
          rejected: loaded.rejected || [],
        };
        applyHmedWorkerResult(loaded, notice);
        if (notice.accepted.length === 0 && notice.rejected.length > 0 && notice.skipped.length === 0) {
          status("Không nạp được tệp HMED nào: " + notice.rejected.map(r => r.name + " (" + r.reason + ")").join("; "), true);
        } else if (notice.accepted.length === 0 && notice.skipped.length > 0) {
          status("Đã bỏ qua " + n(notice.skipped.length) + " tệp trùng: " + notice.skipped.map(s => s.name).join(", ") + ".");
        } else {
          const parts = [formatHmedSummaryText(state.hmed)];
          if (notice.skipped.length) parts.push("bỏ qua " + n(notice.skipped.length) + " tệp trùng");
          if (notice.rejected.length) parts.push("từ chối " + n(notice.rejected.length) + " tệp sai cấu trúc");
          status(parts.join(" · ") + ".");
        }
      } catch (error) {
        if ($("lk-hmed")) $("lk-hmed").value = "";
        if ($("lk-hmed-add")) $("lk-hmed-add").value = "";
        throw error;
      } finally {
        if ($("lk-hmed")) $("lk-hmed").value = "";
        if ($("lk-hmed-add")) $("lk-hmed-add").value = "";
      }
    }, { queue: true });
  }

  function removeHmedFile(fileId) {
    if (!fileId) return;
    return task("Đang cập nhật dữ liệu sau khi gỡ file…", async () => {
      const removed = hmedFileEntries.find(f => f.id === fileId);
      if (!removed) return;
      const loaded = await request("removeHmedFile", {
        fileId,
        cutoff: manualCutoff ? state.cutoff : "",
        fallback: bridge.getCutoffDate(),
      });
      applyHmedWorkerResult(loaded, { accepted: [], skipped: [], rejected: [] });
      status(hmedFileEntries.length
        ? "Đã gỡ " + (removed?.name || "file") + ". " + formatHmedSummaryText(state.hmed) + "."
        : "Đã gỡ tất cả tệp HMED.");
    }, { queue: true });
  }

  function clearHmedFiles() {
    if (!hmedFileEntries.length) return;
    return task("Đang gỡ tất cả tệp HMED…", async () => {
      if (!hmedFileEntries.length) return;
      const loaded = await request("clearHmedFiles", { fallback: bridge.getCutoffDate() });
      applyHmedWorkerResult(loaded, { accepted: [], skipped: [], rejected: [] });
      status("Đã gỡ tất cả tệp HMED.");
    }, { queue: true });
  }

  function bindHmedDropzone(el) {
    if (!el) return;
    el.addEventListener("dragover", ev => {
      ev.preventDefault();
      el.classList.add("lk-dragover");
    });
    el.addEventListener("dragleave", ev => {
      if (!el.contains(ev.relatedTarget)) el.classList.remove("lk-dragover");
    });
    el.addEventListener("drop", ev => {
      ev.preventDefault();
      el.classList.remove("lk-dragover");
      const files = ev.dataTransfer?.files;
      if (files && files.length) handleHmedFiles(files, { mode: "append" });
    });
  }

  $("lk-pick-hmed").onclick = () => { $("lk-hmed").value = ""; $("lk-hmed").click(); };
  if ($("lk-add-hmed")) $("lk-add-hmed").onclick = () => { $("lk-hmed-add").value = ""; $("lk-hmed-add").click(); };
  if ($("lk-add-hmed-inline")) $("lk-add-hmed-inline").onclick = () => { $("lk-hmed-add").value = ""; $("lk-hmed-add").click(); };
  if ($("lk-clear-hmed")) $("lk-clear-hmed").onclick = () => clearHmedFiles();
  if ($("lk-hmed-files-list")) {
    $("lk-hmed-files-list").addEventListener("click", ev => {
      const btn = ev.target.closest("button[data-remove-hmed-file]");
      if (btn && !btn.disabled) removeHmedFile(btn.dataset.removeHmedFile);
    });
  }
  bindHmedDropzone($("lk-hmed-dropzone"));
  bindHmedDropzone($("lk-hmed-files-panel"));
  $("lk-pick-a6").onclick = () => { if (!isA6Enabled()) return; $("lk-a6").value = ""; $("lk-a6").click(); };
  $("lk-hmed").onchange = event => handleHmedFiles(event.target.files, { mode: "replace" });
  if ($("lk-hmed-add")) $("lk-hmed-add").onchange = event => handleHmedFiles(event.target.files, { mode: "append" });

  Object.defineProperty(window, "HEADLinkUI", {
    value: Object.freeze({
      pickHmed: () => {
        if (busy) { status("Đang xử lý, vui lòng đợi"); return; }
        $("lk-hmed").value = ""; $("lk-hmed").click();
      },
      addHmed: () => {
        if (busy) { status("Đang xử lý, vui lòng đợi"); return; }
        $("lk-hmed-add").value = ""; $("lk-hmed-add").click();
      },
      loadHmedFiles: (files, opts) => handleHmedFiles(files, opts),
      removeHmedFile: fileId => removeHmedFile(fileId),
      clearHmedFiles: () => clearHmedFiles(),
      getHmedFiles: () => hmedFileEntries.map(f => ({ ...f })),
      getLastHmedNotice: () => lastHmedNotice,
      formatHmedSummary: () => formatHmedSummaryText(state.hmed),
      isBusy: () => busy,
      whenIdle: () => taskTail,
    }),
  });
  function selectA6(files) {
    if (!isA6Enabled()) {
      a6Files = [];
      if ($("lk-a6")) $("lk-a6").value = "";
      syncSources();
      return;
    }
    a6Files = files;
    syncSources();
    invalidate();
    status(files.length ? "Đã chọn Sổ A6. Tệp sẽ được đọc khi thực hiện ghép nối." : "Đã bỏ chọn Sổ A6.");
  }
  $("lk-a6").onchange = event => selectA6([...event.target.files]);
  $("lk-clear-a6").onclick = () => {
    $("lk-a6").value = "";
    selectA6([]);
  };
  $("lk-cutoff").onchange = () => {
    const rawValue = $("lk-cutoff").value;
    if (!busy) {
      const value = engine.normalize.date(rawValue);
      const fallback = state.hmed?.meta.maxVisitDate || bridge.getCutoffDate();
      const cutoff = value || fallback;
      $("lk-cutoff").value = cutoff;
      if (cutoff === state.cutoff) {
        manualCutoff = Boolean(value);
        return;
      }
    }
    task("Đang áp dụng ngày chốt…", async () => {
      const value = engine.normalize.date(rawValue);
      const fallback = state.hmed?.meta.maxVisitDate || bridge.getCutoffDate();
      const cutoff = value || fallback;
      const previous = state.cutoff;
      $("lk-cutoff").value = cutoff;
      if (cutoff === previous) {
        manualCutoff = Boolean(value);
        return;
      }
      try {
        if (state.hmed) state.hmed = await request("classify", { cutoff });
        manualCutoff = Boolean(value);
        setCutoff(cutoff);
        invalidate();
        status("Đã đổi ngày chốt. Hãy ghép lại để cập nhật đối soát.");
      } catch (error) {
        setCutoff(previous);
        throw error;
      }
    }, { queue: true });
  };
  $("lk-local").onchange = () => {
    invalidate();
    status("Đã chọn tỉnh tham chiếu. Hãy ghép lại để cập nhật số liệu.");
  };
  $("lk-run").onclick = () => task("Đang chuẩn bị ghép nối…", async () => {
    const a6Enabled = isA6Enabled();
    const activeA6Files = a6Enabled ? a6Files : [];
    if (!bridge.getHivRecords().length || !(state.hmed || activeA6Files.length) || !state.cutoff) {
      status("Chưa đủ nguồn dữ liệu hoặc ngày chốt để ghép nối.", true);
      return;
    }
    const currentRevision = revision;
    const value = await request("link", {
      hiv: bridge.getHivRecords().map(row => row._raw || row),
      dataCutoff: bridge.getCutoffDate(),
      files: activeA6Files, cutoff: state.cutoff, localProvince: $("lk-local").value,
      includeCascade: !isCascadeHidden(),
      includeA6: a6Enabled,
      sources: {
        hiv: bridge.getHivSourceName(),
        hmed: hmedNames,
        ...(a6Enabled ? { a6: activeA6Files.map(file => file.name) } : {}),
      },
    });
    if (currentRevision !== revision) {
      worker?.postMessage({ action: "reset" });
      status("Dữ liệu đã thay đổi trong lúc ghép nối. Hãy ghép lại.", true);
      return;
    }
    state.link = value.link;
    state.combined = value.combined;
    state.a6Summary = value.a6Summary;
    confirmed.clear();
    results = { ...value, byOpc: new Map(value.comparisons.map(pair => [pair.hmedIdx, pair])) };
    $("lk-match-filter").value = "";
    $("lk-death-filter").value = "";
    render();
    publish();
    status("Đã ghép " + n(value.link.pairs.length) + " cặp HIV INFO–OPC trong " +
      (value.elapsed / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + " giây.");
  }, { queue: true, dedupeKey: "link", busyMessage: "Đang xử lý, vui lòng đợi" });

  const exportNames = {
    reconciliation: "HEAD_Danh_sach_doi_soat",
    warnings: "HEAD_Ca_chua_khop_Canh_bao",
    combined: "HEAD_Bo_du_lieu_chung",
    deaths: "HEAD_Doi_soat_tu_vong_A6",
  };
  const dialog = $("lk-export-confirm");
  let pendingExport = null;
  function runConfirmedExport() {
    const job = pendingExport;
    pendingExport = null;
    if (!job) return;
    task("Đang chuẩn bị xuất đối soát…", async () => {
      if (job.revision !== revision || !results) {
        status("Dữ liệu đã thay đổi trong lúc xuất. Hãy ghép lại rồi xuất lại.", true);
        return;
      }
      const bytes = await request("export", {
        kind: job.kind,
        includeA6: isA6Enabled(),
        treatmentSourceNote: lastTreatmentSourceSummary,
      });
      if (job.revision !== revision || !results) {
        status("Dữ liệu đã thay đổi trong lúc xuất. Hãy ghép lại rồi xuất lại.", true);
        return;
      }
      const filename = exportNames[job.kind] + "_" + engine.normalize.date(new Date()) + ".xlsx";
      if (await bridge.saveFile(filename, bytes)) status("Đã gửi tệp Excel để lưu.");
      else status("Đã hủy lưu tệp.");
    }, { queue: true });
  }
  dialog.querySelector('button[value="cancel"]').onclick = () => {
    pendingExport = null;
    dialog.close("cancel");
  };
  $("lk-export-save").onclick = () => {
    dialog.close("save");
    runConfirmedExport();
  };
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    if (dialog.returnValue === "save") runConfirmedExport();
    else pendingExport = null;
  });
  for (const button of root.querySelectorAll("[data-lk-export]")) {
    button.onclick = () => {
      if (!isIdentifiedExportAllowed()) {
        status("Tuyến hiện tại không cho phép xuất danh sách có định danh.", true);
        return;
      }
      const kind = button.dataset.lkExport;
      if (kind === "deaths" && !isA6Enabled()) {
        status("Tuyến hiện tại không sử dụng Sổ A6.", true);
        return;
      }
      if (!results) {
        status("Chưa có kết quả ghép nối để xuất.", true);
        return;
      }
      pendingExport = { kind, revision };
      dialog.returnValue = "";
      if (!dialog.open) dialog.showModal();
    };
  }

  $("lk-match-filter").onchange = renderComparison;
  $("lk-reset-comparison").onclick = () => setComparison("");
  $("lk-death-filter").onchange = renderDeaths;
  $("lk-residence").onchange = () => { populateFilters(true); renderCascade(); };
  $("lk-province").onchange = () => { $("lk-commune").value = ""; populateFilters(); renderCascade(); };
  for (const id of ["lk-commune", "lk-sex", "lk-age", "lk-estimate"]) $(id).onchange = renderCascade;
  if ($("lk-treatment-source")) $("lk-treatment-source").onchange = renderCascade;
  if ($("lk-tt05-period")) $("lk-tt05-period").onchange = () => { manualTt05Period = true; renderCascade(); };

  document.addEventListener("head:tier-selected", () => {
    syncA6Tier();
    syncCascadeTier();
    if (results) {
      renderSummary();
      renderOpcDeaths();
      renderDeaths();
    } else {
      render();
    }
    displayControls();
  });
  document.addEventListener("head:hiv-ready", () => {
    if (!manualCutoff && !state.hmed?.meta.maxVisitDate) setCutoff(bridge.getCutoffDate());
    syncSources();
    invalidate();
    status(state.hmed || (isA6Enabled() && a6Files.length) ? "HIV INFO đã cập nhật. Hãy thực hiện ghép nối." : "HIV INFO đã sẵn sàng.");
  });
  document.addEventListener("head:tt05-updated", () => {
    if (isCascadeHidden()) return;
    if (results?.population) {
      renderCascade();
      return;
    }
    const tt05Api = window.HEADTT05;
    const periods = tt05Api?.getAvailablePeriods?.() || tt05Api?.engine?.getPeriods?.() || [];
    syncTt05Periods(periods, state.cutoff);
    const periodSelect = $("lk-tt05-period");
    if (periodSelect) periodSelect.disabled = !periods.length;
    const tt05Option = $("lk-treatment-source")?.querySelector('option[value="tt05"]');
    if (tt05Option) tt05Option.disabled = !periods.length || !tt05Api?.getTreatmentTotals;
  });
  setCutoff(bridge.getCutoffDate());
  syncSources();
  renderHmedFilesUi();
  syncA6Tier();
  render();
  publish();
})();
