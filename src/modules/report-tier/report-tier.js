(() => {
  "use strict";

  const core = window.HEADNd30Core;
  if (!core) {
    throw new Error("Thiếu module lõi NĐ30 (window.HEADNd30Core) trước report-tier.js.");
  }

  const {
    PHCR_DISCLAIMER,
    PRINT_WIDTH,
    fmtInt,
    fmtDec,
    fmtDateStamp,
    formatNd30DateBlank,
    formatCutoffDdMmYyyy,
    formatQuarterVi,
    normalizeDisplayDatesVi,
    excelDateCell,
    aoaToSheetVi,
    sanitizeSheetName,
    runXml,
    pXml,
    headingXml,
    subHeadingXml,
    cellXml,
    tableXml,
    trXml,
    buildNd30HeaderParts,
    buildBlankBoxXml,
    buildNd30SignatureParts,
    buildWordChartParagraphXml,
    patchXlsxReportBytes,
    wrapDocumentXml,
    packDocx,
  } = core;

  const CENTRALLY_GOVERNED_CITIES = new Set([
    "ha noi",
    "hai phong",
    "da nang",
    "hue",
    "can tho",
    "ho chi minh",
  ]);

  function normKey(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "d")
      .toLowerCase()
      .replace(/^(?:thanh pho|tp\.?|tinh)\s+/, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function cleanSpaces(str) {
    return String(str ?? "").replace(/\s+/g, " ").trim();
  }

  function slugifyAscii(str, fallback = "VIEN") {
    const clean = String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    return clean || fallback;
  }

  function formatProvinceSubject(provinceName) {
    const clean = cleanSpaces(provinceName);
    if (!clean || clean === "Không xác định") return "tỉnh …";
    if (/^(?:tỉnh|thành phố|tp\.?)\s+/i.test(clean)) return clean;
    if (CENTRALLY_GOVERNED_CITIES.has(normKey(clean))) return "thành phố " + clean;
    return "tỉnh " + clean;
  }

  function formatProvinceUpper(provinceName) {
    const clean = cleanSpaces(provinceName);
    if (!clean || clean === "Không xác định") return "TỈNH/TP …";
    return clean.toLocaleUpperCase("vi-VN");
  }

  function splitHeaderLines(text, maxChars = 24) {
    const clean = cleanSpaces(text).toLocaleUpperCase("vi-VN");
    if (!clean) return [""];
    if (clean.length <= maxChars) return [clean];
    const words = clean.split(" ");
    let bestSplit = -1;
    let bestDiff = Infinity;
    for (let i = 1; i < words.length; i++) {
      const left = words.slice(0, i).join(" ");
      const right = words.slice(i).join(" ");
      const diff = Math.abs(left.length - right.length);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestSplit = i;
      }
    }
    if (bestSplit > 0) {
      return [words.slice(0, bestSplit).join(" "), words.slice(bestSplit).join(" ")];
    }
    return [clean];
  }

  function defaultHeaderConfig(tier, opts = {}) {
    const t = String(tier || "TINH").toUpperCase();
    const inst = opts.institute || null;
    if (t === "XA") {
      return {
        parentAgency: "ỦY BAN NHÂN DÂN XÃ/PHƯỜNG ......",
        issuingAgency: "TRẠM Y TẾ XÃ/PHƯỜNG ......",
        signerTitle: "TRƯỞNG TRẠM",
        docNumberText: "Số:        /BC-TYT",
        place: "......",
      };
    }
    if (t === "VIEN") {
      return {
        parentAgency: "BỘ Y TẾ",
        issuingAgency: cleanSpaces(inst?.name || "VIỆN KHU VỰC").toLocaleUpperCase("vi-VN"),
        signerTitle: "VIỆN TRƯỞNG",
        docNumberText: "Số:        /BC-…",
        place: "......",
      };
    }
    if (t === "TW") {
      return {
        parentAgency: "BỘ Y TẾ",
        issuingAgency: "CỤC PHÒNG BỆNH",
        signerTitle: "CỤC TRƯỞNG",
        docNumberText: "Số:        /BC-PB",
        place: "......",
      };
    }
    return {
      parentAgency: "SỞ Y TẾ ......",
      issuingAgency: "TRUNG TÂM KIỂM SOÁT BỆNH TẬT",
      signerTitle: "GIÁM ĐỐC",
      docNumberText: "Số:        /BC-KSBT",
      place: "......",
    };
  }

  function getExportFilename(rawPayload, ext = "docx") {
    const p = rawPayload || {};
    const tier = String(p.tier || "TINH").toUpperCase();
    const stamp = fmtDateStamp(p.exportDateObj);
    const e = String(ext || "docx").replace(/^\./, "");
    if (tier === "VIEN") {
      const instSlug = slugifyAscii(p.institute?.id || p.institute?.shortName || p.institute?.name || "VIEN", "VIEN");
      return `Bao_cao_HIV_khu_vuc_${instSlug}_${stamp}.${e}`;
    }
    if (tier === "TW") {
      return `Bao_cao_HIV_toan_quoc_${stamp}.${e}`;
    }
    return `Bao_cao_HIV_tuyen_tinh_${stamp}.${e}`;
  }

  function formatSourceLine(info) {
    const parts = [];
    parts.push(info.hivSourceName ? `HIV INFO (${info.hivSourceName})` : "HIV INFO");
    if (info.hmedLinked) parts.push("HMED (đã nạp và ghép nối)");
    else if (info.hmedLoaded) parts.push("HMED (đã nạp)");
    if (info.tt05Loaded) parts.push("TT05 (đã nạp)");
    return parts.join("; ");
  }

  // Strictly whitelisted model builder: ignores any extraneous/PII fields on rawPayload
  function buildModel(rawPayload) {
    const p = rawPayload || {};
    const tier = ["TINH", "VIEN", "TW"].includes(String(p.tier || "").toUpperCase())
      ? String(p.tier).toUpperCase()
      : "TINH";
    const provinceName = cleanSpaces(p.provinceName || "Không xác định");
    const institute = p.institute
      ? {
          id: cleanSpaces(p.institute.id || ""),
          name: cleanSpaces(p.institute.name || ""),
          shortName: cleanSpaces(p.institute.shortName || ""),
          regionLabel: cleanSpaces(p.institute.regionLabel || ""),
          provinceCount: Number(p.institute.provinceCount || 0),
        }
      : null;
    const defaults = defaultHeaderConfig(tier, { provinceName, institute });
    const ov = p.headerOverride || {};
    const parentAgency = cleanSpaces(ov.parentAgency) || defaults.parentAgency;
    const issuingAgency = cleanSpaces(ov.issuingAgency) || defaults.issuingAgency;
    const signerTitle = cleanSpaces(ov.signerTitle) || defaults.signerTitle;
    const place = cleanSpaces(ov.place) || defaults.place;

    const exportDateObj =
      p.exportDateObj instanceof Date && !Number.isNaN(p.exportDateObj.getTime())
        ? p.exportDateObj
        : new Date();

    const rawInfo = p.info || {};
    const milestoneDateFormatted = formatCutoffDdMmYyyy(rawInfo.milestoneDate, rawInfo.milestoneIso);
    const dataCutoffDateFormatted = formatCutoffDdMmYyyy(rawInfo.dataCutoffDate, rawInfo.dataCutoffIso);
    const filters = Array.isArray(rawInfo.filters)
      ? rawInfo.filters
          .filter((pair) => Array.isArray(pair) && pair.length >= 2)
          .map(([k, v]) => [cleanSpaces(k), cleanSpaces(v)])
      : [];

    const info = {
      hivSourceName: cleanSpaces(rawInfo.hivSourceName || ""),
      hmedLoaded: Boolean(rawInfo.hmedLoaded),
      hmedLinked: Boolean(rawInfo.hmedLinked),
      tt05Loaded: Boolean(rawInfo.tt05Loaded),
      dataCutoffDate: dataCutoffDateFormatted,
      periodLabel: normalizeDisplayDatesVi(cleanSpaces(rawInfo.periodLabel || "—")),
      comparisonLabel: normalizeDisplayDatesVi(cleanSpaces(rawInfo.comparisonLabel || "")),
      milestoneDate: milestoneDateFormatted,
      filters,
      filtersText: filters.length
        ? normalizeDisplayDatesVi(filters.map(([k, v]) => `${k}: ${v}`).join("; "))
        : "Toàn bộ dữ liệu trong phạm vi tuyến",
      secondaryRemovedInScope: Number(rawInfo.secondaryRemovedInScope || 0),
      secondaryRemovedTotal: Number(rawInfo.secondaryRemovedTotal || 0),
      dupTotal: Number(rawInfo.dupTotal || 0),
      dupCCCD: Number(rawInfo.dupCCCD || 0),
      dupCMND: Number(rawInfo.dupCMND || 0),
      dupXNKD: Number(rawInfo.dupXNKD || 0),
      dupSuspectTotal: rawInfo.dupSuspectTotal != null ? Number(rawInfo.dupSuspectTotal) : null,
      dupSuspectDetail: cleanSpaces(rawInfo.dupSuspectDetail || ""),
      dupHtnsg: Number(rawInfo.dupHtnsg || 0),
      dupHtnsgGroups: Number(rawInfo.dupHtnsgGroups || 0),
      dedupUnmergedCount: Number(rawInfo.dedupUnmergedCount || 0),
    };
    info.sourceLine = formatSourceLine(info);

    const rk = p.kpis || {};
    const alive = Number(rk.alive || 0);
    const artN = Number(rk.artN || 0);
    const artPct = cleanSpaces(rk.artPct) || (alive ? ((100 * artN) / alive).toFixed(1).replace(".", ",") + "%" : "—");
    const popVal = rk.popVal != null && Number.isFinite(Number(rk.popVal)) && Number(rk.popVal) > 0 ? Number(rk.popVal) : null;
    const ratePer100k = cleanSpaces(rk.ratePer100k) || (popVal ? ((1e5 * alive) / popVal).toFixed(1).replace(".", ",") : "—");
    const kpis = {
      total: Number(rk.total || 0),
      alive,
      dead: Number(rk.dead || 0),
      unknown: Number(rk.unknown || 0),
      new12: Number(rk.new12 || 0),
      new12Range: normalizeDisplayDatesVi(cleanSpaces(rk.new12Range || "")),
      popVal,
      popSource: cleanSpaces(rk.popSource || ""),
      ratePer100k,
      artN,
      artPct,
      artDisplay: `${fmtInt(artN)} (${artPct})`,
      connected: rk.connected != null ? Number(rk.connected) : null,
      missingDx: Number(rk.missingDx || 0),
      missingArvStart: Number(rk.missingArvStart || 0),
      artUnknown: Number(rk.artUnknown || 0),
      notes: normalizeDisplayDatesVi(cleanSpaces(rk.notes || "")),
    };

    const rc = p.comparison || {};
    const normLevel = (lv) =>
      lv && lv.hasData
        ? {
            hasData: true,
            label: cleanSpaces(lv.label || ""),
            alive: Number(lv.alive || 0),
            dead: Number(lv.dead || 0),
            refDateLabel: lv.refDateLabel ? formatCutoffDdMmYyyy(lv.refDateLabel, lv.refDate || "") : "",
            diffDays: Number(lv.diffDays || 0),
          }
        : null;
    const comparison = {
      mode: tier,
      title: cleanSpaces(rc.title || ""),
      localLabel: cleanSpaces(rc.localLabel || (tier === "TINH" ? provinceName : tier === "VIEN" ? (institute?.shortName || institute?.name || "Khu vực") : "Toàn quốc")),
      localAlive: rc.localAlive != null ? Number(rc.localAlive) : kpis.alive,
      localDead: rc.localDead != null ? Number(rc.localDead) : kpis.dead,
      milestoneDate: formatCutoffDdMmYyyy(rc.milestoneDate || info.milestoneDate, ""),
      national: normLevel(rc.national),
      region: tier === "TINH" ? normLevel(rc.region) : null,
      missing: Boolean(rc.missing),
      missingNote: normalizeDisplayDatesVi(cleanSpaces(rc.missingNote || "")),
      periodNote: normalizeDisplayDatesVi(cleanSpaces(rc.periodNote || "")),
      warnNote: normalizeDisplayDatesVi(cleanSpaces(rc.warnNote || "")),
    };

    const sanitizeTable = (tbl) => ({
      headers: Array.isArray(tbl?.headers) ? tbl.headers.map((h) => cleanSpaces(h)) : [],
      rows: Array.isArray(tbl?.rows)
        ? tbl.rows.map((row) =>
            Array.isArray(row) ? row.map((cell) => (typeof cell === "number" ? cell : cleanSpaces(cell))) : [],
          )
        : [],
    });

    const yearly5 =
      tier === "TINH"
        ? {
            comparisonLabel: cleanSpaces(p.yearly5?.comparisonLabel || info.comparisonLabel),
            overview: sanitizeTable(p.yearly5?.overview),
            bySex: sanitizeTable(p.yearly5?.bySex),
            byRoute: sanitizeTable(p.yearly5?.byRoute),
            byRisk: sanitizeTable(p.yearly5?.byRisk),
          }
        : null;

    const distribution =
      tier === "TINH"
        ? {
            byRegion: Array.isArray(p.distribution?.byRegion)
              ? p.distribution.byRegion.map((r) => ({
                  name: cleanSpaces(r.name || "Không xác định"),
                  total: Number(r.total || 0),
                  alive: Number(r.alive || 0),
                  dead: Number(r.dead || 0),
                  pct: cleanSpaces(r.pct || (kpis.total ? ((100 * Number(r.total || 0)) / kpis.total).toFixed(1).replace(".", ",") + "%" : "—")),
                }))
              : [],
            top5Communes: Array.isArray(p.distribution?.top5Communes)
              ? p.distribution.top5Communes.slice(0, 5).map((r) => ({
                  name: cleanSpaces(r.name || "Không xác định"),
                  total: Number(r.total || 0),
                  alive: Number(r.alive || 0),
                  dead: Number(r.dead || 0),
                }))
              : [],
          }
        : null;

    const provinceTable =
      tier === "VIEN" || tier === "TW"
        ? {
            rows: Array.isArray(p.provinceTable?.rows)
              ? p.provinceTable.rows.map((r) => ({
                  province: cleanSpaces(r.province || "Không xác định"),
                  total: Number(r.total || 0),
                  alive: Number(r.alive || 0),
                  dead: Number(r.dead || 0),
                  new12: Number(r.new12 || 0),
                  ratePer100k: cleanSpaces(r.ratePer100k || "—"),
                  artN: Number(r.artN || 0),
                  artPct: cleanSpaces(r.artPct || "—"),
                }))
              : [],
            totals: p.provinceTable?.totals
              ? {
                  total: Number(p.provinceTable.totals.total || 0),
                  alive: Number(p.provinceTable.totals.alive || 0),
                  dead: Number(p.provinceTable.totals.dead || 0),
                  new12: Number(p.provinceTable.totals.new12 || 0),
                  ratePer100k: cleanSpaces(p.provinceTable.totals.ratePer100k || "—"),
                  artN: Number(p.provinceTable.totals.artN || 0),
                  artPct: cleanSpaces(p.provinceTable.totals.artPct || "—"),
                }
              : {
                  total: kpis.total,
                  alive: kpis.alive,
                  dead: kpis.dead,
                  new12: kpis.new12,
                  ratePer100k: kpis.ratePer100k,
                  artN: kpis.artN,
                  artPct: kpis.artPct,
                },
            missingProvinces: Array.isArray(p.provinceTable?.missingProvinces)
              ? p.provinceTable.missingProvinces.map((s) => cleanSpaces(s)).filter(Boolean)
              : [],
          }
        : null;

    const instituteTable =
      tier === "TW"
        ? {
            rows: Array.isArray(p.instituteTable?.rows)
              ? p.instituteTable.rows.map((r) => ({
                  id: cleanSpaces(r.id || ""),
                  name: cleanSpaces(r.name || ""),
                  assignedProvinces: Number(r.assignedProvinces || 0),
                  activeProvinces: Number(r.activeProvinces || 0),
                  total: Number(r.total || 0),
                  alive: Number(r.alive || 0),
                  dead: Number(r.dead || 0),
                  new12: Number(r.new12 || 0),
                  ratePer100k: cleanSpaces(r.ratePer100k || "—"),
                  artPct: cleanSpaces(r.artPct || "—"),
                  sharePct: cleanSpaces(r.sharePct || "—"),
                }))
              : [],
            totals: p.instituteTable?.totals
              ? {
                  assignedProvinces: Number(p.instituteTable.totals.assignedProvinces || 0),
                  activeProvinces: Number(p.instituteTable.totals.activeProvinces || 0),
                  total: Number(p.instituteTable.totals.total || 0),
                  alive: Number(p.instituteTable.totals.alive || 0),
                  dead: Number(p.instituteTable.totals.dead || 0),
                  new12: Number(p.instituteTable.totals.new12 || 0),
                  ratePer100k: cleanSpaces(p.instituteTable.totals.ratePer100k || "—"),
                  artPct: cleanSpaces(p.instituteTable.totals.artPct || "—"),
                }
              : null,
          }
        : null;

    const r95 = p.cascade959595 || {};
    const cascade959595 = r95.available
      ? {
          available: true,
          sourceKind: r95.sourceKind === "tt05" ? "tt05" : "linked",
          sourceLabel: cleanSpaces(r95.sourceLabel || (r95.sourceKind === "tt05" ? "Số báo cáo TT05 (Bảng 4)" : "Bản ghi sau ghép HIV INFO – HMED")),
          sourceSummary: normalizeDisplayDatesVi(cleanSpaces(r95.sourceSummary || "")),
          cutoffDate: formatCutoffDdMmYyyy(r95.cutoffDate || info.milestoneDate, ""),
          periodLabel: formatQuarterVi(cleanSpaces(r95.periodLabel || "")),
          estimate: r95.estimate != null && Number.isFinite(Number(r95.estimate)) ? Number(r95.estimate) : null,
          aliveHivInfo: r95.aliveHivInfo != null ? Number(r95.aliveHivInfo) : null,
          treated: r95.treated != null ? Number(r95.treated) : null,
          viralTested: r95.viralTested != null ? Number(r95.viralTested) : null,
          suppressed: r95.suppressed != null ? Number(r95.suppressed) : null,
          first95: cleanSpaces(r95.first95 || "—"),
          second95: cleanSpaces(r95.second95 || "—"),
          coverage: cleanSpaces(r95.coverage || "—"),
          third95: cleanSpaces(r95.third95 || "—"),
          notes: Array.isArray(r95.notes) ? r95.notes.map((s) => cleanSpaces(s)).filter(Boolean) : [],
        }
      : {
          available: false,
          sourceKind: null,
          sourceLabel: cleanSpaces(r95.sourceLabel || "Chưa chọn"),
          sourceSummary: "",
          notes: Array.isArray(r95.notes) ? r95.notes.map((s) => cleanSpaces(s)).filter(Boolean) : [],
        };

    const rPhcr = p.phcr || {};
    const phcr = {
      available: Boolean(rPhcr.available),
      evalMonthVi: cleanSpaces(rPhcr.evalMonthVi || "—"),
      sdLabel: cleanSpaces(rPhcr.sdLabel || "SD mẫu (n−1)"),
      excessOverMean: Number(rPhcr.excessOverMean ?? 2),
      hasSufficientBaseline: Boolean(rPhcr.hasSufficientBaseline),
      insufficientBaselineMessage: cleanSpaces(rPhcr.insufficientBaselineMessage || ""),
      // Only TINH lists commune names; VIEN & TW strictly keep province-level counts only
      alertedCommunes:
        tier === "TINH" && Array.isArray(rPhcr.alertedCommunes)
          ? rPhcr.alertedCommunes.map((c) => ({
              commune: cleanSpaces(c.commune || "Không xác định"),
              level: c.level === "red" ? "red" : "yellow",
              X: Number(c.X || 0),
              mu: Number(c.mu ?? 0),
              sd: Number(c.sd ?? 0),
              threshold: Number(c.threshold ?? 0),
              monthT: Number(c.monthT ?? 0),
            }))
          : [],
      provinceSummary:
        (tier === "VIEN" || tier === "TW") && Array.isArray(rPhcr.provinceSummary)
          ? rPhcr.provinceSummary.map((row) => ({
              province: cleanSpaces(row.province || "Không xác định"),
              alertCount: Number(row.alertCount || 0),
              totalCommunesWithCases: Number(row.totalCommunesWithCases || 0),
              redCount: Number(row.redCount || 0),
              yellowCount: Number(row.yellowCount || 0),
              pctAlerted: cleanSpaces(row.pctAlerted || (row.totalCommunesWithCases ? ((100 * Number(row.alertCount || 0)) / Number(row.totalCommunesWithCases)).toFixed(1).replace(".", ",") + "%" : "—")),
            }))
          : [],
      totalAlertedCommunes: Number(rPhcr.totalAlertedCommunes || 0),
      totalRed: Number(rPhcr.totalRed || 0),
      totalYellow: Number(rPhcr.totalYellow || 0),
    };

    const quality = {
      partA: sanitizeTable(p.quality?.partA),
      partB: sanitizeTable(p.quality?.partB),
      partC: sanitizeTable(p.quality?.partC),
    };

    const problems = Array.isArray(p.problems)
      ? p.problems.map((item) => ({
          code: cleanSpaces(item.code || ""),
          level: item.level === "red" ? "red" : "yellow",
          group: cleanSpaces(item.group || ""),
          fact: normalizeDisplayDatesVi(cleanSpaces(item.fact || "")),
          question: normalizeDisplayDatesVi(cleanSpaces(item.question || "")),
        }))
      : [];

    let subjectLine = "";
    if (tier === "TINH") {
      subjectLine = `Tình hình dịch HIV/AIDS trên địa bàn tỉnh/thành phố ...... đến ngày ${info.milestoneDate}`;
    } else if (tier === "VIEN") {
      subjectLine = `Tình hình dịch HIV/AIDS khu vực ${institute?.name || "Viện"} phụ trách đến ngày ${info.milestoneDate}`;
    } else {
      subjectLine = `Tình hình dịch HIV/AIDS toàn quốc đến ngày ${info.milestoneDate}`;
    }

    let recipientLines;
    if (tier === "TINH") {
      recipientLines = [
        "- UBND tỉnh/thành phố ...... (để b/c);",
        "- Sở Y tế ...... (để b/c);",
        ...(institute?.name ? [`- ${institute.name} (để b/c);`] : []),
        "- Cục Phòng bệnh – Bộ Y tế (để b/c);",
        "- Lưu: VT, PC HIV/AIDS.",
      ];
    } else if (tier === "VIEN") {
      recipientLines = [
        "- Cục Phòng bệnh – Bộ Y tế (để b/c);",
        "- Lãnh đạo Viện (để b/c);",
        "- Sở Y tế, CDC các tỉnh/TP thuộc khu vực phụ trách;",
        "- Lưu: VT.",
      ];
    } else {
      recipientLines = [
        "- Lãnh đạo Bộ Y tế (để b/c);",
        "- Các Viện Vệ sinh dịch tễ, Viện Pasteur;",
        "- Sở Y tế, CDC các tỉnh/thành phố;",
        "- Lưu: VT.",
      ];
    }

    const parentLines = splitHeaderLines(parentAgency, 22);
    const unitLines = splitHeaderLines(issuingAgency, 22);
    const placeDate = formatNd30DateBlank(place);

    return {
      tier,
      provinceName,
      institute,
      parentAgency,
      issuingAgency,
      signerTitle,
      parentLines,
      unitLines,
      docNumberText: defaults.docNumberText,
      placeDate,
      subjectLine,
      recipientLines,
      exportDateObj,
      info,
      kpis,
      comparison,
      yearly5,
      distribution,
      provinceTable,
      instituteTable,
      cascade959595,
      phcr,
      quality,
      problems,
    };
  }

  // ==================== Helpers for Word tables ====================
  function buildStyledTable(colWidths, headers, rows, { aligns = [], fontSize = 24, boldCols = [], lastRowBold = false } = {}) {
    const boldSet = new Set(boldCols);
    const trList = [
      trXml(
        headers.map((h, i) =>
          cellXml(
            pXml([runXml(String(h ?? ""), { sz: fontSize, bold: true })], {
              align: "center",
              before: 20,
              after: 20,
              line: 240,
            }),
            { width: colWidths[i], fill: "F2F2F2" },
          ),
        ),
        { isHeader: true },
      ),
    ];
    rows.forEach((row, rIdx) => {
      const isSummary = lastRowBold && rIdx === rows.length - 1;
      trList.push(
        trXml(
          row.map((val, cIdx) => {
            const text = typeof val === "number" ? fmtInt(val) : String(val ?? "");
            const align = aligns[cIdx] || (typeof val === "number" ? "right" : "left");
            return cellXml(
              pXml([runXml(text, { sz: fontSize, bold: isSummary || boldSet.has(cIdx) })], {
                align,
                before: 20,
                after: 20,
                line: 240,
              }),
              { width: colWidths[cIdx], fill: isSummary ? "F7F7F7" : null },
            );
          }),
        ),
      );
    });
    return tableXml(colWidths, trList);
  }

  // Convert ci()'s [Group, y1 n, y1 %, y2 n, y2 %, ...] into compact [Group, y1, y2, ...] with "n (%)" for A4 Word fit
  function compactYearBreakdownForWord(tbl) {
    if (!tbl || !tbl.headers.length) return { headers: [], rows: [] };
    const yearCols = [];
    for (let i = 1; i + 1 < tbl.headers.length; i += 2) {
      const yrLabel = String(tbl.headers[i]).replace(/\s+n$/i, "").trim();
      yearCols.push({ label: yrLabel, nIdx: i, pIdx: i + 1 });
    }
    if (!yearCols.length) return tbl;
    const headers = [tbl.headers[0], ...yearCols.map((c) => c.label + " (n / %)")];
    const rows = tbl.rows.map((row) => [
      row[0],
      ...yearCols.map((c) => {
        const nVal = typeof row[c.nIdx] === "number" ? fmtInt(row[c.nIdx]) : String(row[c.nIdx] ?? "0");
        const pVal = String(row[c.pIdx] ?? "0,0%");
        return `${nVal} (${pVal})`;
      }),
    ]);
    return { headers, rows };
  }

  function buildComparisonColumns(cmp) {
    // Returns ordered columns: Cả nước -> Khu vực -> Địa phương (skip missing levels)
    const cols = [];
    if (cmp.national?.hasData) {
      cols.push({
        key: "national",
        label: cmp.national.label || "Cả nước",
        alive: cmp.national.alive,
        dead: cmp.national.dead,
        refDateLabel: cmp.national.refDateLabel,
        diffDays: cmp.national.diffDays,
      });
    }
    if (cmp.mode === "TINH" && cmp.region?.hasData) {
      cols.push({
        key: "region",
        label: cmp.region.label || "Khu vực",
        alive: cmp.region.alive,
        dead: cmp.region.dead,
        refDateLabel: cmp.region.refDateLabel,
        diffDays: cmp.region.diffDays,
      });
    }
    cols.push({
      key: "local",
      label: cmp.localLabel,
      alive: cmp.localAlive,
      dead: cmp.localDead,
      refDateLabel: cmp.milestoneDate,
      diffDays: 0,
    });
    return cols;
  }

  function formatDiffNote(col) {
    const parts = [];
    if (col.refDateLabel) parts.push(`mốc ${col.refDateLabel}`);
    if (col.diffDays > 0) parts.push(`lệch ${fmtInt(col.diffDays)} ngày`);
    return parts.join(", ");
  }

  function buildComparisonRows(cmp) {
    const cols = buildComparisonColumns(cmp);
    const headers = ["Chỉ số", ...cols.map((c) => c.label)];
    const pctStr = (num, den) => (den > 0 ? ((100 * num) / den).toFixed(1).replace(".", ",") + "%" : "—");
    const rows = [
      ["Số người nhiễm HIV còn sống", ...cols.map((c) => c.alive)],
      ["Số người nhiễm HIV tử vong", ...cols.map((c) => c.dead)],
      ["Ngày mốc / tham chiếu", ...cols.map((c) => (c.diffDays > 0 ? `${c.refDateLabel} (lệch ${fmtInt(c.diffDays)} ngày)` : c.refDateLabel || "—"))],
    ];
    if (cols.length > 1) {
      const localCol = cols[cols.length - 1];
      rows.push([
        `Tỷ trọng ${localCol.label} (còn sống)`,
        ...cols.map((c) => (c.key === "local" ? "100,0%" : pctStr(localCol.alive, c.alive))),
      ]);
      rows.push([
        `Tỷ trọng ${localCol.label} (tử vong)`,
        ...cols.map((c) => (c.key === "local" ? "100,0%" : pctStr(localCol.dead, c.dead))),
      ]);
    }
    return { cols, headers, rows };
  }

  function buildCascadeRows(c95) {
    const rows = [
      ["Nguồn số đang điều trị", c95.sourceLabel, c95.periodLabel || c95.cutoffDate || "—", c95.sourceSummary || "—"],
      ["Người nhiễm HIV còn sống (HIV INFO)", c95.aliveHivInfo != null ? fmtInt(c95.aliveHivInfo) : "—", "—", `Tính tại mốc ${c95.cutoffDate || "—"}`],
    ];
    if (c95.estimate != null) {
      rows.push([
        "95 thứ nhất · Biết tình trạng nhiễm HIV",
        c95.aliveHivInfo != null ? fmtInt(c95.aliveHivInfo) : "—",
        c95.first95,
        `Mẫu số ước tính: ${fmtInt(c95.estimate)} người`,
      ]);
    }
    rows.push(
      ["95 thứ hai · Đang điều trị ARV", c95.treated != null ? fmtInt(c95.treated) : "—", c95.second95, `Nguồn: ${c95.sourceLabel}`],
      ["Độ phủ xét nghiệm TLVR 12 tháng", c95.viralTested != null ? fmtInt(c95.viralTested) : "—", c95.coverage, "Mẫu số là số đang điều trị ARV"],
      ["95 thứ ba · Ức chế TLVR < 1.000 bản sao/ml", c95.suppressed != null ? fmtInt(c95.suppressed) : "—", c95.third95, "Mẫu số là số đang điều trị ARV"],
    );
    return rows;
  }

  // ==================== Chart Spec Builders ====================
  function buildComparisonChartSpec(cmpBuilt, tier) {
    if (!cmpBuilt || !Array.isArray(cmpBuilt.cols) || cmpBuilt.cols.length < 2) return null;
    const localCol = cmpBuilt.cols.find((c) => c.key === "local");
    const refCols = cmpBuilt.cols.filter((c) => c.key !== "local" && (Number(c.alive) > 0 || Number(c.dead) > 0));
    if (!localCol || !refCols.length) return null;

    const orderedRefs = [
      ...refCols.filter((c) => c.key === "region"),
      ...refCols.filter((c) => c.key === "national"),
    ];
    const colorByKey = { region: "157F8C", national: "2A78D6" };
    const ratio = (num, den) => {
      const n = Number(num || 0);
      const d = Number(den || 0);
      if (!(d > 0) || !Number.isFinite(n)) return 0;
      return Math.round((n / d) * 1e6) / 1e6;
    };
    const series = orderedRefs.map((ref) => ({
      name: `So với ${ref.label}`,
      color: colorByKey[ref.key] || "2A78D6",
      data: [ratio(localCol.alive, ref.alive), ratio(localCol.dead, ref.dead)],
    }));
    const maxRatio = Math.max(0, ...series.flatMap((s) => s.data));
    const useTwoDecimals = maxRatio > 0 && maxRatio < 0.01;
    const hasRegion = orderedRefs.some((c) => c.key === "region");
    const hasNational = orderedRefs.some((c) => c.key === "national");

    let title;
    if (tier === "TINH") {
      title =
        hasRegion && hasNational
          ? "Tỷ trọng của tỉnh so với khu vực và cả nước (%)"
          : hasRegion
            ? "Tỷ trọng của tỉnh so với khu vực (%)"
            : "Tỷ trọng của tỉnh so với cả nước (%)";
    } else if (tier === "VIEN") {
      title = "Tỷ trọng của khu vực so với cả nước (%)";
    } else {
      title = "Tỷ trọng so với số đối chiếu cả nước (%)";
    }

    return {
      title,
      kind: "bar-clustered",
      isPercent: true,
      axisFormatCode: useTwoDecimals ? "0.00%" : "0.0%",
      labelFormatCode: useTwoDecimals ? "0.00%;-0.00%;;" : "0.0%;-0.0%;;",
      categoryHeader: "Chỉ số",
      categories: ["Còn sống", "Tử vong"],
      series,
    };
  }

  function buildYearly5SexChartSpec(yearly5) {
    const bySex = yearly5?.bySex;
    if (bySex && Array.isArray(bySex.headers) && bySex.headers.length >= 3 && Array.isArray(bySex.rows) && bySex.rows.length) {
      const yearCols = [];
      for (let i = 1; i + 1 < bySex.headers.length; i += 2) {
        yearCols.push({ label: String(bySex.headers[i]).replace(/\s+n$/i, "").trim(), nIdx: i });
      }
      if (yearCols.length) {
        const colorForSex = (lbl, idx) => {
          const s = String(lbl || "").toLowerCase();
          if (s.includes("nam")) return "2A78D6";
          if (s.includes("nữ") || s.includes("nu")) return "E87BA4";
          return idx === 0 ? "2A78D6" : idx === 1 ? "E87BA4" : "9AA5B4";
        };
        return {
          title: "Ca mới phát hiện theo năm và giới tính (5 năm gần nhất)",
          kind: "col-stacked",
          categoryHeader: "Năm",
          categories: yearCols.map((yc) => yc.label),
          series: bySex.rows.map((row, idx) => ({
            name: String(row[0] || "Khác"),
            color: colorForSex(row[0], idx),
            data: yearCols.map((yc) => {
              const raw = row[yc.nIdx];
              const v = typeof raw === "number" ? raw : Number(String(raw || "0").replace(/\./g, "").replace(",", "."));
              return Number.isFinite(v) ? v : 0;
            }),
          })),
        };
      }
    }
    const ov = yearly5?.overview;
    if (ov && Array.isArray(ov.rows) && ov.rows.length) {
      return {
        title: "Ca mới phát hiện và tử vong theo năm (5 năm gần nhất)",
        kind: "col-clustered",
        categoryHeader: "Năm",
        categories: ov.rows.map((r) => String(r[0] || "")),
        series: [
          { name: "Mới phát hiện", color: "2A78D6", data: ov.rows.map((r) => Number(r[1] || 0)) },
          { name: "Tử vong", color: "EB6834", data: ov.rows.map((r) => Number(r[2] || 0)) },
        ],
      };
    }
    return null;
  }

  function buildProvinceBarChartSpec(provinceTable, maxRows = 15) {
    const allRows = Array.isArray(provinceTable?.rows) ? provinceTable.rows : [];
    if (!allRows.length) return null;
    const rows = allRows.slice(0, maxRows);
    const title =
      allRows.length > rows.length
        ? `Top ${rows.length} tỉnh/TP có số ca nhiễm HIV cao nhất (Còn sống và Tử vong)`
        : "Phân bố người nhiễm HIV theo tỉnh/thành phố (Còn sống và Tử vong)";
    return {
      title,
      kind: "bar-clustered",
      categoryHeader: "Tỉnh/TP",
      categories: rows.map((r) => r.province),
      series: [
        { name: "Còn sống", color: "1BAF7A", data: rows.map((r) => Number(r.alive || 0)) },
        { name: "Tử vong", color: "EB6834", data: rows.map((r) => Number(r.dead || 0)) },
      ],
      rowCount: rows.length,
    };
  }

  function buildInstituteBarChartSpec(instituteTable) {
    const rows = Array.isArray(instituteTable?.rows) ? instituteTable.rows : [];
    if (!rows.length) return null;
    return {
      title: "Phân bố người nhiễm HIV theo 4 Viện khu vực (Còn sống và Tử vong)",
      kind: "bar-clustered",
      categoryHeader: "Viện khu vực",
      categories: rows.map((r) => r.name),
      series: [
        { name: "Còn sống", color: "1BAF7A", data: rows.map((r) => Number(r.alive || 0)) },
        { name: "Tử vong", color: "EB6834", data: rows.map((r) => Number(r.dead || 0)) },
      ],
      rowCount: rows.length,
    };
  }

  // ==================== DOCX BUILDER ====================
  function buildDocumentXml(model) {
    const parts = [];
    const charts = [];
    const pushChart = (spec, { name, cx = 5580000, cy = 2950000 } = {}) => {
      if (!spec || !spec.categories?.length || !spec.series?.length) return;
      const rId = `rId${4 + charts.length}`;
      charts.push({ rId, spec });
      parts.push(buildWordChartParagraphXml({ rId, docPrId: charts.length, name: name || "BieuDo" + charts.length, cx, cy }));
    };
    const maxAgencyLineLen = Math.max(...model.parentLines.map((s) => s.length), ...model.unitLines.map((s) => s.length));
    const agencySz = maxAgencyLineLen > 21 ? 24 : 26;
    const placeDateSz = model.placeDate.length > 46 ? 24 : 26;

    parts.push(
      ...buildNd30HeaderParts({
        parentLines: model.parentLines,
        unitLines: model.unitLines,
        docNumberText: model.docNumberText,
        placeDate: model.placeDate,
        subjectLine: model.subjectLine,
        agencySz,
        placeDateSz,
      }),
    );

    const roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
    let secIdx = 0;
    const nextHeading = (title) => headingXml(`${roman[secIdx++]}. ${title}`);

    // --- I. Thông tin chung ---
    parts.push(nextHeading("Thông tin chung"));
    const infoLines = [
      ["Nguồn dữ liệu: ", model.info.sourceLine],
      ["Ngày chốt dữ liệu: ", model.info.dataCutoffDate, "   |   Kỳ báo cáo: ", model.info.periodLabel],
      ["Mốc báo cáo (T): ", model.info.milestoneDate, ...(model.info.comparisonLabel ? ["   |   So sánh năm: ", model.info.comparisonLabel] : [])],
      ["Bộ lọc chung đang áp dụng: ", model.info.filtersText],
      [
        "Xử lý trùng & ca phụ: ",
        `Số ca phụ đã loại: ${fmtInt(model.info.secondaryRemovedInScope)}` +
          (model.info.secondaryRemovedTotal > model.info.secondaryRemovedInScope
            ? ` (toàn file: ${fmtInt(model.info.secondaryRemovedTotal)})`
            : "") +
          `; Số bản ghi gộp trùng: ${fmtInt(model.info.dupTotal)} (CCCD: ${fmtInt(model.info.dupCCCD)}, CMND: ${fmtInt(model.info.dupCMND)}, Ngày XNKĐ: ${fmtInt(model.info.dupXNKD)})` +
          (model.info.dupSuspectTotal != null
            ? `; Số ca nghi trùng: ${fmtInt(model.info.dupSuspectTotal)} (${model.info.dupSuspectDetail || "Không có bản ghi nghi trùng"})`
            : "") +
          ".",
      ],
    ];
    if (model.info.dedupUnmergedCount > 0) {
      infoLines.push([
        "Gỡ gộp trùng: ",
        `Đã gỡ ${fmtInt(model.info.dedupUnmergedCount)} bản ghi khỏi gộp trùng theo quyết định người dùng.`,
      ]);
    }
    for (const segs of infoLines) {
      const runs = segs.map((txt, idx) => runXml(txt, { sz: 26, bold: idx % 2 === 0 }));
      parts.push(pXml(runs, { align: "left", before: 0, after: 100, line: 276 }));
    }

    // --- II. Chỉ số chính ---
    parts.push(nextHeading("Chỉ số chính"));
    const kpiRows = [
      ["Lũy tích phát hiện", fmtInt(model.kpis.total), `Tính tại mốc ${model.info.milestoneDate}`],
      ["Số người nhiễm HIV còn sống", fmtInt(model.kpis.alive), `Tính tại mốc ${model.info.milestoneDate}`],
      ["Số người nhiễm HIV tử vong", fmtInt(model.kpis.dead), `Tính tại mốc ${model.info.milestoneDate}`],
      ["Số ca tử vong không rõ ngày", fmtInt(model.kpis.unknown), "Chưa tính vào còn sống/tử vong"],
      ["Ca mới phát hiện (12 tháng gần nhất)", fmtInt(model.kpis.new12), model.kpis.new12Range ? `Từ ${model.kpis.new12Range}` : "12 tháng tính đến mốc T"],
      [
        "Tỷ lệ nhiễm HIV/100.000 dân",
        model.kpis.ratePer100k,
        model.kpis.popVal
          ? `Dân số: ${fmtInt(model.kpis.popVal)}${model.kpis.popSource ? " (" + model.kpis.popSource + ")" : ""}`
          : "Chưa có dữ liệu dân số",
      ],
      ["Còn sống đang điều trị ARV (tỷ lệ %)", model.kpis.artDisplay, `Tính trên ${fmtInt(model.kpis.alive)} người còn sống`],
    ];
    parts.push(
      buildStyledTable([3800, 1800, 3471], ["Chỉ số", "Giá trị", "Ghi chú"], kpiRows, {
        aligns: ["left", "right", "left"],
        fontSize: 24,
        boldCols: [1],
      }),
    );
    if (model.kpis.notes) {
      parts.push(pXml([runXml("Ghi chú: " + model.kpis.notes + ".", { sz: 24, italic: true })], { before: 80, after: 120, line: 276 }));
    }

    // --- Tier-specific sections (III, IV, V) ---
    if (model.tier === "TINH") {
      // III. So sánh Cả nước -> Khu vực -> Tỉnh
      parts.push(nextHeading("So sánh Cả nước – Khu vực – Tỉnh"));
      const cmpBuilt = buildComparisonRows(model.comparison);
      const nCols = cmpBuilt.headers.length;
      const firstW = 3071;
      const otherW = Math.floor((PRINT_WIDTH - firstW) / Math.max(1, nCols - 1));
      const cmpWidths = [firstW, ...Array.from({ length: nCols - 1 }, (_, i) => (i === nCols - 2 ? PRINT_WIDTH - firstW - otherW * (nCols - 2) : otherW))];
      parts.push(
        buildStyledTable(cmpWidths, cmpBuilt.headers, cmpBuilt.rows, {
          aligns: ["left", ...Array(nCols - 1).fill("right")],
          fontSize: 24,
        }),
      );
      const cmpNotes = [
        model.comparison.missing && model.comparison.missingNote,
        model.comparison.periodNote,
        model.comparison.warnNote,
        ...cmpBuilt.cols.filter((c) => c.diffDays > 0).map((c) => `${c.label}: lệch ${fmtInt(c.diffDays)} ngày so với mốc báo cáo.`),
      ].filter(Boolean);
      if (cmpNotes.length) {
        parts.push(pXml([runXml(cmpNotes.join(" "), { sz: 24, italic: true })], { before: 80, after: 120, line: 276 }));
      }
      pushChart(buildComparisonChartSpec(cmpBuilt, "TINH"), { name: "SoSanh3Cap", cx: 5580000, cy: 2500000 });

      // IV. Ca mới phát hiện theo năm (5 năm)
      parts.push(nextHeading("Ca mới phát hiện theo năm (5 năm gần nhất)"));
      if (model.yearly5?.comparisonLabel) {
        parts.push(pXml([runXml(`Chế độ so sánh: ${model.yearly5.comparisonLabel}.`, { sz: 24, italic: true })], { before: 0, after: 80, line: 276 }));
      }
      if (model.yearly5?.overview?.rows?.length) {
        parts.push(subHeadingXml("1. Tổng số ca mới phát hiện và tử vong theo năm"));
        parts.push(
          buildStyledTable([2271, 2300, 2250, 2250], model.yearly5.overview.headers, model.yearly5.overview.rows, {
            aligns: ["center", "right", "right", "right"],
            fontSize: 24,
          }),
        );
      }
      const addBreakdown = (subTitle, rawTbl) => {
        const compact = compactYearBreakdownForWord(rawTbl);
        if (!compact.headers.length || !compact.rows.length) return;
        parts.push(subHeadingXml(subTitle));
        const nc = compact.headers.length;
        const gW = nc <= 4 ? 3071 : 2171;
        const cW = Math.floor((PRINT_WIDTH - gW) / Math.max(1, nc - 1));
        const widths = [gW, ...Array.from({ length: nc - 1 }, (_, i) => (i === nc - 2 ? PRINT_WIDTH - gW - cW * (nc - 2) : cW))];
        parts.push(
          buildStyledTable(widths, compact.headers, compact.rows, {
            aligns: ["left", ...Array(nc - 1).fill("right")],
            fontSize: nc > 5 ? 22 : 24,
          }),
        );
      };
      addBreakdown("2. Ca mới phát hiện theo giới tính", model.yearly5?.bySex);
      pushChart(buildYearly5SexChartSpec(model.yearly5), { name: "CaMoi5NamTheoGioi", cx: 5580000, cy: 2950000 });
      addBreakdown("3. Ca mới phát hiện theo đường lây truyền", model.yearly5?.byRoute);
      addBreakdown("4. Ca mới phát hiện theo nhóm đối tượng", model.yearly5?.byRisk);

      // V. Phân bố theo khu vực (tỉnh cũ) và 5 xã cao nhất
      parts.push(nextHeading("Phân bố theo khu vực (tỉnh cũ) và 5 xã/phường cao nhất"));
      parts.push(subHeadingXml("1. Phân bố người nhiễm theo khu vực (tỉnh cũ)"));
      if (model.distribution?.byRegion?.length) {
        parts.push(
          buildStyledTable(
            [3071, 1500, 1500, 1500, 1500],
            ["Khu vực (tỉnh cũ)", "Lũy tích", "Còn sống", "Tử vong", "Tỷ trọng (%)"],
            model.distribution.byRegion.map((r) => [r.name, r.total, r.alive, r.dead, r.pct]),
            { aligns: ["left", "right", "right", "right", "right"], fontSize: 24 },
          ),
        );
      } else {
        parts.push(pXml([runXml("Không có dữ liệu phân bố khu vực.", { sz: 26, italic: true })], { after: 100 }));
      }
      parts.push(subHeadingXml("2. Năm xã/phường có số ca nhiễm cao nhất"));
      if (model.distribution?.top5Communes?.length) {
        parts.push(
          buildStyledTable(
            [800, 3771, 1500, 1500, 1500],
            ["STT", "Xã/Phường", "Lũy tích", "Còn sống", "Tử vong"],
            model.distribution.top5Communes.map((r, i) => [String(i + 1), r.name, r.total, r.alive, r.dead]),
            { aligns: ["center", "left", "right", "right", "right"], fontSize: 24 },
          ),
        );
      } else {
        parts.push(pXml([runXml("Không có dữ liệu xã/phường.", { sz: 26, italic: true })], { after: 100 }));
      }
    } else if (model.tier === "VIEN") {
      // III. So sánh Khu vực với Cả nước (2 cột)
      parts.push(nextHeading("So sánh Khu vực với Cả nước"));
      const cmpBuilt = buildComparisonRows(model.comparison);
      const nCols = cmpBuilt.headers.length;
      const firstW = 3471;
      const otherW = Math.floor((PRINT_WIDTH - firstW) / Math.max(1, nCols - 1));
      const cmpWidths = [firstW, ...Array.from({ length: nCols - 1 }, (_, i) => (i === nCols - 2 ? PRINT_WIDTH - firstW - otherW * (nCols - 2) : otherW))];
      parts.push(
        buildStyledTable(cmpWidths, cmpBuilt.headers, cmpBuilt.rows, {
          aligns: ["left", ...Array(nCols - 1).fill("right")],
          fontSize: 24,
        }),
      );
      const cmpNotes = [
        model.comparison.missing && model.comparison.missingNote,
        model.comparison.periodNote,
        model.comparison.warnNote,
        ...cmpBuilt.cols.filter((c) => c.diffDays > 0).map((c) => `${c.label}: lệch ${fmtInt(c.diffDays)} ngày so với mốc báo cáo.`),
      ].filter(Boolean);
      if (cmpNotes.length) {
        parts.push(pXml([runXml(cmpNotes.join(" "), { sz: 24, italic: true })], { before: 80, after: 120, line: 276 }));
      }
      pushChart(buildComparisonChartSpec(cmpBuilt, "VIEN"), { name: "SoSanhKhuVucCaNuoc", cx: 5580000, cy: 2500000 });

      // IV. Bảng theo từng tỉnh thuộc Viện
      parts.push(nextHeading("Tổng hợp số liệu theo từng tỉnh/thành phố thuộc khu vực Viện"));
      const pRows = (model.provinceTable?.rows || []).map((r) => [
        r.province,
        r.total,
        r.alive,
        r.dead,
        r.new12,
        r.ratePer100k,
        r.artPct,
      ]);
      if (pRows.length) {
        const tot = model.provinceTable.totals;
        pRows.push(["Tổng cộng", tot.total, tot.alive, tot.dead, tot.new12, tot.ratePer100k, tot.artPct]);
        parts.push(
          buildStyledTable(
            [2171, 1150, 1150, 1050, 1150, 1250, 1150],
            ["Tỉnh/TP", "Lũy tích", "Còn sống", "Tử vong", "Ca mới 12T", "Tỷ lệ/100.000", "% ARV"],
            pRows,
            { aligns: ["left", "right", "right", "right", "right", "right", "right"], fontSize: 24, lastRowBold: true },
          ),
        );
      } else {
        parts.push(pXml([runXml("Không có số liệu tỉnh/thành phố trong phạm vi lọc.", { sz: 26, italic: true })], { after: 100 }));
      }
      if (model.provinceTable?.missingProvinces?.length) {
        parts.push(
          pXml(
            [runXml(`Tỉnh/TP thuộc khu vực phụ trách chưa có bản ghi trong dữ liệu nạp: ${model.provinceTable.missingProvinces.join(", ")}.`, { sz: 24, italic: true })],
            { before: 80, after: 120, line: 276 },
          ),
        );
      }
      {
        const provSpec = buildProvinceBarChartSpec(model.provinceTable, 15);
        if (provSpec) {
          const cy = Math.min(5400000, Math.max(2700000, provSpec.rowCount * 380000 + 1000000));
          pushChart(provSpec, { name: "PhanBoTheoTinhVien", cx: 5580000, cy });
        }
      }
    } else {
      // TW: III. So sánh với số liệu cả nước (nếu nhập) + IV. Tổng hợp 4 Viện + V. Theo tỉnh/TP toàn quốc
      parts.push(nextHeading("So sánh số liệu toàn quốc (đối chiếu)"));
      const cmpBuilt = buildComparisonRows(model.comparison);
      const nCols = cmpBuilt.headers.length;
      const firstW = 3471;
      const otherW = Math.floor((PRINT_WIDTH - firstW) / Math.max(1, nCols - 1));
      const cmpWidths = [firstW, ...Array.from({ length: nCols - 1 }, (_, i) => (i === nCols - 2 ? PRINT_WIDTH - firstW - otherW * (nCols - 2) : otherW))];
      parts.push(
        buildStyledTable(cmpWidths, cmpBuilt.headers, cmpBuilt.rows, {
          aligns: ["left", ...Array(nCols - 1).fill("right")],
          fontSize: 24,
        }),
      );
      const cmpNotes = [
        model.comparison.missing && model.comparison.missingNote,
        model.comparison.periodNote,
        model.comparison.warnNote,
        ...cmpBuilt.cols.filter((c) => c.diffDays > 0).map((c) => `${c.label}: lệch ${fmtInt(c.diffDays)} ngày so với mốc báo cáo.`),
      ].filter(Boolean);
      if (cmpNotes.length) {
        parts.push(pXml([runXml(cmpNotes.join(" "), { sz: 24, italic: true })], { before: 80, after: 120, line: 276 }));
      }
      pushChart(buildComparisonChartSpec(cmpBuilt, "TW"), { name: "SoSanhToanQuoc", cx: 5580000, cy: 2500000 });

      // IV. Bảng gộp theo 4 Viện (QĐ 1108/QĐ-BYT)
      parts.push(nextHeading("Tổng hợp theo 4 Viện khu vực (theo QĐ 1108/QĐ-BYT)"));
      const instRows = (model.instituteTable?.rows || []).map((r) => [
        r.name,
        `${r.activeProvinces}/${r.assignedProvinces}`,
        r.total,
        r.alive,
        r.dead,
        r.new12,
        r.artPct,
        r.sharePct,
      ]);
      if (instRows.length) {
        const it = model.instituteTable.totals;
        if (it) {
          instRows.push([
            "Tổng toàn quốc",
            `${it.activeProvinces}/${it.assignedProvinces}`,
            it.total,
            it.alive,
            it.dead,
            it.new12,
            it.artPct,
            "100,0%",
          ]);
        }
        parts.push(
          buildStyledTable(
            [2471, 900, 1000, 1000, 900, 950, 900, 950],
            ["Viện khu vực", "Tỉnh có DL/PC", "Lũy tích", "Còn sống", "Tử vong", "Ca mới 12T", "% ARV", "Tỷ trọng"],
            instRows,
            {
              aligns: ["left", "center", "right", "right", "right", "right", "right", "right"],
              fontSize: 22,
              lastRowBold: Boolean(it),
            },
          ),
        );
      } else {
        parts.push(pXml([runXml("Không có số liệu phân bố theo 4 Viện.", { sz: 26, italic: true })], { after: 100 }));
      }
      {
        const instSpec = buildInstituteBarChartSpec(model.instituteTable);
        if (instSpec) {
          pushChart(instSpec, { name: "PhanBo4Vien", cx: 5580000, cy: 2950000 });
        }
      }

      // V. Bảng theo từng tỉnh/TP toàn quốc
      parts.push(nextHeading("Tổng hợp theo từng tỉnh/thành phố toàn quốc"));
      const pRows = (model.provinceTable?.rows || []).map((r) => [
        r.province,
        r.total,
        r.alive,
        r.dead,
        r.new12,
        r.ratePer100k,
        r.artPct,
      ]);
      if (pRows.length) {
        const tot = model.provinceTable.totals;
        pRows.push(["Tổng toàn quốc", tot.total, tot.alive, tot.dead, tot.new12, tot.ratePer100k, tot.artPct]);
        parts.push(
          buildStyledTable(
            [2171, 1150, 1150, 1050, 1150, 1250, 1150],
            ["Tỉnh/TP", "Lũy tích", "Còn sống", "Tử vong", "Ca mới 12T", "Tỷ lệ/100.000", "% ARV"],
            pRows,
            { aligns: ["left", "right", "right", "right", "right", "right", "right"], fontSize: 24, lastRowBold: true },
          ),
        );
      } else {
        parts.push(pXml([runXml("Không có số liệu tỉnh/thành phố trong phạm vi lọc.", { sz: 26, italic: true })], { after: 100 }));
      }
      if (model.provinceTable?.missingProvinces?.length) {
        parts.push(
          pXml(
            [runXml(`Tỉnh/TP chưa có bản ghi trong dữ liệu nạp (${model.provinceTable.missingProvinces.length} tỉnh): ${model.provinceTable.missingProvinces.join(", ")}.`, { sz: 24, italic: true })],
            { before: 80, after: 120, line: 276 },
          ),
        );
      }
      {
        const provSpec = buildProvinceBarChartSpec(model.provinceTable, 15);
        if (provSpec) {
          const cy = Math.min(5400000, Math.max(2700000, provSpec.rowCount * 380000 + 1000000));
          pushChart(provSpec, { name: "PhanBoTheoTinhTQ", cx: 5580000, cy });
        }
      }
    }

    // --- Chuỗi 95-95-95 ---
    parts.push(nextHeading("Chuỗi 95-95-95"));
    if (model.cascade959595.available) {
      parts.push(
        pXml(
          [
            runXml("Nguồn số đang điều trị đang chọn: ", { sz: 26, bold: true }),
            runXml(model.cascade959595.sourceLabel + (model.cascade959595.periodLabel ? ` (${model.cascade959595.periodLabel})` : ""), { sz: 26 }),
          ],
          { align: "left", before: 0, after: 100, line: 276 },
        ),
      );
      parts.push(
        buildStyledTable(
          [3200, 1400, 1200, 3271],
          ["Chỉ số 95-95-95", "Số người", "Tỷ lệ", "Ghi chú / Nguồn"],
          buildCascadeRows(model.cascade959595),
          { aligns: ["left", "right", "right", "left"], fontSize: 24, boldCols: [2] },
        ),
      );
      if (model.cascade959595.notes.length) {
        parts.push(pXml([runXml(model.cascade959595.notes.join(" "), { sz: 24, italic: true })], { before: 80, after: 120, line: 276 }));
      }
    } else {
      parts.push(
        pXml(
          [
            runXml("Tình trạng dữ liệu 95-95-95: ", { sz: 26, bold: true }),
            runXml("chưa có dữ liệu (chưa thực hiện ghép nối HIV INFO – HMED và chưa có số liệu TT05 Bảng 4 cho phạm vi đang chọn).", { sz: 26, italic: true }),
          ],
          { align: "left", before: 0, after: 120, line: 276 },
        ),
      );
    }

    // --- Cảnh báo dịch PHCR ---
    parts.push(nextHeading(model.tier === "TINH" ? "Cảnh báo dịch PHCR" : "Cảnh báo dịch PHCR theo tỉnh/thành phố"));
    parts.push(
      pXml(
        [
          runXml("Tham số PHCR: ", { sz: 26, bold: true }),
          runXml(
            `Tháng đánh giá T: ${model.phcr.evalMonthVi} | Cách tính SD: ${model.phcr.sdLabel} | Ngưỡng vượt TB: X > μ + ${String(model.phcr.excessOverMean).replace(".", ",")} (theo dự thảo HD PHCR 01/12/2026 – chưa ban hành).`,
            { sz: 26 },
          ),
        ],
        { align: "left", before: 0, after: 100, line: 276 },
      ),
    );
    if (!model.phcr.hasSufficientBaseline && model.phcr.insufficientBaselineMessage) {
      parts.push(
        pXml([runXml("Lưu ý nền dữ liệu: " + model.phcr.insufficientBaselineMessage + ".", { sz: 24, italic: true })], { before: 0, after: 80, line: 276 }),
      );
    }
    if (model.tier === "TINH") {
      if (model.phcr.alertedCommunes.length) {
        parts.push(
          buildStyledTable(
            [2771, 1000, 1000, 1100, 1100, 1100, 1000],
            ["Xã/Phường", "Mức", "X (12T)", "μ (TB nền)", "σ (SD)", "μ+2σ", "Ca tháng T"],
            model.phcr.alertedCommunes.map((c) => [
              c.commune,
              c.level === "red" ? "Đỏ" : "Vàng",
              c.X,
              fmtDec(c.mu, 2),
              fmtDec(c.sd, 2),
              fmtDec(c.threshold, 2),
              c.monthT,
            ]),
            { aligns: ["left", "center", "right", "right", "right", "right", "right"], fontSize: 24, boldCols: [1, 2] },
          ),
        );
      } else {
        parts.push(
          pXml([runXml("Không có xã/phường nào vượt ngưỡng cảnh báo PHCR trong kỳ đánh giá.", { sz: 26, italic: true })], { before: 0, after: 100, line: 276 }),
        );
      }
    } else {
      // VIEN & TW: only province summary counts, NO commune names
      const pSum = model.phcr.provinceSummary || [];
      if (pSum.length) {
        const totAlert = pSum.reduce((s, r) => s + r.alertCount, 0);
        const totComm = pSum.reduce((s, r) => s + r.totalCommunesWithCases, 0);
        const totRed = pSum.reduce((s, r) => s + r.redCount, 0);
        const totYel = pSum.reduce((s, r) => s + r.yellowCount, 0);
        const rows = pSum.map((r) => [
          r.province,
          `${fmtInt(r.alertCount)} / ${fmtInt(r.totalCommunesWithCases)}`,
          r.redCount,
          r.yellowCount,
          r.pctAlerted,
        ]);
        if (pSum.length > 1) {
          rows.push([
            "Tổng cộng",
            `${fmtInt(totAlert)} / ${fmtInt(totComm)}`,
            totRed,
            totYel,
            totComm ? ((100 * totAlert) / totComm).toFixed(1).replace(".", ",") + "%" : "—",
          ]);
        }
        parts.push(
          buildStyledTable(
            [2871, 1800, 1400, 1400, 1600],
            ["Tỉnh/TP", "Số xã cảnh báo / Tổng xã có ca", "Xã mức Đỏ", "Xã mức Vàng", "Tỷ lệ xã cảnh báo"],
            rows,
            { aligns: ["left", "center", "right", "right", "right"], fontSize: 24, lastRowBold: pSum.length > 1 },
          ),
        );
      } else {
        parts.push(
          pXml([runXml("Không có dữ liệu đánh giá PHCR theo tỉnh/thành phố trong phạm vi lọc.", { sz: 26, italic: true })], { before: 0, after: 100, line: 276 }),
        );
      }
    }
    parts.push(
      pXml([runXml(PHCR_DISCLAIMER, { sz: 26, bold: true, italic: true })], {
        align: "left",
        before: 80,
        after: 120,
        line: 276,
      }),
    );

    // --- Chất lượng dữ liệu (A/B/C) ---
    parts.push(nextHeading("Chất lượng dữ liệu"));
    parts.push(subHeadingXml("A. Thiếu thông tin (trong số còn sống)"));
    if (model.quality.partA.rows.length) {
      parts.push(
        buildStyledTable(
          [4471, 1500, 1500, 1600],
          model.quality.partA.headers.length === 4 ? model.quality.partA.headers : ["Chỉ số", "Số hồ sơ", "Mẫu số", "Tỷ lệ"],
          model.quality.partA.rows,
          { aligns: ["left", "right", "right", "right"], fontSize: 24 },
        ),
      );
    } else {
      parts.push(pXml([runXml("Không có số liệu mục A.", { sz: 26, italic: true })], { after: 80 }));
    }

    parts.push(subHeadingXml("B. Tình hình thực hiện xét nghiệm nhiễm mới"));
    if (model.quality.partB.rows.length) {
      parts.push(
        buildStyledTable(
          [6471, 2600],
          model.quality.partB.headers.length === 2 ? model.quality.partB.headers : ["Chỉ số", "Số hồ sơ / tỷ lệ"],
          model.quality.partB.rows,
          { aligns: ["left", "right"], fontSize: 24 },
        ),
      );
    } else {
      parts.push(pXml([runXml("Không có số liệu mục B.", { sz: 26, italic: true })], { after: 80 }));
    }

    parts.push(subHeadingXml("C. Lỗi logic và cờ chất lượng"));
    if (model.quality.partC.rows.length) {
      parts.push(
        buildStyledTable(
          [7071, 2000],
          model.quality.partC.headers.length === 2 ? model.quality.partC.headers : ["Chỉ số", "Số hồ sơ"],
          model.quality.partC.rows,
          { aligns: ["left", "right"], fontSize: 24 },
        ),
      );
    } else {
      parts.push(pXml([runXml("Không có số liệu mục C.", { sz: 26, italic: true })], { after: 80 }));
    }

    // --- Nhận xét, kiến nghị ---
    parts.push(nextHeading("Nhận xét, kiến nghị"));
    parts.push(
      pXml(
        [
          runXml(
            "Các tín hiệu dưới đây tổng hợp từ tab Vấn đề theo ngưỡng của tuyến (chỉ gồm dữ kiện và câu hỏi cần xác minh, không suy ra nguyên nhân):",
            { sz: 24, italic: true },
          ),
        ],
        { align: "left", before: 0, after: 100, line: 276 },
      ),
    );
    if (model.problems.length) {
      parts.push(
        buildStyledTable(
          [650, 850, 1250, 3221, 3100],
          ["STT", "Mức", "Nhóm", "Dữ kiện ghi nhận", "Câu hỏi cần tìm hiểu"],
          model.problems.map((pr, idx) => [
            String(idx + 1),
            pr.level === "red" ? "Đỏ" : "Vàng",
            pr.group,
            pr.fact,
            pr.question,
          ]),
          { aligns: ["center", "center", "left", "left", "left"], fontSize: 22, boldCols: [1] },
        ),
      );
    } else {
      parts.push(
        pXml([runXml("Không có tín hiệu Đỏ/Vàng nào vượt ngưỡng cảnh báo trong dữ liệu/bộ lọc đang chọn.", { sz: 26, italic: true })], { before: 0, after: 100, line: 276 }),
      );
    }
    parts.push(subHeadingXml("Nhận xét bổ sung và kiến nghị của đơn vị:"));
    parts.push(buildBlankBoxXml(5));

    // --- Nơi nhận & Khối chữ ký (chỉ ghi chức danh, để trống họ tên) ---
    parts.push(
      ...buildNd30SignatureParts({
        recipientLines: model.recipientLines,
        signerTitle: model.signerTitle,
      }),
    );

    return {
      documentXml: wrapDocumentXml(parts, { hasCharts: charts.length > 0 }),
      charts,
    };
  }

  function buildDocxBytes(rawPayload, XLSX = null) {
    const model = buildModel(rawPayload);
    const { documentXml, charts } = buildDocumentXml(model);
    const xlsxLib = XLSX || (typeof window !== "undefined" ? window.XLSX : null);
    const titlePrefix =
      model.tier === "TINH"
        ? "Báo cáo tình hình dịch HIV/AIDS tuyến tỉnh"
        : model.tier === "VIEN"
          ? "Báo cáo tình hình dịch HIV/AIDS khu vực"
          : "Báo cáo tình hình dịch HIV/AIDS toàn quốc";
    return packDocx({
      documentXml,
      title: titlePrefix,
      creator: "HEAD",
      exportDateObj: model.exportDateObj,
      charts,
      XLSX: xlsxLib,
    });
  }

  // ==================== EXCEL BUILDER (Bao_cao A4 + 1 sheet per table) ====================
  function appendTableSheet(XLSX, wb, usedNames, rawName, title, headers, rows, extraNotes = []) {
    const aoa = [[title], [], headers, ...rows];
    if (extraNotes.length) {
      aoa.push([]);
      for (const note of extraNotes) aoa.push([note]);
    }
    const ws = aoaToSheetVi(XLSX, aoa);
    const colWidths = [];
    for (const row of aoa.slice(2)) {
      if (!Array.isArray(row)) continue;
      row.forEach((cell, idx) => {
        const len =
          cell && typeof cell === "object" && cell.t === "d"
            ? (cell.z && cell.z.includes("hh") ? 18 : 12) + 2
            : cell && typeof cell === "object" && cell.t === "n"
              ? 12
              : String(cell ?? "").length + 2;
        colWidths[idx] = Math.min(48, Math.max(colWidths[idx] || 12, len));
      });
    }
    ws["!cols"] = colWidths.map((wch) => ({ wch }));
    ws["!pageSetup"] = { paperSize: 9, orientation: "landscape", fitToWidth: 1, fitToHeight: 0 };
    const sheetName = sanitizeSheetName(rawName, "Bang", usedNames);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    return sheetName;
  }

  function buildXlsxBytes(XLSX, rawPayload) {
    const model = buildModel(rawPayload);
    const wb = XLSX.utils.book_new();
    const usedNames = new Set();

    // --- Sheet 1: Bao_cao (A4 report layout mirroring Word) ---
    const aoa = [];
    const merges = [];
    const COL_COUNT = 8;
    const pushMerged = (text, colEnd = COL_COUNT - 1) => {
      const rIdx = aoa.length;
      const row = new Array(COL_COUNT).fill("");
      row[0] = text;
      aoa.push(row);
      merges.push({ s: { r: rIdx, c: 0 }, e: { r: rIdx, c: colEnd } });
      return rIdx;
    };

    const leftHdr = [...model.parentLines, ...model.unitLines];
    const rightHdr = ["CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", "Độc lập - Tự do - Hạnh phúc"];
    const hdrRowCount = Math.max(leftHdr.length, rightHdr.length);
    for (let i = 0; i < hdrRowCount; i++) {
      const rIdx = aoa.length;
      aoa.push([leftHdr[i] || "", "", "", rightHdr[i] || "", "", "", "", ""]);
      merges.push({ s: { r: rIdx, c: 0 }, e: { r: rIdx, c: 2 } }, { s: { r: rIdx, c: 3 }, e: { r: rIdx, c: 7 } });
    }
    {
      const rIdx = aoa.length;
      aoa.push([model.docNumberText, "", "", model.placeDate, "", "", "", ""]);
      merges.push({ s: { r: rIdx, c: 0 }, e: { r: rIdx, c: 2 } }, { s: { r: rIdx, c: 3 }, e: { r: rIdx, c: 7 } });
    }
    aoa.push([]);
    pushMerged("BÁO CÁO");
    pushMerged(model.subjectLine);
    aoa.push([]);

    const roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
    let secIdx = 0;
    const pushSection = (title) => pushMerged(`${roman[secIdx++]}. ${title.toLocaleUpperCase("vi-VN")}`);

    const pushInlineTable = (headers, rows) => {
      aoa.push(headers);
      for (const r of rows) aoa.push(r);
    };

    // I. Thông tin chung
    pushSection("Thông tin chung");
    pushMerged(`Nguồn dữ liệu: ${model.info.sourceLine}`);
    aoa.push([
      "Ngày chốt dữ liệu",
      excelDateCell(model.info.dataCutoffDate) || model.info.dataCutoffDate,
      "Kỳ báo cáo",
      model.info.periodLabel,
      "Mốc báo cáo (T)",
      excelDateCell(model.info.milestoneDate) || model.info.milestoneDate,
      "",
      "",
    ]);
    merges.push({ s: { r: aoa.length - 1, c: 5 }, e: { r: aoa.length - 1, c: 7 } });
    pushMerged(`Bộ lọc chung đang áp dụng: ${model.info.filtersText}`);
    pushMerged(
      `Ca phụ đã loại: ${fmtInt(model.info.secondaryRemovedInScope)} | Bản ghi gộp trùng: ${fmtInt(model.info.dupTotal)} (CCCD: ${fmtInt(model.info.dupCCCD)}, CMND: ${fmtInt(model.info.dupCMND)}, Ngày XNKĐ: ${fmtInt(model.info.dupXNKD)})` +
        (model.info.dupSuspectTotal != null
          ? ` | Số ca nghi trùng: ${fmtInt(model.info.dupSuspectTotal)} (${model.info.dupSuspectDetail || "Không có bản ghi nghi trùng"})`
          : ""),
    );
    if (model.info.dedupUnmergedCount > 0) {
      pushMerged(`Gỡ gộp trùng: Đã gỡ ${fmtInt(model.info.dedupUnmergedCount)} bản ghi khỏi gộp trùng theo quyết định người dùng.`);
    }
    aoa.push([]);

    // II. Chỉ số chính
    pushSection("Chỉ số chính");
    const kpiSheetRows = [
      ["Lũy tích phát hiện", model.kpis.total, `Tính tại mốc ${model.info.milestoneDate}`],
      ["Số người nhiễm HIV còn sống", model.kpis.alive, `Tính tại mốc ${model.info.milestoneDate}`],
      ["Số người nhiễm HIV tử vong", model.kpis.dead, `Tính tại mốc ${model.info.milestoneDate}`],
      ["Số ca tử vong không rõ ngày", model.kpis.unknown, "Chưa tính vào còn sống/tử vong"],
      ["Ca mới phát hiện (12 tháng gần nhất)", model.kpis.new12, model.kpis.new12Range ? `Từ ${model.kpis.new12Range}` : "12 tháng tính đến mốc T"],
      ["Tỷ lệ nhiễm HIV/100.000 dân", model.kpis.ratePer100k, model.kpis.popVal ? `Dân số: ${fmtInt(model.kpis.popVal)}` : "Chưa có dân số"],
      ["Còn sống đang điều trị ARV", model.kpis.artN, `Tỷ lệ: ${model.kpis.artPct}`],
    ];
    pushInlineTable(["Chỉ số", "Giá trị", "Ghi chú"], kpiSheetRows);
    if (model.kpis.notes) pushMerged("Ghi chú: " + model.kpis.notes);
    aoa.push([]);

    const dataSheets = [];
    const mainSheetCharts = [];
    const reserveChartSlot = (rowCount = 15) => {
      const fromRow = aoa.length;
      for (let i = 0; i < rowCount; i++) aoa.push([]);
      return { fromCol: 0, fromRow, toCol: 7, toRow: fromRow + rowCount - 1 };
    };
    dataSheets.push(["Chi_so_chinh", "Chỉ số chính", ["Chỉ số", "Giá trị", "Ghi chú"], kpiSheetRows, model.kpis.notes ? [model.kpis.notes] : []]);

    // Tier-specific tables
    const cmpBuilt = buildComparisonRows(model.comparison);
    const cmpNotes = [
      model.comparison.missing && model.comparison.missingNote,
      model.comparison.periodNote,
      model.comparison.warnNote,
    ].filter(Boolean);

    const appendComparisonChartAndSheet = (sheetName, sheetTitle, tier) => {
      const cmpSpec = buildComparisonChartSpec(cmpBuilt, tier);
      const extraChartRows = [];
      if (cmpSpec) {
        const baseLen = 3 + cmpBuilt.rows.length;
        const blockHeaderRow1 = baseLen + 2;
        const blockStart1 = blockHeaderRow1 + 1;
        const blockEnd1 = blockStart1 + cmpSpec.categories.length - 1;
        const pctFmt = cmpSpec.axisFormatCode || "0.0%";
        extraChartRows.push([], [cmpSpec.categoryHeader || "Chỉ số", ...cmpSpec.series.map((s) => s.name)]);
        cmpSpec.categories.forEach((cat, rIdx) => {
          extraChartRows.push([
            cat,
            ...cmpSpec.series.map((s) => ({ t: "n", v: Number(s.data[rIdx] || 0), z: pctFmt })),
          ]);
        });
        mainSheetCharts.push({
          chartSpec: cmpSpec,
          sheetRef: {
            sheetName,
            headerRow: blockHeaderRow1,
            dataStartRow: blockStart1,
            dataEndRow: blockEnd1,
            catCol: 0,
            seriesCols: cmpSpec.series.map((_, idx) => idx + 1),
          },
          anchor: reserveChartSlot(13),
        });
      }
      dataSheets.push([sheetName, sheetTitle, cmpBuilt.headers, [...cmpBuilt.rows, ...extraChartRows], cmpNotes]);
    };

    if (model.tier === "TINH") {
      pushSection("So sánh Cả nước – Khu vực – Tỉnh");
      pushInlineTable(cmpBuilt.headers, cmpBuilt.rows);
      for (const note of cmpNotes) pushMerged(note);
      appendComparisonChartAndSheet("So_sanh_3_cap", "So sánh Cả nước – Khu vực – Tỉnh", "TINH");
      aoa.push([]);

      pushSection("Ca mới phát hiện theo năm (5 năm gần nhất)");
      if (model.yearly5?.overview?.rows?.length) {
        pushMerged("1. Tổng ca mới và tử vong theo năm");
        pushInlineTable(model.yearly5.overview.headers, model.yearly5.overview.rows);
        dataSheets.push(["Ca_moi_5_nam", "Ca mới và tử vong 5 năm", model.yearly5.overview.headers, model.yearly5.overview.rows, []]);
      }
      if (model.yearly5?.bySex?.rows?.length) {
        const c = compactYearBreakdownForWord(model.yearly5.bySex);
        pushMerged("2. Theo giới tính");
        pushInlineTable(c.headers, c.rows);
        const yrSexSpec = buildYearly5SexChartSpec(model.yearly5);
        const extraChartRows = [];
        if (yrSexSpec) {
          const baseLen = 3 + model.yearly5.bySex.rows.length;
          const blockHeaderRow1 = baseLen + 2;
          const blockStart1 = blockHeaderRow1 + 1;
          const blockEnd1 = blockStart1 + yrSexSpec.categories.length - 1;
          extraChartRows.push([], ["Năm", ...yrSexSpec.series.map((s) => s.name)]);
          yrSexSpec.categories.forEach((cat, rIdx) => {
            extraChartRows.push([cat, ...yrSexSpec.series.map((s) => Number(s.data[rIdx] || 0))]);
          });
          mainSheetCharts.push({
            chartSpec: yrSexSpec,
            sheetRef: {
              sheetName: "Ca_moi_gioi",
              headerRow: blockHeaderRow1,
              dataStartRow: blockStart1,
              dataEndRow: blockEnd1,
              catCol: 0,
              seriesCols: yrSexSpec.series.map((_, idx) => idx + 1),
            },
            anchor: reserveChartSlot(15),
          });
        }
        dataSheets.push([
          "Ca_moi_gioi",
          "Ca mới 5 năm theo giới tính",
          model.yearly5.bySex.headers,
          [...model.yearly5.bySex.rows, ...extraChartRows],
          [],
        ]);
      }
      if (model.yearly5?.byRoute?.rows?.length) {
        const c = compactYearBreakdownForWord(model.yearly5.byRoute);
        pushMerged("3. Theo đường lây");
        pushInlineTable(c.headers, c.rows);
        dataSheets.push(["Ca_moi_duong_lay", "Ca mới 5 năm theo đường lây", model.yearly5.byRoute.headers, model.yearly5.byRoute.rows, []]);
      }
      if (model.yearly5?.byRisk?.rows?.length) {
        const c = compactYearBreakdownForWord(model.yearly5.byRisk);
        pushMerged("4. Theo nhóm đối tượng");
        pushInlineTable(c.headers, c.rows);
        dataSheets.push(["Ca_moi_doi_tuong", "Ca mới 5 năm theo nhóm đối tượng", model.yearly5.byRisk.headers, model.yearly5.byRisk.rows, []]);
      }
      aoa.push([]);

      pushSection("Phân bố theo khu vực (tỉnh cũ) và 5 xã/phường cao nhất");
      const regRows = (model.distribution?.byRegion || []).map((r) => [r.name, r.total, r.alive, r.dead, r.pct]);
      pushMerged("1. Phân bố theo khu vực (tỉnh cũ)");
      pushInlineTable(["Khu vực (tỉnh cũ)", "Lũy tích", "Còn sống", "Tử vong", "Tỷ trọng (%)"], regRows);
      dataSheets.push(["Phan_bo_khu_vuc", "Phân bố theo khu vực (tỉnh cũ)", ["Khu vực (tỉnh cũ)", "Lũy tích", "Còn sống", "Tử vong", "Tỷ trọng (%)"], regRows, []]);

      const top5Rows = (model.distribution?.top5Communes || []).map((r, i) => [i + 1, r.name, r.total, r.alive, r.dead]);
      pushMerged("2. 5 xã/phường có số ca nhiễm cao nhất");
      pushInlineTable(["STT", "Xã/Phường", "Lũy tích", "Còn sống", "Tử vong"], top5Rows);
      dataSheets.push(["Top_5_xa", "5 xã/phường có số ca nhiễm cao nhất", ["STT", "Xã/Phường", "Lũy tích", "Còn sống", "Tử vong"], top5Rows, []]);
      aoa.push([]);
    } else if (model.tier === "VIEN") {
      pushSection("So sánh Khu vực với Cả nước");
      pushInlineTable(cmpBuilt.headers, cmpBuilt.rows);
      for (const note of cmpNotes) pushMerged(note);
      appendComparisonChartAndSheet("So_sanh_KV_CN", "So sánh Khu vực với Cả nước", "VIEN");
      aoa.push([]);

      pushSection("Tổng hợp theo từng tỉnh/thành phố thuộc khu vực Viện");
      const provHeaders = ["Tỉnh/TP", "Lũy tích", "Còn sống", "Tử vong", "Ca mới 12 tháng", "Tỷ lệ/100.000 dân", "% ARV"];
      const provDataOnlyCount = (model.provinceTable?.rows || []).length;
      const provRows = (model.provinceTable?.rows || []).map((r) => [r.province, r.total, r.alive, r.dead, r.new12, r.ratePer100k, r.artPct]);
      const tot = model.provinceTable?.totals;
      if (provRows.length && tot) provRows.push(["Tổng cộng", tot.total, tot.alive, tot.dead, tot.new12, tot.ratePer100k, tot.artPct]);
      const provHeaderRow1 = aoa.length + 1;
      pushInlineTable(provHeaders, provRows);
      const missNote = model.provinceTable?.missingProvinces?.length
        ? [`Chưa có dữ liệu trong file nạp: ${model.provinceTable.missingProvinces.join(", ")}`]
        : [];
      for (const m of missNote) pushMerged(m);
      {
        const provSpec = buildProvinceBarChartSpec(model.provinceTable, 15);
        if (provSpec && provDataOnlyCount > 0) {
          const chartRows = Math.min(provDataOnlyCount, provSpec.rowCount);
          mainSheetCharts.push({
            chartSpec: provSpec,
            sheetRef: {
              sheetName: "Bao_cao",
              headerRow: provHeaderRow1,
              dataStartRow: provHeaderRow1 + 1,
              dataEndRow: provHeaderRow1 + chartRows,
              catCol: 0,
              seriesCols: [2, 3],
            },
            anchor: reserveChartSlot(Math.min(24, Math.max(15, chartRows + 8))),
          });
        }
      }
      aoa.push([]);
      dataSheets.push(["Theo_tinh_KV", "Tổng hợp theo từng tỉnh/TP thuộc khu vực Viện", provHeaders, provRows, missNote]);
    } else {
      pushSection("So sánh số liệu toàn quốc (đối chiếu)");
      pushInlineTable(cmpBuilt.headers, cmpBuilt.rows);
      for (const note of cmpNotes) pushMerged(note);
      appendComparisonChartAndSheet("So_sanh_Ca_nuoc", "So sánh số liệu toàn quốc", "TW");
      aoa.push([]);

      pushSection("Tổng hợp theo 4 Viện khu vực (QĐ 1108/QĐ-BYT)");
      const instHeaders = ["Viện khu vực", "Số tỉnh phụ trách", "Tỉnh có dữ liệu", "Lũy tích", "Còn sống", "Tử vong", "Ca mới 12 tháng", "% ARV", "Tỷ trọng"];
      const instDataOnlyCount = (model.instituteTable?.rows || []).length;
      const instRows = (model.instituteTable?.rows || []).map((r) => [
        r.name, r.assignedProvinces, r.activeProvinces, r.total, r.alive, r.dead, r.new12, r.artPct, r.sharePct,
      ]);
      const it = model.instituteTable?.totals;
      if (instRows.length && it) {
        instRows.push(["Tổng toàn quốc", it.assignedProvinces, it.activeProvinces, it.total, it.alive, it.dead, it.new12, it.artPct, "100,0%"]);
      }
      const instHeaderRow1 = aoa.length + 1;
      pushInlineTable(instHeaders.slice(0, 8), instRows.map((r) => r.slice(0, 8)));
      {
        const instSpec = buildInstituteBarChartSpec(model.instituteTable);
        if (instSpec && instDataOnlyCount > 0) {
          mainSheetCharts.push({
            chartSpec: instSpec,
            sheetRef: {
              sheetName: "Bao_cao",
              headerRow: instHeaderRow1,
              dataStartRow: instHeaderRow1 + 1,
              dataEndRow: instHeaderRow1 + instDataOnlyCount,
              catCol: 0,
              seriesCols: [4, 5],
            },
            anchor: reserveChartSlot(15),
          });
        }
      }
      aoa.push([]);
      dataSheets.push(["Theo_4_Vien", "Tổng hợp theo 4 Viện khu vực (QĐ 1108/QĐ-BYT)", instHeaders, instRows, []]);

      pushSection("Tổng hợp theo từng tỉnh/thành phố toàn quốc");
      const provHeaders = ["Tỉnh/TP", "Lũy tích", "Còn sống", "Tử vong", "Ca mới 12 tháng", "Tỷ lệ/100.000 dân", "% ARV"];
      const provDataOnlyCount = (model.provinceTable?.rows || []).length;
      const provRows = (model.provinceTable?.rows || []).map((r) => [r.province, r.total, r.alive, r.dead, r.new12, r.ratePer100k, r.artPct]);
      const tot = model.provinceTable?.totals;
      if (provRows.length && tot) provRows.push(["Tổng toàn quốc", tot.total, tot.alive, tot.dead, tot.new12, tot.ratePer100k, tot.artPct]);
      const provHeaderRow1 = aoa.length + 1;
      pushInlineTable(provHeaders, provRows);
      const missNote = model.provinceTable?.missingProvinces?.length
        ? [`Chưa có dữ liệu trong file nạp (${model.provinceTable.missingProvinces.length} tỉnh): ${model.provinceTable.missingProvinces.join(", ")}`]
        : [];
      for (const m of missNote) pushMerged(m);
      {
        const provSpec = buildProvinceBarChartSpec(model.provinceTable, 15);
        if (provSpec && provDataOnlyCount > 0) {
          const chartRows = Math.min(provDataOnlyCount, provSpec.rowCount);
          mainSheetCharts.push({
            chartSpec: provSpec,
            sheetRef: {
              sheetName: "Bao_cao",
              headerRow: provHeaderRow1,
              dataStartRow: provHeaderRow1 + 1,
              dataEndRow: provHeaderRow1 + chartRows,
              catCol: 0,
              seriesCols: [2, 3],
            },
            anchor: reserveChartSlot(Math.min(24, Math.max(15, chartRows + 8))),
          });
        }
      }
      aoa.push([]);
      dataSheets.push(["Theo_tinh_TQ", "Tổng hợp theo từng tỉnh/TP toàn quốc", provHeaders, provRows, missNote]);
    }

    // 95-95-95
    pushSection("Chuỗi 95-95-95");
    if (model.cascade959595.available) {
      const c95Headers = ["Chỉ số 95-95-95", "Số người", "Tỷ lệ", "Ghi chú / Nguồn"];
      const c95Rows = buildCascadeRows(model.cascade959595);
      pushInlineTable(c95Headers, c95Rows);
      dataSheets.push(["Chuoi_95_95_95", "Chuỗi 95-95-95", c95Headers, c95Rows, model.cascade959595.notes]);
    } else {
      pushMerged("Chưa có dữ liệu (chưa ghép nối HIV INFO – HMED và chưa có TT05 Bảng 4).");
      dataSheets.push(["Chuoi_95_95_95", "Chuỗi 95-95-95", ["Trạng thái"], [["chưa có dữ liệu"]], []]);
    }
    aoa.push([]);

    // PHCR
    pushSection(model.tier === "TINH" ? "Cảnh báo dịch PHCR" : "Cảnh báo dịch PHCR theo tỉnh/thành phố");
    pushMerged(`Tháng đánh giá T: ${model.phcr.evalMonthVi} | Cách tính SD: ${model.phcr.sdLabel} | X > μ + ${String(model.phcr.excessOverMean).replace(".", ",")} (theo dự thảo HD PHCR 01/12/2026 – chưa ban hành).`);
    if (model.tier === "TINH") {
      const phcrHeaders = ["Xã/Phường", "Mức", "X (12T)", "μ (TB nền)", "σ (SD)", "Ngưỡng μ+2σ", "Ca tháng T"];
      const phcrRows = model.phcr.alertedCommunes.map((c) => [
        c.commune, c.level === "red" ? "Đỏ" : "Vàng", c.X, Number(c.mu.toFixed(2)), Number(c.sd.toFixed(2)), Number(c.threshold.toFixed(2)), c.monthT,
      ]);
      if (phcrRows.length) pushInlineTable(phcrHeaders, phcrRows);
      else pushMerged("Không có xã/phường nào vượt ngưỡng cảnh báo PHCR.");
      dataSheets.push(["Canh_bao_PHCR", "Cảnh báo dịch PHCR", phcrHeaders, phcrRows, [PHCR_DISCLAIMER]]);
    } else {
      const phcrHeaders = ["Tỉnh/TP", "Số xã cảnh báo", "Tổng xã có ca", "Xã mức Đỏ", "Xã mức Vàng", "Tỷ lệ xã cảnh báo"];
      const phcrRows = (model.phcr.provinceSummary || []).map((r) => [
        r.province, r.alertCount, r.totalCommunesWithCases, r.redCount, r.yellowCount, r.pctAlerted,
      ]);
      if (phcrRows.length) pushInlineTable(phcrHeaders, phcrRows);
      else pushMerged("Không có dữ liệu cảnh báo PHCR theo tỉnh.");
      dataSheets.push(["PHCR_theo_tinh", "Cảnh báo dịch PHCR theo tỉnh/thành phố", phcrHeaders, phcrRows, [PHCR_DISCLAIMER]]);
    }
    pushMerged(PHCR_DISCLAIMER);
    aoa.push([]);

    // Chất lượng dữ liệu A/B/C
    pushSection("Chất lượng dữ liệu");
    pushMerged("A. Thiếu thông tin (trong số còn sống)");
    const qAHeaders = model.quality.partA.headers.length ? model.quality.partA.headers : ["Chỉ số", "Số hồ sơ", "Mẫu số", "Tỷ lệ"];
    pushInlineTable(qAHeaders, model.quality.partA.rows);
    dataSheets.push(["CLDL_Thieu_TT", "A. Thiếu thông tin (trong số còn sống)", qAHeaders, model.quality.partA.rows, []]);

    pushMerged("B. Xét nghiệm nhiễm mới");
    const qBHeaders = model.quality.partB.headers.length ? model.quality.partB.headers : ["Chỉ số", "Số hồ sơ / tỷ lệ"];
    pushInlineTable(qBHeaders, model.quality.partB.rows);
    dataSheets.push(["CLDL_XNNM", "B. Tình hình thực hiện xét nghiệm nhiễm mới", qBHeaders, model.quality.partB.rows, []]);

    pushMerged("C. Lỗi logic và cờ chất lượng");
    const qCHeaders = model.quality.partC.headers.length ? model.quality.partC.headers : ["Chỉ số", "Số hồ sơ"];
    pushInlineTable(qCHeaders, model.quality.partC.rows);
    dataSheets.push(["CLDL_Loi_logic", "C. Lỗi logic và cờ chất lượng", qCHeaders, model.quality.partC.rows, []]);
    aoa.push([]);

    // Nhận xét, kiến nghị
    pushSection("Nhận xét, kiến nghị");
    const prHeaders = ["STT", "Mức", "Nhóm", "Dữ kiện ghi nhận", "Câu hỏi cần tìm hiểu"];
    const prRows = model.problems.map((pr, idx) => [idx + 1, pr.level === "red" ? "Đỏ" : "Vàng", pr.group, pr.fact, pr.question]);
    if (prRows.length) pushInlineTable(prHeaders, prRows);
    else pushMerged("Không có tín hiệu Đỏ/Vàng nào vượt ngưỡng cảnh báo.");
    dataSheets.push(["Nhan_xet_Van_de", "Tín hiệu Đỏ/Vàng từ tab Vấn đề (dữ kiện + câu hỏi)", prHeaders, prRows, []]);
    for (let i = 0; i < 4; i++) pushMerged("");
    aoa.push([]);

    // Nơi nhận & Khối ký
    {
      const rIdx = aoa.length;
      aoa.push(["Nơi nhận:", "", "", "", model.signerTitle.toLocaleUpperCase("vi-VN"), "", "", ""]);
      merges.push({ s: { r: rIdx, c: 0 }, e: { r: rIdx, c: 3 } }, { s: { r: rIdx, c: 4 }, e: { r: rIdx, c: 7 } });
    }
    for (const lineText of model.recipientLines) {
      const rIdx = aoa.length;
      aoa.push([lineText, "", "", "", "", "", "", ""]);
      merges.push({ s: { r: rIdx, c: 0 }, e: { r: rIdx, c: 3 } }, { s: { r: rIdx, c: 4 }, e: { r: rIdx, c: 7 } });
    }
    {
      const rIdx = aoa.length;
      aoa.push(["", "", "", "", "", "", "", ""]);
      merges.push({ s: { r: rIdx, c: 0 }, e: { r: rIdx, c: 3 } }, { s: { r: rIdx, c: 4 }, e: { r: rIdx, c: 7 } });
    }

    const wsMain = aoaToSheetVi(XLSX, aoa);
    wsMain["!merges"] = merges;
    wsMain["!cols"] = [
      { wch: 30 },
      { wch: 16 },
      { wch: 16 },
      { wch: 24 },
      { wch: 26 },
      { wch: 16 },
      { wch: 16 },
      { wch: 16 },
    ];
    wsMain["!pageSetup"] = { paperSize: 9, orientation: "portrait", fitToWidth: 1, fitToHeight: 0 };
    XLSX.utils.book_append_sheet(wb, wsMain, sanitizeSheetName("Bao_cao", "Bao_cao", usedNames));

    for (const [sheetName, title, headers, rows, notes] of dataSheets) {
      appendTableSheet(XLSX, wb, usedNames, sheetName, title, headers, rows, notes);
    }

    const baseBytes = new Uint8Array(XLSX.write(wb, { bookType: "xlsx", type: "array", compression: false }));
    return patchXlsxReportBytes(baseBytes, {
      hideGridLinesSheets: [1],
      sheetCharts: mainSheetCharts.length ? [{ sheetIndex: 1, charts: mainSheetCharts }] : [],
    });
  }

  async function exportWord(rawPayload) {
    const bridge = window.HEADBridge;
    if (!bridge || typeof bridge.saveFile !== "function") {
      throw new Error("Thiếu HEADBridge.saveFile để lưu báo cáo Word.");
    }
    const XLSX = typeof bridge.ensureLib === "function" ? await bridge.ensureLib("xlsx").catch(() => null) : null;
    const filename = getExportFilename(rawPayload, "docx");
    const bytes = buildDocxBytes(rawPayload, XLSX);
    const saved = await bridge.saveFile(filename, bytes);
    return { saved, filename, bytes: bytes.length };
  }

  async function exportExcel(rawPayload) {
    const bridge = window.HEADBridge;
    if (!bridge || typeof bridge.saveFile !== "function" || typeof bridge.ensureLib !== "function") {
      throw new Error("Thiếu HEADBridge để lưu báo cáo Excel.");
    }
    const XLSX = await bridge.ensureLib("xlsx");
    const filename = getExportFilename(rawPayload, "xlsx");
    const bytes = buildXlsxBytes(XLSX, rawPayload);
    const saved = await bridge.saveFile(filename, bytes);
    return { saved, filename, bytes: bytes.byteLength || bytes.length || 0 };
  }

  window.HEADReportTier = Object.freeze({
    PHCR_DISCLAIMER,
    defaultHeaderConfig,
    getExportFilename,
    buildModel,
    buildDocxBytes,
    buildXlsxBytes,
    exportWord,
    exportExcel,
  });
})();
