(() => {
  "use strict";

  const core = window.HEADNd30Core;
  if (!core) {
    throw new Error("Thiếu module lõi NĐ30 (window.HEADNd30Core) trước report-xa.js.");
  }

  const {
    PHCR_DISCLAIMER,
    PRINT_WIDTH,
    fmtInt,
    fmtDec,
    fmtDateStamp,
    formatNd30DateBlank,
    formatCutoffDdMmYyyy,
    normalizeDisplayDatesVi,
    excelDateCell,
    aoaToSheetVi,
    runXml,
    pXml,
    headingXml,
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

  const XA_ADMIN_UNIT_UPPER = "XÃ/PHƯỜNG ......";
  const XA_ADMIN_UNIT_DISPLAY = "xã/phường ......";

  function cleanSpaces(str) {
    return String(str ?? "").replace(/\s+/g, " ").trim();
  }

  function splitXaHeaderLines(text, maxChars = 22) {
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

  function formatParentHeaderLines() {
    return ["ỦY BAN NHÂN DÂN", XA_ADMIN_UNIT_UPPER];
  }

  function formatUnitHeaderLines() {
    return ["TRẠM Y TẾ", XA_ADMIN_UNIT_UPPER];
  }

  function formatParentHeader() {
    return formatParentHeaderLines().join(" ");
  }

  function formatUnitHeader() {
    return formatUnitHeaderLines().join(" ");
  }

  function formatSourceLine(payload) {
    const hivPart = payload.hivSourceName ? `HIV INFO (${payload.hivSourceName})` : "HIV INFO";
    if (payload.hmedLinked) return `${hivPart}; HMED (đã nạp và ghép nối)`;
    if (payload.hmedLoaded) return `${hivPart}; HMED (đã nạp)`;
    return hivPart;
  }

  function formatPhcrStatus(phcr) {
    if (!phcr || !phcr.available) {
      return {
        hasAlertText: "Không đủ dữ liệu để đánh giá PHCR",
        levelText: "Không",
      };
    }
    if (phcr.alert) {
      const levelText = phcr.level === "red" ? "Đỏ" : phcr.level === "yellow" ? "Vàng" : "Có";
      return {
        hasAlertText: `Có cảnh báo (Mức ${levelText})`,
        levelText,
      };
    }
    return {
      hasAlertText: "Không có cảnh báo",
      levelText: "Không",
    };
  }

  function buildSummaryModel(rawPayload) {
    const p = rawPayload || {};
    const communeName = String(p.communeName || "Không xác định").trim();
    const provinceName = String(p.provinceName || "Không xác định").trim();
    const exportDateObj = p.exportDateObj instanceof Date ? p.exportDateObj : new Date();
    const k = p.kpis || {};
    const total = Number(k.total || 0);
    const alive = Number(k.alive || 0);
    const dead = Number(k.dead || 0);
    const new12 = Number(k.new12 || 0);
    const artN = Number(k.artN || 0);
    const artPct = String(k.artPct || (alive ? ((100 * artN) / alive).toFixed(1).replace(".", ",") + "%" : "—"));
    const artDisplay = `${fmtInt(artN)} (${artPct})`;
    const kpiNotes = [
      k.unknown && `${fmtInt(k.unknown)} ca tử vong không rõ ngày – chưa tính vào còn sống/tử vong`,
      k.missingDx && `${fmtInt(k.missingDx)} hồ sơ thiếu/sai ngày XNKĐ`,
      k.connected != null && `Từng kết nối điều trị theo hồ sơ: ${fmtInt(k.connected)} ca còn sống`,
      k.missingArvStart && `${fmtInt(k.missingArvStart)} ca có ghi nhận điều trị nhưng thiếu/sai ngày bắt đầu ARV`,
      k.artUnknown && `${fmtInt(k.artUnknown)} ca chưa xác định ARV tại mốc báo cáo`,
    ].filter(Boolean).join(" · ");

    const yearly5 = Array.isArray(p.yearly5) ? p.yearly5.slice(0, 5) : [];
    const yTotals = yearly5.reduce(
      (acc, row) => ({
        male: acc.male + Number(row.male || 0),
        female: acc.female + Number(row.female || 0),
        unknown: acc.unknown + Number(row.unknown || 0),
        total: acc.total + Number(row.total || 0),
      }),
      { male: 0, female: 0, unknown: 0, total: 0 },
    );

    const phcr = p.phcr || { available: false };
    const phcrStatus = formatPhcrStatus(phcr);

    const rev = p.review || {};
    const reviewItems = [
      {
        stt: 1,
        label: "Số ca cần rà soát hiện trạng cư trú (không có thực tế / mất dấu / chưa rõ)",
        count: Number(rev.htctCount || 0),
        note: "Người còn sống (dữ liệu thô)",
      },
      {
        stt: 2,
        label: "Số ca thiếu CCCD/CMND",
        count: Number(rev.missingIdCount || 0),
        note: "Người còn sống thiếu cả CCCD và CMND",
      },
      {
        stt: 3,
        label: "Số ca có lỗi logic",
        count: Number(rev.logicErrorCount || 0),
        note: "Người còn sống có ≥ 1 cờ logic",
      },
      {
        stt: 4,
        label: "Số ca nghi trùng",
        count: Number(rev.dupCount || 0),
        note: rev.dupDetail || "Bản ghi trùng đã gộp / nghi trùng",
      },
    ];
    if (rev.hmedLinked && rev.hivOnlyNoArtCount != null) {
      reviewItems.push({
        stt: 5,
        label: "Số ca “Chỉ HIV INFO – chưa có thông tin điều trị” (đối chiếu HMED)",
        count: Number(rev.hivOnlyNoArtCount || 0),
        note: "Chưa ghép được hồ sơ điều trị HMED",
      });
    }

    const ov = p.headerOverride || {};
    const ovParent = cleanSpaces(ov.parentAgency);
    const ovUnit = cleanSpaces(ov.issuingAgency);
    const ovSigner = cleanSpaces(ov.signerTitle);
    const ovPlace = cleanSpaces(ov.place);
    const adminUnitUpper = XA_ADMIN_UNIT_UPPER;
    const parentHeaderLines = ovParent ? splitXaHeaderLines(ovParent, 22) : formatParentHeaderLines();
    const unitHeaderLines = ovUnit ? splitXaHeaderLines(ovUnit, 22) : formatUnitHeaderLines();
    const signerTitle = ovSigner || "TRƯỞNG TRẠM";
    const adminUnitDisplay = XA_ADMIN_UNIT_DISPLAY;
    const cutoffDateFormatted = formatCutoffDdMmYyyy(p.cutoffDate, p.cutoffIso);
    const subjectLine = `Tình hình dịch HIV/AIDS trên địa bàn ${adminUnitDisplay} đến ngày ${cutoffDateFormatted}`;

    return {
      adminUnitUpper,
      parentHeaderLines,
      unitHeaderLines,
      parentHeader: parentHeaderLines.join(" "),
      unitHeader: unitHeaderLines.join(" "),
      signerTitle,
      adminUnitDisplay,
      subjectLine,
      placeDate: formatNd30DateBlank(ovPlace),
      exportDateObj,
      communeName,
      provinceName,
      periodLabel: normalizeDisplayDatesVi(String(p.periodLabel || "—")),
      cutoffDate: cutoffDateFormatted,
      cutoffDateFormatted,
      kpiNotes: normalizeDisplayDatesVi(kpiNotes),
      sourceLine: formatSourceLine(p),
      secondaryRemovedInScope: Number(p.secondaryRemovedInScope || 0),
      kpis: {
        total,
        alive,
        dead,
        new12,
        new12Range: normalizeDisplayDatesVi(String(k.new12Range || "")),
        artN,
        artPct,
        artDisplay,
      },
      yearly5,
      yTotals,
      yearly5Note: normalizeDisplayDatesVi(String(p.yearly5Note || "")),
      phcr,
      phcrStatus,
      reviewItems,
    };
  }

  function buildYearly5ChartSpec(model, { includeUnknown = true } = {}) {
    if (!Array.isArray(model.yearly5) || !model.yearly5.length) return null;
    const series = [
      { name: "Nam", color: "2A78D6", data: model.yearly5.map((r) => Number(r.male || 0)) },
      { name: "Nữ", color: "E87BA4", data: model.yearly5.map((r) => Number(r.female || 0)) },
    ];
    if (includeUnknown && model.yTotals.unknown > 0) {
      series.push({ name: "Chưa rõ", color: "9AA5B4", data: model.yearly5.map((r) => Number(r.unknown || 0)) });
    }
    return {
      title: "Ca mới phát hiện theo năm và giới tính (5 năm gần nhất)",
      kind: "col-stacked",
      categoryHeader: "Năm",
      categories: model.yearly5.map((r) => String(r.label || r.year || "")),
      series,
    };
  }

  // ==================== DOCX (OOXML, NĐ30) ====================
  function buildDocumentXml(model) {
    const parts = [];
    const charts = [];
    const pushChart = (spec, { name, cx = 5580000, cy = 2950000 } = {}) => {
      if (!spec || !spec.categories?.length || !spec.series?.length) return;
      const rId = `rId${4 + charts.length}`;
      charts.push({ rId, spec });
      parts.push(buildWordChartParagraphXml({ rId, docPrId: charts.length, name: name || "BieuDo" + charts.length, cx, cy }));
    };

    // --- NĐ30/2020 Header & Title ---
    const maxAgencyLineLen = Math.max(
      ...model.parentHeaderLines.map((s) => s.length),
      ...model.unitHeaderLines.map((s) => s.length),
    );
    const agencySz = maxAgencyLineLen > 21 ? 24 : 26;
    const placeDateSz = model.placeDate.length > 46 ? 24 : 26;
    parts.push(
      ...buildNd30HeaderParts({
        parentLines: model.parentHeaderLines,
        unitLines: model.unitHeaderLines,
        docNumberText: "Số:        /BC-TYT",
        placeDate: model.placeDate,
        subjectLine: model.subjectLine,
        agencySz,
        placeDateSz,
      }),
    );

    // --- I. Thông tin chung ---
    parts.push(headingXml("I. Thông tin chung"));
    const infoItems = [
      ["Tên xã/phường: ", model.communeName, "   |   Tỉnh/Thành phố: ", model.provinceName],
      ["Kỳ báo cáo: ", model.periodLabel, "   |   Tính đến ngày: ", model.cutoffDate],
      ["Nguồn dữ liệu: ", model.sourceLine],
    ];
    for (const segs of infoItems) {
      const runs = segs.map((txt, idx) => runXml(txt, { sz: 26, bold: idx % 2 === 0 }));
      parts.push(pXml(runs, { align: "left", before: 0, after: 120, line: 276 }));
    }
    if (model.secondaryRemovedInScope > 0) {
      parts.push(
        pXml(
          [
            runXml(
              `Ghi chú dữ liệu: Số liệu đã loại ${fmtInt(model.secondaryRemovedInScope)} Ca phụ và gộp trùng 3 bước (CCCD → CMND → Ngày XNKĐ).`,
              { sz: 26, italic: true },
            ),
          ],
          { align: "left", before: 0, after: 120, line: 276 },
        ),
      );
    }

    // --- II. Năm chỉ số chính (bảng một dòng) ---
    parts.push(headingXml("II. Năm chỉ số chính"));
    const kpiWidths = [1650, 1550, 1450, 2100, 2321]; // sum = 9071
    const kpiHeaders = [
      "Lũy tích phát hiện",
      "Số còn sống",
      "Số tử vong",
      "Mới phát hiện (12 tháng gần nhất)",
      "Còn sống đang điều trị ARV (tỷ lệ %)",
    ];
    const kpiValues = [
      fmtInt(model.kpis.total),
      fmtInt(model.kpis.alive),
      fmtInt(model.kpis.dead),
      fmtInt(model.kpis.new12),
      model.kpis.artDisplay,
    ];
    parts.push(
      tableXml(kpiWidths, [
        trXml(
          kpiHeaders.map((h, i) =>
            cellXml(pXml([runXml(h, { sz: 24, bold: true })], { align: "center", before: 20, after: 20, line: 240 }), {
              width: kpiWidths[i],
              fill: "F2F2F2",
            }),
          ),
          { isHeader: true },
        ),
        trXml(
          kpiValues.map((v, i) =>
            cellXml(pXml([runXml(v, { sz: 26, bold: true })], { align: "center", before: 30, after: 30, line: 240 }), {
              width: kpiWidths[i],
            }),
          ),
        ),
      ]),
    );
    if (model.kpis.new12Range) {
      parts.push(
        pXml(
          [
            runXml(
              `Tính đến ngày ${model.cutoffDateFormatted}. 12 tháng gần nhất từ ${model.kpis.new12Range}. Tỷ lệ ARV tính trên số còn sống (${fmtInt(model.kpis.artN)}/${fmtInt(model.kpis.alive)}).${model.kpiNotes ? " " + model.kpiNotes + "." : ""}`,
              { sz: 26, italic: true },
            ),
          ],
          { align: "left", before: 120, after: 120, line: 276 },
        ),
      );
    }

    // --- III. Ca mới phát hiện theo năm (5 năm gần nhất, chia theo giới) ---
    parts.push(headingXml("III. Ca mới phát hiện theo năm (5 năm gần nhất)"));
    const yrWidths = [2471, 2200, 2200, 2200]; // sum = 9071
    const yrRows = [
      trXml(
        ["Năm", "Nam", "Nữ", "Tổng"].map((h, i) =>
          cellXml(pXml([runXml(h, { sz: 26, bold: true })], { align: "center", before: 20, after: 20, line: 240 }), {
            width: yrWidths[i],
            fill: "F2F2F2",
          }),
        ),
        { isHeader: true },
      ),
    ];
    for (const row of model.yearly5) {
      yrRows.push(
        trXml([
          cellXml(pXml([runXml(row.label, { sz: 26 })], { align: "center", before: 20, after: 20, line: 240 }), {
            width: yrWidths[0],
          }),
          cellXml(pXml([runXml(fmtInt(row.male), { sz: 26 })], { align: "right", before: 20, after: 20, line: 240 }), {
            width: yrWidths[1],
          }),
          cellXml(pXml([runXml(fmtInt(row.female), { sz: 26 })], { align: "right", before: 20, after: 20, line: 240 }), {
            width: yrWidths[2],
          }),
          cellXml(
            pXml([runXml(fmtInt(row.total), { sz: 26, bold: true })], { align: "right", before: 20, after: 20, line: 240 }),
            { width: yrWidths[3] },
          ),
        ]),
      );
    }
    yrRows.push(
      trXml([
        cellXml(pXml([runXml("Tổng 5 năm", { sz: 26, bold: true })], { align: "center", before: 20, after: 20, line: 240 }), {
          width: yrWidths[0],
          fill: "F7F7F7",
        }),
        cellXml(
          pXml([runXml(fmtInt(model.yTotals.male), { sz: 26, bold: true })], {
            align: "right",
            before: 20,
            after: 20,
            line: 240,
          }),
          { width: yrWidths[1], fill: "F7F7F7" },
        ),
        cellXml(
          pXml([runXml(fmtInt(model.yTotals.female), { sz: 26, bold: true })], {
            align: "right",
            before: 20,
            after: 20,
            line: 240,
          }),
          { width: yrWidths[2], fill: "F7F7F7" },
        ),
        cellXml(
          pXml([runXml(fmtInt(model.yTotals.total), { sz: 26, bold: true })], {
            align: "right",
            before: 20,
            after: 20,
            line: 240,
          }),
          { width: yrWidths[3], fill: "F7F7F7" },
        ),
      ]),
    );
    parts.push(tableXml(yrWidths, yrRows));
    const yrNotes = [];
    if (model.yearly5Note) yrNotes.push(model.yearly5Note);
    if (model.yTotals.unknown > 0) {
      yrNotes.push(`Trong tổng 5 năm có ${fmtInt(model.yTotals.unknown)} ca chưa rõ giới tính.`);
    }
    if (yrNotes.length) {
      parts.push(
        pXml([runXml(yrNotes.join(" "), { sz: 26, italic: true })], { align: "left", before: 120, after: 120, line: 276 }),
      );
    }
    const yrChartSpec = buildYearly5ChartSpec(model, { includeUnknown: true });
    if (yrChartSpec) {
      pushChart(yrChartSpec, { name: "CaMoi5NamTheoGioi", cx: 5580000, cy: 2950000 });
    }

    // --- IV. Cảnh báo dịch PHCR của xã ---
    parts.push(headingXml("IV. Cảnh báo dịch PHCR của xã"));
    const phcr = model.phcr;
    parts.push(
      pXml(
        [
          runXml("Kết quả đánh giá PHCR: ", { sz: 26, bold: true }),
          runXml(model.phcrStatus.hasAlertText, { sz: 26, bold: true }),
          runXml(
            `   |   Tháng đánh giá T: ${phcr.evalMonthVi || "—"}` +
              (phcr.sdLabel ? `   |   Cách tính SD: ${phcr.sdLabel}` : ""),
            { sz: 26 },
          ),
        ],
        { align: "left", before: 0, after: 120, line: 276 },
      ),
    );
    const phcrWidths = [1321, 950, 950, 950, 1050, 1250, 1300, 1300]; // sum = 9071
    const phcrHeaders = ["Tháng T", "A", "B", "C", "X", "μ (TB nền)", "Ngưỡng μ+2σ", `Ngưỡng μ+${String(phcr.excessOverMean ?? 2).replace(".", ",")}`];
    const phcrVals = phcr.available
      ? [
          phcr.evalMonthVi || "—",
          fmtInt(phcr.A),
          fmtInt(phcr.B),
          fmtInt(phcr.C),
          fmtInt(phcr.X),
          fmtDec(phcr.mu, 2),
          fmtDec(phcr.threshold, 2),
          fmtDec(phcr.meanPlusK, 2),
        ]
      : ["—", "—", "—", "—", "—", "—", "—", "—"];
    parts.push(
      tableXml(phcrWidths, [
        trXml(
          phcrHeaders.map((h, i) =>
            cellXml(pXml([runXml(h, { sz: 24, bold: true })], { align: "center", before: 20, after: 20, line: 240 }), {
              width: phcrWidths[i],
              fill: "F2F2F2",
            }),
          ),
          { isHeader: true },
        ),
        trXml(
          phcrVals.map((v, i) =>
            cellXml(
              pXml([runXml(v, { sz: 24, bold: i === 4 })], { align: "center", before: 20, after: 20, line: 240 }),
              { width: phcrWidths[i] },
            ),
          ),
        ),
      ]),
    );
    const phcrDetailParts = [];
    if (phcr.available) {
      phcrDetailParts.push(`Độ lệch chuẩn σ = ${fmtDec(phcr.sd, 2)}`);
      if (phcr.minMonthly != null) {
        phcrDetailParts.push(`Ca tháng T = ${fmtInt(phcr.monthT)} (ngưỡng bổ sung theo tháng ≥ ${fmtInt(phcr.minMonthly)})`);
      } else {
        phcrDetailParts.push(`Ca tháng T = ${fmtInt(phcr.monthT)}`);
      }
      if (!phcr.hasSufficientBaseline && phcr.insufficientBaselineMessage) {
        phcrDetailParts.push(phcr.insufficientBaselineMessage);
      }
    }
    if (phcrDetailParts.length) {
      parts.push(
        pXml([runXml(phcrDetailParts.join("; ") + ".", { sz: 26 })], { align: "left", before: 120, after: 120, line: 276 }),
      );
    }
    parts.push(
      pXml([runXml(PHCR_DISCLAIMER, { sz: 26, bold: true, italic: true })], {
        align: "left",
        before: phcrDetailParts.length ? 0 : 120,
        after: 120,
        line: 276,
      }),
    );

    // --- V. Việc cần rà soát (chỉ ghi số lượng, không định danh) ---
    parts.push(headingXml("V. Việc cần rà soát (chỉ ghi số lượng, không định danh)"));
    const revWidths = [700, 5071, 1300, 2000]; // sum = 9071
    const revRows = [
      trXml(
        ["STT", "Nội dung cần rà soát", "Số lượng (ca)", "Ghi chú"].map((h, i) =>
          cellXml(pXml([runXml(h, { sz: 24, bold: true })], { align: "center", before: 20, after: 20, line: 240 }), {
            width: revWidths[i],
            fill: "F2F2F2",
          }),
        ),
        { isHeader: true },
      ),
    ];
    for (const item of model.reviewItems) {
      revRows.push(
        trXml([
          cellXml(pXml([runXml(String(item.stt), { sz: 24 })], { align: "center", before: 20, after: 20, line: 240 }), {
            width: revWidths[0],
          }),
          cellXml(pXml([runXml(item.label, { sz: 24 })], { align: "left", before: 20, after: 20, line: 240 }), {
            width: revWidths[1],
          }),
          cellXml(
            pXml([runXml(fmtInt(item.count), { sz: 24, bold: true })], { align: "right", before: 20, after: 20, line: 240 }),
            { width: revWidths[2] },
          ),
          cellXml(pXml([runXml(item.note, { sz: 24, italic: true })], { align: "left", before: 20, after: 20, line: 240 }), {
            width: revWidths[3],
          }),
        ]),
      );
    }
    parts.push(tableXml(revWidths, revRows));

    // --- VI. Nhận xét, kiến nghị ---
    parts.push(headingXml("VI. Nhận xét, kiến nghị"));
    parts.push(buildBlankBoxXml(4));

    // --- Nơi nhận & Khối ký (NĐ30/2020 Phụ lục I) ---
    const recipientLines = [
      `- UBND ${model.adminUnitDisplay} (để b/c);`,
      "- Trung tâm Y tế khu vực (để b/c);",
      "- Trung tâm Kiểm soát bệnh tật tỉnh/TP (để b/c);",
      "- Lưu: VT.",
    ];
    parts.push(
      ...buildNd30SignatureParts({
        recipientLines,
        signerTitle: model.signerTitle,
      }),
    );

    return {
      documentXml: wrapDocumentXml(parts, { hasCharts: charts.length > 0 }),
      charts,
    };
  }

  function buildDocxBytes(rawPayload, XLSX = null) {
    const model = buildSummaryModel(rawPayload);
    const { documentXml, charts } = buildDocumentXml(model);
    const xlsxLib = XLSX || (typeof window !== "undefined" ? window.XLSX : null);
    return packDocx({
      documentXml,
      title: "Báo cáo tình hình dịch HIV/AIDS tuyến xã",
      creator: "HEAD",
      exportDateObj: model.exportDateObj,
      charts,
      XLSX: xlsxLib,
    });
  }

  // ==================== EXCEL (Compact XA A4 Sheet) ====================
  function buildXlsxBytes(XLSX, rawPayload) {
    const model = buildSummaryModel(rawPayload);
    const phcr = model.phcr;
    const aoa = [];
    const merges = [];

    const pushMerged = (rowArr, colEnd = 7) => {
      const rIdx = aoa.length;
      aoa.push(rowArr);
      merges.push({ s: { r: rIdx, c: 0 }, e: { r: rIdx, c: colEnd } });
      return rIdx;
    };

    const leftHdr = [...model.parentHeaderLines, ...model.unitHeaderLines];
    const rightHdr = ["CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", "Độc lập - Tự do - Hạnh phúc"];
    const hdrRowCount = Math.max(leftHdr.length, rightHdr.length);
    for (let i = 0; i < hdrRowCount; i++) {
      const rIdx = aoa.length;
      aoa.push([leftHdr[i] || "", "", "", rightHdr[i] || "", "", "", "", ""]);
      merges.push({ s: { r: rIdx, c: 0 }, e: { r: rIdx, c: 2 } }, { s: { r: rIdx, c: 3 }, e: { r: rIdx, c: 7 } });
    }
    {
      const rIdx = aoa.length;
      aoa.push(["Số:        /BC-TYT", "", "", model.placeDate, "", "", "", ""]);
      merges.push({ s: { r: rIdx, c: 0 }, e: { r: rIdx, c: 2 } }, { s: { r: rIdx, c: 3 }, e: { r: rIdx, c: 7 } });
    }
    aoa.push([]);

    pushMerged(["BÁO CÁO"]);
    pushMerged([model.subjectLine]);
    aoa.push([]);

    // I. Thông tin chung
    pushMerged(["I. THÔNG TIN CHUNG"]);
    aoa.push(["Tên xã/phường", model.communeName, "", "Tỉnh/Thành phố", model.provinceName, "", "", ""]);
    merges.push(
      { s: { r: aoa.length - 1, c: 1 }, e: { r: aoa.length - 1, c: 2 } },
      { s: { r: aoa.length - 1, c: 4 }, e: { r: aoa.length - 1, c: 7 } },
    );
    aoa.push(["Kỳ báo cáo", model.periodLabel, "", "Tính đến ngày", excelDateCell(model.cutoffDateFormatted) || model.cutoffDateFormatted, "", "", ""]);
    merges.push(
      { s: { r: aoa.length - 1, c: 1 }, e: { r: aoa.length - 1, c: 2 } },
      { s: { r: aoa.length - 1, c: 4 }, e: { r: aoa.length - 1, c: 7 } },
    );
    aoa.push(["Nguồn dữ liệu", model.sourceLine, "", "", "", "", "", ""]);
    merges.push({ s: { r: aoa.length - 1, c: 1 }, e: { r: aoa.length - 1, c: 7 } });
    if (model.secondaryRemovedInScope > 0) {
      pushMerged([
        `Ghi chú dữ liệu: Đã loại ${fmtInt(model.secondaryRemovedInScope)} Ca phụ và gộp trùng 3 bước (CCCD → CMND → Ngày XNKĐ).`,
      ]);
    }
    aoa.push([]);

    // II. Năm chỉ số chính (bảng một dòng)
    pushMerged(["II. NĂM CHỈ SỐ CHÍNH"]);
    aoa.push([
      "Lũy tích phát hiện",
      "Số còn sống",
      "Số tử vong",
      "Mới phát hiện (12 tháng gần nhất)",
      "Còn sống đang điều trị ARV (tỷ lệ %)",
    ]);
    aoa.push([
      model.kpis.total,
      model.kpis.alive,
      model.kpis.dead,
      model.kpis.new12,
      model.kpis.artDisplay,
    ]);
    if (model.kpis.new12Range) {
      pushMerged([
        `Tính đến ngày ${model.cutoffDateFormatted}. 12 tháng gần nhất từ ${model.kpis.new12Range}. Tỷ lệ ARV tính trên số còn sống (${fmtInt(model.kpis.artN)}/${fmtInt(model.kpis.alive)}).${model.kpiNotes ? " " + model.kpiNotes + "." : ""}`,
      ]);
    }
    aoa.push([]);

    // III. Ca mới phát hiện theo năm (5 năm gần nhất)
    pushMerged(["III. CA MỚI PHÁT HIỆN THEO NĂM (5 NĂM GẦN NHẤT)"]);
    const yrHeaderRow1 = aoa.length + 1;
    aoa.push(["Năm", "Nam", "Nữ", "Tổng"]);
    const yrDataStart1 = aoa.length + 1;
    for (const row of model.yearly5) {
      aoa.push([row.label, Number(row.male || 0), Number(row.female || 0), Number(row.total || 0)]);
    }
    const yrDataEnd1 = aoa.length;
    aoa.push(["Tổng 5 năm", model.yTotals.male, model.yTotals.female, model.yTotals.total]);
    if (model.yearly5Note || model.yTotals.unknown > 0) {
      const notes = [model.yearly5Note];
      if (model.yTotals.unknown > 0) notes.push(`Trong đó có ${fmtInt(model.yTotals.unknown)} ca chưa rõ giới tính.`);
      pushMerged([notes.filter(Boolean).join(" ")]);
    }
    const excelCharts = [];
    const yrChartSpecExcel = buildYearly5ChartSpec(model, { includeUnknown: false });
    if (yrChartSpecExcel && yrDataEnd1 >= yrDataStart1) {
      const chartFromRow = aoa.length;
      for (let i = 0; i < 15; i++) aoa.push([]);
      excelCharts.push({
        chartSpec: yrChartSpecExcel,
        sheetRef: {
          sheetName: "Bao_cao_tuyen_xa",
          headerRow: yrHeaderRow1,
          dataStartRow: yrDataStart1,
          dataEndRow: yrDataEnd1,
          catCol: 0,
          seriesCols: [1, 2],
        },
        anchor: { fromCol: 0, fromRow: chartFromRow, toCol: 7, toRow: chartFromRow + 14 },
      });
    }
    aoa.push([]);

    // IV. Cảnh báo dịch PHCR của xã
    pushMerged(["IV. CẢNH BÁO DỊCH PHCR CỦA XÃ"]);
    aoa.push([
      "Tình trạng cảnh báo",
      model.phcrStatus.hasAlertText,
      "",
      "Mức cảnh báo",
      model.phcrStatus.levelText,
      "",
      "Tháng đánh giá T",
      phcr.evalMonthVi || "—",
    ]);
    merges.push(
      { s: { r: aoa.length - 1, c: 1 }, e: { r: aoa.length - 1, c: 2 } },
      { s: { r: aoa.length - 1, c: 4 }, e: { r: aoa.length - 1, c: 5 } },
    );
    aoa.push([
      "Tháng đánh giá T",
      "A",
      "B",
      "C",
      "X",
      "μ (TB nền)",
      "Ngưỡng (μ+2σ)",
      `Ngưỡng (μ+${String(phcr.excessOverMean ?? 2).replace(".", ",")})`,
    ]);
    if (phcr.available) {
      aoa.push([
        phcr.evalMonthVi || "—",
        Number(phcr.A || 0),
        Number(phcr.B || 0),
        Number(phcr.C || 0),
        Number(phcr.X || 0),
        Number(Number(phcr.mu || 0).toFixed(2)),
        Number(Number(phcr.threshold || 0).toFixed(2)),
        Number(Number(phcr.meanPlusK || 0).toFixed(2)),
      ]);
      const metaLine = [
        `Cách tính SD: ${phcr.sdLabel || "SD mẫu (n−1)"}`,
        `σ = ${fmtDec(phcr.sd, 2)}`,
        `Ca tháng T = ${fmtInt(phcr.monthT)}` + (phcr.minMonthly != null ? ` (ngưỡng bổ sung ≥ ${fmtInt(phcr.minMonthly)})` : ""),
      ];
      if (!phcr.hasSufficientBaseline && phcr.insufficientBaselineMessage) {
        metaLine.push(phcr.insufficientBaselineMessage);
      }
      pushMerged([metaLine.join("; ") + "."]);
    } else {
      aoa.push(["—", "—", "—", "—", "—", "—", "—", "—"]);
    }
    pushMerged([PHCR_DISCLAIMER]);
    aoa.push([]);

    // V. Việc cần rà soát (chỉ ghi số lượng, không định danh)
    pushMerged(["V. VIỆC CẦN RÀ SOÁT (CHỈ GHI SỐ LƯỢNG, KHÔNG ĐỊNH DANH)"]);
    aoa.push(["STT", "Nội dung cần rà soát", "", "", "", "Số lượng (ca)", "Ghi chú", ""]);
    merges.push(
      { s: { r: aoa.length - 1, c: 1 }, e: { r: aoa.length - 1, c: 4 } },
      { s: { r: aoa.length - 1, c: 6 }, e: { r: aoa.length - 1, c: 7 } },
    );
    for (const item of model.reviewItems) {
      aoa.push([item.stt, item.label, "", "", "", item.count, item.note, ""]);
      merges.push(
        { s: { r: aoa.length - 1, c: 1 }, e: { r: aoa.length - 1, c: 4 } },
        { s: { r: aoa.length - 1, c: 6 }, e: { r: aoa.length - 1, c: 7 } },
      );
    }
    aoa.push([]);

    // VI. Nhận xét, kiến nghị và Nơi nhận / Khối ký (NĐ30/2020)
    pushMerged(["VI. NHẬN XÉT, KIẾN NGHỊ"]);
    for (let i = 0; i < 4; i++) {
      pushMerged([""]);
    }
    aoa.push([]);
    const excelRecipients = [
      `- UBND ${model.adminUnitDisplay} (để b/c);`,
      "- Trung tâm Y tế khu vực (để b/c);",
      "- Trung tâm Kiểm soát bệnh tật tỉnh/TP (để b/c);",
      "- Lưu: VT.",
    ];
    aoa.push(["Nơi nhận:", "", "", "", model.signerTitle.toLocaleUpperCase("vi-VN"), "", "", ""]);
    merges.push(
      { s: { r: aoa.length - 1, c: 0 }, e: { r: aoa.length - 1, c: 3 } },
      { s: { r: aoa.length - 1, c: 4 }, e: { r: aoa.length - 1, c: 7 } },
    );
    for (const lineText of excelRecipients) {
      aoa.push([lineText, "", "", "", "", "", "", ""]);
      merges.push(
        { s: { r: aoa.length - 1, c: 0 }, e: { r: aoa.length - 1, c: 3 } },
        { s: { r: aoa.length - 1, c: 4 }, e: { r: aoa.length - 1, c: 7 } },
      );
    }
    aoa.push(["", "", "", "", "", "", "", ""]);
    merges.push(
      { s: { r: aoa.length - 1, c: 0 }, e: { r: aoa.length - 1, c: 3 } },
      { s: { r: aoa.length - 1, c: 4 }, e: { r: aoa.length - 1, c: 7 } },
    );

    const wb = XLSX.utils.book_new();
    const ws = aoaToSheetVi(XLSX, aoa);
    ws["!merges"] = merges;
    ws["!cols"] = [
      { wch: 22 },
      { wch: 16 },
      { wch: 14 },
      { wch: 24 },
      { wch: 28 },
      { wch: 15 },
      { wch: 18 },
      { wch: 18 },
    ];
    ws["!pageSetup"] = { paperSize: 9, orientation: "portrait", fitToWidth: 1, fitToHeight: 2 };
    XLSX.utils.book_append_sheet(wb, ws, "Bao_cao_tuyen_xa");
    const baseBytes = new Uint8Array(XLSX.write(wb, { bookType: "xlsx", type: "array", compression: false }));
    return patchXlsxReportBytes(baseBytes, {
      hideGridLinesSheets: [1],
      sheetCharts: excelCharts.length ? [{ sheetIndex: 1, charts: excelCharts }] : [],
    });
  }

  async function exportWord(rawPayload) {
    const bridge = window.HEADBridge;
    if (!bridge || typeof bridge.saveFile !== "function") {
      throw new Error("Thiếu HEADBridge.saveFile để lưu báo cáo Word.");
    }
    const XLSX = typeof bridge.ensureLib === "function" ? await bridge.ensureLib("xlsx").catch(() => null) : null;
    const stamp = fmtDateStamp(rawPayload?.exportDateObj);
    const filename = `Bao_cao_HIV_tuyen_xa_${stamp}.docx`;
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
    const stamp = fmtDateStamp(rawPayload?.exportDateObj);
    const filename = `Bao_cao_HIV_tuyen_xa_${stamp}.xlsx`;
    const bytes = buildXlsxBytes(XLSX, rawPayload);
    const saved = await bridge.saveFile(filename, bytes);
    return { saved, filename, bytes: bytes.byteLength || bytes.length || 0 };
  }

  window.HEADReportXa = Object.freeze({
    PHCR_DISCLAIMER,
    formatParentHeaderLines,
    formatUnitHeaderLines,
    formatParentHeader,
    formatUnitHeader,
    buildSummaryModel,
    buildDocxBytes,
    buildXlsxBytes,
    exportWord,
    exportExcel,
  });
})();
