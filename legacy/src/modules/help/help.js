(() => {
  "use strict";

  const APP_VERSION = "__VERSION__";
  const COPYRIGHT_LINE =
    "© 2026 · Bản quyền thuộc Cục Phòng bệnh, với sự tham gia đóng góp của Viện Pasteur Thành phố Hồ Chí Minh, Viện Vệ sinh dịch tễ Trung ương, US.CDC";
  const DEVELOPER_LINE = "Người phát triển: Vương Đình Anh Tú";

  const LOGIC_ERRORS = [
    {
      num: 1,
      name: "Không có thực tế nhưng có số CCCD/CMND/BHYT",
      denom: "Hồ sơ thô còn sống",
      cond: "HTCT (hiện tại hoặc thường trú) chứa “không (có) thực tế” VÀ có ít nhất 1 trong các trường CCCD, CMND, BHYT.",
      fields: "HTCT hiện tại, HTCT thường trú, CCCD, CMND, BHYT",
      fix: "Kiểm tra lại xác minh cư trú tại xã/phường trên HIV INFO; nếu đã xác định được thông tin giấy tờ hợp lệ thì cập nhật lại HTCT phù hợp.",
    },
    {
      num: 2,
      name: "Đối tượng nguy cơ không phù hợp với đường lây truyền",
      denom: "Hồ sơ thô còn sống",
      cond: "(1) Đối tượng MSM nhưng đường lây không thuộc Tình dục (Mã 2); (2) Con của người nhiễm HIV nhưng đường lây không phải Mẹ truyền sang con (Mã 3); (3) NCMT nhưng đường lây không thuộc Đường máu (Mã 1) — gồm cả đường lây trống/không rõ.",
      fields: "Đối tượng, Đường lây",
      fix: "Đối chiếu phiếu điều tra dịch tễ gốc và sửa lại cột Đối tượng hoặc Đường lây trên HIV INFO cho nhất quán.",
    },
    {
      num: 3,
      name: "Ngày bắt đầu điều trị ARV trước ngày XN khẳng định",
      denom: "Hồ sơ thô còn sống",
      cond: "Có cả Ngày ARV và Ngày XNKĐ hợp lệ, trong đó Ngày ARV < Ngày XNKĐ.",
      fields: "Ngày ARV, Ngày XNKĐ",
      fix: "Đối chiếu sổ XNKĐ và hồ sơ OPC để sửa ngày bị nhập nhầm trên HIV INFO (thường do nhập nhầm năm hoặc ngày XN lại).",
    },
    {
      num: 4,
      name: "Tình trạng AIDS nhưng thiếu ngày chẩn đoán AIDS",
      denom: "Hồ sơ thô còn sống",
      cond: "Cột Tình trạng AIDS có ghi nhận “AIDS” nhưng cột Ngày chẩn đoán AIDS để trống hoặc ghi không rõ.",
      fields: "Tình trạng AIDS, Ngày CĐ AIDS",
      fix: "Bổ sung Ngày chẩn đoán AIDS theo hồ sơ bệnh án hoặc chỉnh lại Tình trạng AIDS nếu chưa đủ tiêu chuẩn AIDS.",
    },
    {
      num: 5,
      name: "Ngày tử vong trước ngày XN khẳng định",
      denom: "Hồ sơ thô còn sống",
      cond: "Có cả Ngày tử vong và Ngày XNKĐ hợp lệ, trong đó Ngày tử vong < Ngày XNKĐ.",
      fields: "Ngày tử vong, Ngày XNKĐ",
      fix: "Đối chiếu giấy báo tử/Sổ A6 và phiếu XNKĐ để chỉnh lại mốc ngày bị đảo hoặc sai năm trên HIV INFO.",
    },
    {
      num: 6,
      name: "Có ngày tử vong nhưng trạng thái vẫn còn sống",
      denom: "Toàn bộ hồ sơ thô",
      cond: "Hồ sơ có Ngày tử vong hợp lệ nhưng Trạng thái người nhiễm vẫn ghi Còn sống.",
      fields: "Ngày tử vong, Trạng thái người nhiễm",
      fix: "Xác minh tình trạng sống còn thực tế; nếu đã tử vong thì đổi Trạng thái người nhiễm sang Tử vong, nếu còn sống thì xóa ngày tử vong nhập nhầm.",
    },
    {
      num: 7,
      name: "Phụ nữ mang thai nhưng giới tính không phải nữ",
      denom: "Hồ sơ thô còn sống",
      cond: "Đối tượng là PNMT/mang thai/chuyển dạ nhưng Giới tính không phải Nữ (kể cả Nam hoặc trống/không rõ).",
      fields: "Đối tượng, Giới tính",
      fix: "Kiểm tra hồ sơ gốc để sửa đúng Giới tính (Nữ) hoặc chỉnh lại Đối tượng nếu chọn nhầm PNMT.",
    },
    {
      num: 8,
      name: "MSM nhưng giới tính không phải nam",
      denom: "Hồ sơ thô còn sống",
      cond: "Đối tượng là MSM / Nam quan hệ tình dục đồng giới nhưng Giới tính không phải Nam.",
      fields: "Đối tượng, Giới tính",
      fix: "Kiểm tra hồ sơ gốc để sửa đúng Giới tính (Nam) hoặc chọn lại đúng nhóm Đối tượng trên HIV INFO.",
    },
    {
      num: 9,
      name: "Thiếu ngày XN khẳng định hoặc có ngày sau ngày xuất dữ liệu",
      denom: "Hồ sơ thô còn sống",
      cond: "Chỉ xét cột Ngày XN khẳng định (không xét Ngày cập nhật): thiếu, sai định dạng dd/mm/yyyy hoặc lớn hơn ngày sửa đổi tệp HIV INFO.",
      fields: "Ngày XNKĐ",
      fix: "Bổ sung hoặc chuẩn hóa Ngày XNKĐ về dd/mm/yyyy trên HIV INFO; kiểm tra lại nếu nhập nhầm năm tương lai.",
    },
    {
      num: 10,
      name: "Năm sinh không hợp lệ",
      denom: "Hồ sơ thô còn sống",
      cond: "Năm sinh trống, không phải số, nhỏ hơn 1900 hoặc lớn hơn năm hiện tại.",
      fields: "Năm sinh",
      fix: "Cập nhật đúng năm sinh 4 chữ số theo CCCD/CMND hoặc giấy tờ tùy thân trên HIV INFO.",
    },
    {
      num: 11,
      name: "HTCT “Đang điều trị không yêu cầu rà soát” nhưng không đang điều trị/chuyển đi",
      denom: "Hồ sơ thô còn sống",
      cond: "HTCT (tỉnh hiện tại hoặc thường trú) chứa “Đang điều trị” nhưng Trạng thái điều trị hiện tại không bắt đầu bằng “Đang điều trị” hoặc “Chuyển đi” (kể cả trống).",
      fields: "HTCT hiện tại, HTCT thường trú, Trạng thái điều trị hiện tại",
      fix: "Đồng bộ lại trạng thái điều trị từ OPC/HMED hoặc cập nhật lại HTCT đúng thực tế cư trú trên HIV INFO.",
    },
    {
      num: 12,
      name: "Trạng thái điều trị hiện tại là Tử vong nhưng người nhiễm còn sống",
      denom: "Hồ sơ thô còn sống",
      cond: "Trạng thái người nhiễm = Còn sống nhưng Trạng thái điều trị hiện tại ghi Tử vong / Đã chết.",
      fields: "Trạng thái điều trị hiện tại, Trạng thái người nhiễm",
      fix: "Xác minh với OPC và trạm y tế xã; nếu bệnh nhân đã tử vong thì cập nhật Trạng thái người nhiễm = Tử vong và bổ sung Ngày tử vong.",
    },
    {
      num: 13,
      name: "HTCT “Đang điều trị” nhưng người nhiễm đã tử vong",
      denom: "Toàn bộ hồ sơ thô",
      cond: "HTCT (hiện tại hoặc thường trú) chứa “Đang điều trị” nhưng Trạng thái người nhiễm = Tử vong.",
      fields: "HTCT hiện tại, HTCT thường trú, Trạng thái người nhiễm",
      fix: "Cập nhật lại HTCT sang trạng thái phù hợp với người đã tử vong (hoặc kiểm tra nếu ghi nhầm trạng thái tử vong).",
    },
    {
      num: 14,
      name: "HTCT “Không có thực tế” nhưng người nhiễm đã tử vong (có ngày tử vong)",
      denom: "Toàn bộ hồ sơ thô",
      cond: "HTCT (hiện tại hoặc thường trú) chứa “không (có) thực tế”, Trạng thái người nhiễm = Tử vong và có Ngày tử vong hợp lệ.",
      fields: "HTCT hiện tại, HTCT thường trú, Trạng thái người nhiễm, Ngày tử vong",
      fix: "Rà soát hồ sơ tử vong và chỉnh lại HTCT tương ứng trên HIV INFO thay vì giữ “Không có thực tế”.",
    },
    {
      num: 15,
      name: "Tử vong không rõ ngày (thiếu hoặc sai ngày tử vong)",
      denom: "Toàn bộ hồ sơ thô",
      cond: "Hồ sơ ghi Trạng thái = Tử vong nhưng thiếu Ngày tử vong, hoặc Ngày tử vong sai định dạng / nhỏ hơn Ngày XNKĐ.",
      fields: "Ngày tử vong, Trạng thái người nhiễm, Ngày XNKĐ",
      fix: "Đối chiếu Sổ A6, giấy báo tử hoặc hồ sơ OPC để bổ sung đúng Ngày tử vong (dd/mm/yyyy) trên HIV INFO.",
    },
  ];

  const TAB_TO_SECTION = {
    dash: "sec-6-dash",
    quality: "sec-6-quality",
    problem: "sec-6-problem",
    report: "sec-6-report",
    tt05: "sec-6-tt05",
    linkage: "sec-6-linkage",
    a6: "sec-6-a6",
    hmed: "sec-6-hmed",
  };

  function esc(str) {
    return String(str ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[ch]);
  }

  function normSearch(str) {
    return String(str ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "d")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function getTiersData() {
    if (typeof window !== "undefined") {
      if (window.__HEAD_TIERS_DATA__) return window.__HEAD_TIERS_DATA__;
      const el = document.getElementById("headTiers");
      if (el && el.textContent.trim()) {
        try {
          return JSON.parse(el.textContent);
        } catch (_err) {
          return null;
        }
      }
    }
    return null;
  }

  function getActiveTier() {
    if (typeof window === "undefined") return null;
    if (window.HEADTier) return window.HEADTier;
    if (window.HEADBridge && typeof window.HEADBridge.getTier === "function") {
      return window.HEADBridge.getTier();
    }
    return null;
  }

  function formatTierListLabel(tiersData) {
    const order = tiersData?.tierOrder || ["XA", "TINH", "VIEN", "TW"];
    return order
      .map((id) => {
        const cfg = tiersData?.tiers?.[id];
        if (!cfg) return "";
        const tabCount = Array.isArray(cfg.tabs) ? cfg.tabs.length : 0;
        const idPerm = cfg.allowIdentifiedExports ? "Được xuất danh sách định danh" : "Chỉ tổng hợp, cấm xuất định danh";
        const notes = [];
        if (id === "XA") notes.push("Có Sổ A6, ẩn TT05 và chuỗi 95-95-95");
        if (id === "TINH") notes.push("Có TT05 và Ghép nối, ẩn Sổ A6");
        if (id === "VIEN") notes.push("Ẩn Ghép nối và A6, HMED tổng hợp");
        if (id === "TW") notes.push("Toàn quốc 34 tỉnh/TP, so sánh 4 Viện");
        return `<tr>
          <td><b>${esc(cfg.label)}</b> <span class="help-code">${esc(id)}</span></td>
          <td>${esc(cfg.scope?.primaryUnitLabel || "")}</td>
          <td>${esc(cfg.scope?.compareUnitLabel || "")}</td>
          <td>${tabCount} tab · ${esc(idPerm)}${notes.length ? " · " + esc(notes.join("; ")) : ""}</td>
        </tr>`;
      })
      .join("");
  }

  function formatInstitutesTable(tiersData) {
    const list = tiersData?.institutes?.list || [];
    const legal = tiersData?.institutes?.legalBasis || {};
    const rows = list
      .map((inst) => {
        const provs = (inst.provinces || []).map((p) => p.name).join(", ");
        return `<tr>
          <td><b>${esc(inst.name)}</b> <span class="help-code">${esc(inst.id)}</span></td>
          <td>${esc(inst.regionLabel || "")}</td>
          <td><b>${(inst.provinces || []).length}</b></td>
          <td>${esc(provs)}</td>
        </tr>`;
      })
      .join("");
    const basisNote = legal.number
      ? `Phân công chính thức theo <b>Quyết định số ${esc(legal.number)} ngày ${esc(legal.dateVi || legal.date)}</b> (${esc(legal.article || "Điều 1")}).`
      : "Phân công chỉ đạo tuyến 4 Viện khu vực theo QĐ 1108/QĐ-BYT ngày 21/4/2026.";
    return `<p>${basisNote}</p>
      <div class="help-tw"><table class="help-table">
        <thead><tr><th>Viện khu vực</th><th>Vùng</th><th>Số tỉnh/TP</th><th>Danh sách tỉnh/TP phụ trách</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>`;
  }

  function formatPhcrSuggestions(tiersData) {
    const phcr = tiersData?.alertCatalog?.PHCR_XA?.defaults || {};
    const byProv = phcr.minMonthlyByProvince || {};
    const entries = Object.entries(byProv);
    const val3 = entries.filter(([, v]) => v === 3).map(([k]) => k);
    const val2 = entries.filter(([, v]) => v === 2).map(([k]) => k);
    const excess = phcr.excessOverMean ?? phcr.minExcess ?? 2;
    const months = phcr.minBaselineMonths ?? 48;
    const statusLabel = tiersData?.alertCatalog?.PHCR_XA?.statusLabel || "Theo dự thảo HD PHCR 01/12/2026 (chưa ban hành)";
    return {
      excess,
      months,
      statusLabel,
      countVal3: val3.length,
      countVal2: val2.length,
      suggestionText:
        "TP. Hồ Chí Minh gợi ý <b>3</b> ca/tháng; <b>" +
        val2.length +
        "</b> tỉnh Bắc Trung Bộ &amp; Miền núi phía Bắc (Thanh Hóa, Nghệ An, Hà Tĩnh, Quảng Trị, Huế, Lào Cai, Lai Châu, Điện Biên, Sơn La, Tuyên Quang, Cao Bằng, Lạng Sơn, Thái Nguyên, Phú Thọ) gợi ý <b>2</b> ca/tháng; các tỉnh còn lại mặc định để trống (tắt).",
    };
  }

  function formatProblemThresholdsTable(tiersData, activeTierId) {
    const catalog = tiersData?.alertCatalog || {};
    const activeCodes = Object.keys(catalog).filter((code) => catalog[code]?.implementedInApp);
    const inactiveCodes = Object.keys(catalog).filter((code) => !catalog[code]?.implementedInApp);
    const tierIds = activeTierId && tiersData?.tiers?.[activeTierId] ? [activeTierId] : (tiersData?.tierOrder || ["XA", "TINH", "VIEN", "TW"]);

    const headCols = tierIds
      .map((tid) => `<th>${esc(tiersData?.tiers?.[tid]?.shortLabel || tid)} (Vàng / Đỏ)</th>`)
      .join("");

    const rows = activeCodes
      .map((code) => {
        const meta = catalog[code] || {};
        const cells = tierIds
          .map((tid) => {
            const rule = tiersData?.tiers?.[tid]?.thresholds?.[code];
            if (!rule) return "<td>—</td>";
            return `<td><span class="help-tag is-yellow">Vàng</span> ${esc(rule.summaryYellow || "—")}<br><span class="help-tag is-red">Đỏ</span> ${esc(rule.summaryRed || "—")}</td>`;
          })
          .join("");
        const draftBadge =
          meta.status === "DRAFT_GUIDELINE"
            ? `<br><span class="help-tag is-yellow">${esc(meta.statusLabel || "Theo dự thảo HD PHCR 01/12/2026 – chưa ban hành")}</span>`
            : "";
        return `<tr>
          <td><b>${esc(meta.label || code)}</b><br><span class="help-code">${esc(meta.group || "")}</span>${draftBadge}</td>
          <td><b>${esc(meta.weight)}</b></td>
          ${cells}
        </tr>`;
      })
      .join("");

    const inactiveList = inactiveCodes
      .map((code) => `${esc(catalog[code]?.label || code)} (trọng số ${esc(catalog[code]?.weight)})`)
      .join(", ");

    return `<div class="help-tw"><table class="help-table">
        <thead><tr><th>Loại cảnh báo (nhóm)</th><th>Trọng số</th>${headCols}</tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p><b>${inactiveCodes.length} loại cảnh báo còn lại trong danh mục (chưa bật vì cần thêm dữ liệu HTS/OPC):</b> ${inactiveList}.</p>`;
  }

  function buildHelpSections(tiersData, activeTierId, versionStr) {
    const version = versionStr || APP_VERSION;
    const phcr = formatPhcrSuggestions(tiersData);
    const logicRows = LOGIC_ERRORS.map(
      (e) => `<tr>
        <td><b>${e.num}</b></td>
        <td><b>${esc(e.name)}</b><br><span class="help-code">${esc(e.denom)}</span></td>
        <td>${esc(e.cond)}</td>
        <td>${esc(e.fields)}</td>
        <td>${esc(e.fix)}</td>
      </tr>`,
    ).join("");

    const sec6Subs = [
      {
        id: "sec-6-dash",
        title: "6.1. Tab TÌNH HÌNH DỊCH",
        tiers: "XA,TINH,VIEN,TW",
        html: `
          <p><b>Mục đích:</b> Theo dõi bức tranh dịch tễ tổng quan tại mốc báo cáo <b>T</b>, so sánh với cấp trên/khu vực, theo dõi xu hướng ca mới – tử vong và cơ cấu quần thể.</p>
          <ul>
            <li><b>KPI tại mốc T:</b>
              <ul>
                <li><b>Lũy tích:</b> hồ sơ đã lọc trùng (đã loại ca phụ) có Ngày XNKĐ ≤ T.</li>
                <li><b>Còn sống tại T:</b> hồ sơ có Ngày XNKĐ ≤ T và chưa tử vong tại T (gồm ca có ngày tử vong &gt; T). Không tính theo trạng thái hiện tại, không lấy Tổng trừ Tử vong.</li>
                <li><b>Tử vong tại T:</b> hồ sơ có Ngày XNKĐ ≤ T và Ngày tử vong hợp lệ ≤ T. Hồ sơ ghi tử vong nhưng thiếu/sai ngày tử vong được tách riêng vào <b>Tử vong không rõ ngày</b>.</li>
                <li><b>Tỷ lệ đang điều trị ARV tại T:</b> Tử số = người còn sống tại T đã bắt đầu ARV ≤ T và chưa có sự kiện kết thúc ≤ T; Mẫu số = người còn sống tại T.</li>
                <li><b>Tỷ lệ nhiễm HIV / 100.000 dân:</b> <span class="help-code">Còn sống tại T ÷ Dân số × 100.000</span>. Dân số mặc định lấy Dân số trung bình năm 2025 (Cục Thống kê) cho 34 tỉnh/TP. Khi lọc dưới cấp tỉnh (khu vực, xã, giới, tuổi, đối tượng), hãy nhập dân số tương ứng vào ô <b>Dân số</b> trên thẻ KPI.</li>
              </ul>
            </li>
            <li><b>Biểu đồ so sánh Còn sống / Tử vong:</b>
              <ul>
                <li data-help-tiers="XA"><b>Tuyến Xã:</b> 2 cột <b>Toàn tỉnh → Xã</b> (tự tính từ dữ liệu).</li>
                <li data-help-tiers="TINH"><b>Tuyến Tỉnh:</b> 3 cột <b>Cả nước → Khu vực (Viện phụ trách theo QĐ 1108/QĐ-BYT) → Tỉnh</b>. Ô Cả nước và Khu vực do người dùng nhập (riêng các tỉnh thuộc Viện Pasteur TP.HCM điền sẵn mặc định KVPN: <b>151.394</b> còn sống / <b>47.977</b> tử vong); cấp nào để trống tự ẩn cột đó. Ô <b>Ngày tham chiếu</b> để trống mặc định bằng T; nếu khác T vẫn vẽ kèm ghi chú lệch N ngày và cảnh báo khi lệch <b>&gt; 90 ngày</b>.</li>
                <li data-help-tiers="VIEN"><b>Tuyến Viện:</b> 2 cột <b>Cả nước (nhập tay) → Khu vực của Viện</b> kèm % cả nước và quy tắc ngày tham chiếu lệch &gt; 90 ngày.</li>
                <li data-help-tiers="TW"><b>Tuyến Trung ương:</b> có thêm thẻ <b>So sánh 4 khu vực Viện</b> theo QĐ 1108/QĐ-BYT.</li>
              </ul>
            </li>
          </ul>
          <div class="help-callout" data-help-tiers="TINH,VIEN,TW">
            <b>Chuỗi 95-95-95 và nguồn số đang điều trị ARV</b> (hiển thị trong tab <b>Ghép nối</b> ở tuyến Tỉnh; ẩn ở tuyến Xã):
            <ul>
              <li><b>Mẫu số người còn sống:</b> hồ sơ HIV INFO có Ngày XNKĐ ≤ ngày chốt và còn sống theo <b>HIV INFO</b> (chỉ loại tử vong theo HIV INFO, không loại theo HMED/A6).</li>
              <li><b>95 thứ nhất:</b> Người còn sống theo HIV INFO ÷ Ước tính người nhiễm còn sống do người dùng nhập cho đúng phạm vi lọc.</li>
              <li><b>Hai nguồn cho 95 thứ hai (Đang điều trị ARV) &amp; 95 thứ ba (Ức chế TLVR &lt; 1.000):</b>
                (1) <b>Bản ghi sau ghép HIV INFO – HMED</b> (mặc định): chỉ tính người đang điều trị tại ngày chốt (tách rõ phần HMED <i>Đang điều trị + Chuyển đến</i> và phần bổ sung HIV INFO chưa có HMED; không tính bỏ trị/mất dấu, chuyển đi, tử vong, chưa có đợt ĐT hay <i>Thiếu ngày khám</i>); TLVR lấy xét nghiệm gần nhất trong 12 tháng đến ngày chốt.
                (2) <b>Số báo cáo TT05 (Bảng 4)</b>: dùng <span class="help-code">b4_dang_dt</span>, <span class="help-code">b4_tlvr12_xn</span>, <span class="help-code">b4_tlvr12_ucche</span> theo quý TT05 chọn sẵn gần nhất ≤ ngày chốt. Bị khóa khi lọc theo xã/phường, giới tính, nhóm tuổi hoặc tỉnh thiếu số liệu TT05. Do TT05 đếm theo nơi điều trị còn HIV INFO đếm theo nơi cư trú, tỷ lệ có thể &gt; 100% (giữ nguyên số kèm cảnh báo).</li>
            </ul>
          </div>
          <div class="help-callout is-warn" data-help-tiers="XA">
            <b>Lưu ý tuyến Xã:</b> Tuyến xã không hiển thị biểu đồ chuỗi <b>95-95-95</b> (quy tắc chỉ áp dụng riêng cho tuyến xã).
          </div>`,
      },
      {
        id: "sec-6-phcr",
        title: "6.2. Bản đồ và Cảnh báo dịch PHCR",
        tiers: "XA,TINH,VIEN,TW",
        html: `
          <div class="help-callout is-warn">
            <b>Trạng thái quy chuẩn:</b> Tiêu chí cảnh báo dịch xã/phường (<span class="help-code">PHCR_XA</span>) áp dụng <b>theo dự thảo HD PHCR 01/12/2026 – chưa ban hành</b> (Cục Phòng bệnh, phương pháp CDC 2019). Kết quả là <b>tín hiệu cảnh báo cần xác minh thực địa</b>, không phải kết luận có dịch.
          </div>
          <p><b>Bản đồ chỉ số theo xã/phường:</b> Hiển thị 11 chỉ số dịch tễ (Lũy tích, Còn sống, Tử vong, Ca mới trong kỳ / 12 tháng / từ đầu năm / cùng kỳ năm trước, Còn sống ARV, % ARV, TLVR &lt; 1.000, Chẩn đoán muộn 12 tháng) và nút <b>⚠ Cảnh báo dịch</b>.</p>
          <ul>
            <li><b>Đơn vị &amp; tập dữ liệu:</b> Tính theo từng <b>xã/phường</b> trên ca mới phát hiện theo Ngày XNKĐ sau gộp trùng (tuyến Viện/TW có thêm bảng tóm tắt số xã cảnh báo theo tỉnh, không xuất danh sách ca).</li>
            <li><b>4 cửa sổ 12 tháng dương lịch trọn vẹn (cần đủ ${phcr.months} tháng dữ liệu nền):</b>
              <span class="help-code">X = [T−11…T]</span> (12 tháng gần nhất), <span class="help-code">C = [T−23…T−12]</span>, <span class="help-code">B = [T−35…T−24]</span>, <span class="help-code">A = [T−47…T−36]</span>.
              Nếu ca có Ngày XNKĐ sớm nhất trong phạm vi muộn hơn đầu cửa sổ A, hệ thống không áp tiêu chí chính và báo <i>“Không đủ ${phcr.months} tháng dữ liệu nền”</i>.</li>
            <li><b>Trung bình &amp; độ lệch chuẩn nền:</b> <span class="help-code">μ = TB(A, B, C)</span>; <span class="help-code">σ = SD(A, B, C)</span> mặc định theo <b>SD mẫu (n−1, STDEV.S)</b>, cho phép đổi sang <b>SD tổng thể (n, STDEV.P)</b>.</li>
            <li><b>Tiêu chí chính (<span class="help-tag is-red">Mức Đỏ</span>):</b> thỏa đồng thời <span class="help-code">X &gt; μ + 2σ</span> <b>VÀ</b> <span class="help-code">X &gt; μ + k</span> (so sánh <b>lớn hơn chặt</b>, mặc định <span class="help-code">k = ${phcr.excess}</span>, sửa được tại ô <i>Vượt trung bình nền hơn k ca</i>).</li>
            <li><b>Tiêu chí bổ sung — ô số ca tối thiểu tháng T (<span class="help-tag is-yellow">Mức Vàng</span>, áp kiểu OR):</b> cảnh báo khi số ca tháng T ≥ ngưỡng nhập theo tỉnh (vẫn chạy ngay cả khi thiếu ${phcr.months} tháng nền; để trống là tắt). Gợi ý theo dự thảo HD PHCR 01/12/2026 – chưa ban hành: ${phcr.suggestionText}</li>
          </ul>
          <p><b>Ví dụ:</b> Một xã có nền 3 giai đoạn A = 1, B = 2, C = 3 ca và 12 tháng gần nhất X = 8 ca. Khi đó μ = 2, σ (mẫu) = 1 → μ + 2σ = 4 và μ + 2 = 4. Vì 8 &gt; 4 (đạt cả hai điều kiện) nên xã nhận cảnh báo <b>Mức Đỏ</b>.</p>`,
      },
      {
        id: "sec-6-quality",
        title: "6.3. Tab CHẤT LƯỢNG DỮ LIỆU",
        tiers: "XA,TINH,VIEN,TW",
        html: `
          <p><b>Mục đích:</b> Đánh giá mức độ đầy đủ, nhất quán của file HIV INFO và hỗ trợ rà soát hồ sơ lỗi, gộp trùng. Tính trên <b>dữ liệu thô</b> (đã loại ca phụ, trước gộp trùng) theo Bộ lọc chung; riêng <b>Cascade XNNM, B.1 và B.4</b> tính trên dữ liệu đã lọc trùng.</p>
          <ul>
            <li><b>Gộp trùng &amp; cờ + Danh sách gộp trùng:</b> thống kê ca phụ đã loại, tổng và từng bước gộp trùng 3 bước, 3 loại nghi trùng (xung đột CCCD, nghi trùng HT+NS+Giới, cờ HIV INFO), hồ sơ có ≥ 1 cờ, và giao diện xem/gỡ gộp trùng.</li>
            <li><b>Mục A — Thiếu thông tin (8 chỉ số, mẫu số: hồ sơ thô còn sống; riêng A.2 mẫu số là còn sống có CCCD):</b> Thiếu cả CMND/CCCD; Sai định dạng CCCD (12 chữ số, 63 mã tỉnh, số thứ 4 theo giới Nam 0/2 – Nữ 1/3, số 5–6 theo năm sinh); Thiếu Xã/Phường HT; Thiếu HTCT hiện tại; Thiếu HTCT thường trú; Thiếu dân tộc; Thiếu/không rõ đối tượng; Thiếu/không có/không rõ hoặc không hợp lý đường lây (gồm lỗi logic số 2).</li>
            <li><b>Mục B — Xét nghiệm nhiễm mới (XNNM):</b> (B.1) Tỷ lệ BN lao hoặc nghi ngờ AIDS trong nhóm được làm XNNM; (B.2) Biểu đồ 5 bước Cascade XNNM (lọc được năm phát hiện riêng): Mới phát hiện → Đồng ý XNNM → Được làm XNNM → RTRI (+) → RITA (+); (B.3) Top 10 nơi lấy máu XNNM ở BN lao/nghi AIDS; (B.4) Số RTRI (+) thiếu kết luận nhiễm mới.</li>
            <li><b>Mục C — 15 lỗi logic &amp; C1 (Top 10 xã có cờ):</b> Mục 1–5 và 7–12 lấy mẫu số <b>hồ sơ thô còn sống</b>; mục 6 và 13–15 lấy mẫu số <b>toàn bộ hồ sơ thô</b>.</li>
            <li><b>Mục D — Thời gian chuyển GSCB:</b> phân bổ số ngày từ Ngày XNKĐ đến Ngày chuyển GSCB trên ca mới 12 tháng gần nhất theo 4 mức: <b>≤ 7 ngày</b>, <b>8–30 ngày</b>, <b>31–90 ngày</b>, <b>&gt; 90 ngày</b>.</li>
            <li><b>Bản đồ cảnh báo chất lượng:</b> tô màu theo tỷ lệ % hồ sơ thô còn sống có vấn đề tại ngày chốt chất lượng (4 chỉ số).</li>
          </ul>
          <div class="help-callout">
            <b>Cách đọc ô tô đỏ và danh sách lỗi:</b> Khi bấm <b>☰ Xem danh sách</b> trên từng thẻ hoặc xuất <b>Danh sách chất lượng dữ liệu</b> (tuyến Xã/Tỉnh), các cột liên quan đến lỗi được đưa ngay lên đầu sau cột <i>Nội dung cần rà soát</i> và <b>ô tô nền đỏ chữ đậm</b> chính là ô gây lỗi của từng dòng. Hồ sơ chỉ bị cờ trùng sẽ ghi <span class="help-code">(không có lỗi logic – cờ trùng)</span> kèm số dòng đối ứng (và Mã BN đối ứng ở tuyến Xã/Tỉnh).
          </div>
          <h5>Bảng chi tiết 15 lỗi logic (Mục C) và cách sửa trên HIV INFO</h5>
          <div class="help-tw"><table class="help-table">
            <thead><tr><th>#</th><th>Tên lỗi (Mẫu số)</th><th>Điều kiện gắn cờ</th><th>Trường đưa lên đầu &amp; tô đỏ</th><th>Cách kiểm tra / sửa trên HIV INFO</th></tr></thead>
            <tbody>${logicRows}</tbody>
          </table></div>`,
      },
      {
        id: "sec-6-problem",
        title: "6.4. Tab VẤN ĐỀ",
        tiers: "XA,TINH,VIEN,TW",
        html: `
          <div class="help-callout is-warn">
            <b>Nguyên tắc diễn giải bắt buộc:</b> Mọi tín hiệu <span class="help-tag is-red">Đỏ</span> / <span class="help-tag is-yellow">Vàng</span> ở tab VẤN ĐỀ chỉ là <b>dữ kiện định lượng kèm câu hỏi gợi mở và nguồn đối chiếu</b>, xếp theo mức ưu tiên (Đỏ trước Vàng, trọng số cao trước) — <b>KHÔNG kết luận nguyên nhân</b> và không tự sửa/xóa hồ sơ.
          </div>
          <p>Mỗi thẻ vấn đề hiển thị: số liệu thực tế, khoanh vùng đối tượng/tuổi/giới chiếm tỷ trọng cao nhất, mục <i>Kiểm tra trước khi kết luận</i> (kiểm tra nhiễu do XNNM, cờ trùng, độ trễ chuyển GSCB &gt; 30 ngày), câu hỏi gợi mở và nguồn đối chiếu thực địa.</p>
          <h5>Bảng trọng số và ngưỡng Đỏ / Vàng theo tuyến đang chọn (nguồn: <span class="help-code">tiers.json</span>)</h5>
          ${formatProblemThresholdsTable(tiersData, activeTierId)}
          <p><i>Lưu ý:</i> Tín hiệu <span class="help-code">TRUNG</span> chỉ đếm số bản ghi đã gộp qua 3 bước (CCCD → CMND → Ngày XNKĐ), không cộng các loại nghi trùng chỉ báo.</p>`,
      },
      {
        id: "sec-6-hmed",
        title: "6.5. Tab PHÂN TÍCH HMED",
        tiers: "XA,TINH,VIEN,TW",
        html: `
          <p><b>Mục đích:</b> Phân tích độc lập dữ liệu điều trị ARV từ phần mềm HMED (không cần nạp HIV INFO trước). Màn hình chỉ hiển thị chỉ số tổng hợp, không hiển thị họ tên hay Mã bệnh án. Tuyến Viện/TW chạy ở chế độ tổng hợp khu vực/toàn quốc.</p>
          <ul>
            <li><b>Gộp nhiều file &amp; nối ca chuyển OPC:</b>
              <ol>
                <li><i>Bước 1 (trong cùng OPC):</i> gộp theo Mã UUID cùng cơ sở OPC, rồi theo cặp Cơ sở + Mã bệnh án (UUID HMED đổi khi chuyển OPC nên không dùng để nối khác cơ sở).</li>
                <li><i>Bước 2 (nối ca chuyển OPC khác cơ sở):</i> xét 4 khóa theo thứ tự <b>CCCD 12 số hợp lệ → CMND 9/12 số → BHYT → Họ tên + Năm sinh + Giới + Ngày XNKĐ</b> khi khớp duy nhất (hoặc chuỗi chuyển có thứ tự rõ), không mâu thuẫn thông tin và thời gian chuyển chênh ≤ 30 ngày. Giữ lịch sử khám cả hai nơi và lấy trạng thái đợt mới nhất.</li>
                <li><i>Nghi trùng (không gộp):</i> khớp nhiều hồ sơ, cùng cơ sở khác mã/UUID, mâu thuẫn thông tin hoặc điều trị song song &gt; 30 ngày chỉ đếm theo nhóm lý do.</li>
              </ol>
            </li>
            <li><b>7 trạng thái điều trị loại trừ lẫn nhau (tổng = Tổng BN, xét theo thứ tự ưu tiên):</b>
              <b>Tử vong</b> → <b>Chuyển đi</b> → <b>Thiếu ngày khám</b> (không ra khỏi chương trình nhưng thiếu cả ngày khám gần nhất lẫn ngày hẹn tái khám; không tính đang điều trị và không tính mất dấu) → <b>Bỏ trị / Mất dấu</b> (lý do kết thúc hoặc quá hẹn tái khám <b>&gt; 90 ngày</b> tại ngày chốt) → <b>Chuyển đến</b> → <b>Đang điều trị</b> → <b>Chưa có đợt điều trị</b>. Nhóm đang quản lý = <b>Đang điều trị + Chuyển đến</b>.</li>
            <li><b>Chỉ số chính:</b> Mới điều trị theo quý/năm; <b>Giữ chân cohort 6 / 12 / 24 tháng</b> (tính trên Bệnh nhân mới đủ thời gian quan sát; Tỷ lệ = Giữ chân ÷ (Giữ chân + Dừng), loại nhóm chưa xác định khỏi mẫu số); Quá hạn tái khám; <b>TLVR 12 tháng &amp; ức chế &lt; 1.000 bản sao/mL</b>; Sàng lọc/điều trị lao &amp; TPT; Phân bố trong/ngoại tỉnh &amp; bản đồ xã; Chất lượng dữ liệu &amp; nhận định tự động.</li>
          </ul>`,
      },
      {
        id: "sec-6-linkage",
        title: "6.6. Tab GHÉP NỐI HIV INFO ↔ HMED",
        tiers: "XA,TINH",
        html: `
          <p><b>Phạm vi:</b> Áp dụng cho tuyến <b>Xã</b> và <b>Tỉnh</b> (ẩn hoàn toàn ở tuyến Viện/TW). Hỗ trợ ghép hồ sơ HIV INFO với danh sách điều trị HMED để phát hiện ca chưa kết nối điều trị, ca điều trị chưa có trên HIV INFO và sai lệch thông tin.</p>
          <ul>
            <li><b>5 tầng ghép nối</b> (cùng khóa nền Họ tên bỏ dấu + Năm sinh + Giới tính; ghép 1–1 trên hồ sơ chưa xử lý):
              <ul>
                <li><b>Tầng 1 (Trùng hoàn toàn):</b> + CCCD 12 số hợp lệ (đủ mã tỉnh, giới/thế kỷ, năm sinh) hoặc CMND 9 số.</li>
                <li><b>Tầng 2 (Nghi trùng):</b> + Ngày XNKĐ.</li>
                <li><b>Tầng 3 (Nghi trùng):</b> + Số thẻ BHYT.</li>
                <li><b>Tầng 4 (Nghi trùng):</b> + Tỉnh/Xã thường trú.</li>
                <li><b>Tầng 5 (Nghi trùng):</b> + Tỉnh/Xã hiện tại/tạm trú.</li>
                <li>Cụm có nhiều ứng viên dừng tại tầng phát hiện và chuyển sang nhóm <b>Khớp nhiều – cần xác minh</b> (không tự ghép).</li>
              </ul>
            </li>
            <li><b>4 nhóm Bộ dữ liệu chung:</b> (1) <b>Có ở cả hai nguồn</b> (đã bổ sung trạng thái điều trị); (2) <b>Chỉ HIV INFO – không có thông tin điều trị</b>; (3) <b>Chỉ HMED</b> (đang điều trị nhưng chưa tìm thấy trên HIV INFO); (4) <b>Khớp nhiều</b>.</li>
            <li><b>Đối soát &amp; xuất tệp:</b> so sánh song song CMND/CCCD, địa bàn thường trú/tạm trú, đối tượng, ngày XNKĐ, lệch trạng thái và tử vong HIV INFO–OPC (tuyến Tỉnh). Các nút xuất Excel ghép nối đều chứa định danh, <b>bắt buộc xác nhận</b> trước khi lưu và không xuất số điện thoại.</li>
          </ul>`,
      },
      {
        id: "sec-6-tt05",
        title: "6.7. Tab THÔNG TƯ 05 (TT05)",
        tiers: "TINH,VIEN,TW",
        html: `
          <p><b>Phạm vi:</b> Áp dụng cho tuyến <b>Tỉnh, Viện, Trung ương</b> (ẩn ở tuyến Xã).</p>
          <ul>
            <li><b>Tab con Dashboard:</b> hiển thị KPI tổng hợp, so sánh vùng/cả nước, bản đồ phân bố chỉ số theo tỉnh và 9 nhóm biểu đồ tương ứng Bảng 1–9 TT05 (Can thiệp giảm hại, TVXN, Methadone, ARV, HIV–Lao, Dự phòng lây truyền mẹ–con, PrEP, Truyền thông). Xem được theo <b>Quý</b> hoặc gộp theo <b>Năm</b> (áp dụng đúng quy tắc Tổng 4 quý, Quý IV cuối năm, hoặc Quý I đầu năm theo từng chỉ số).</li>
            <li><b>Tab con Kiểm tra, đối chiếu:</b> tự động rà soát tính hợp lý nội tại giữa các bảng (ví dụ đối chiếu Bảng 1 – Bảng 2 – ước tính NCC, độ bao phủ PrEP MSM so với mục tiêu 30%/40%), cảnh báo biến động bất thường giữa các quý, bảng ánh xạ 115 chỉ số và danh mục kiểm tra thực địa tại đơn vị.</li>
            <li><b>Xuất tệp:</b> nút <b>Xuất file trình chiếu</b> (<span class="help-code">.pptx</span>) và <b>Xuất Excel</b> (<span class="help-code">.xlsx</span>) tổng hợp TT05 — hoàn toàn không định danh.</li>
          </ul>`,
      },
      {
        id: "sec-6-a6",
        title: "6.8. Tab TỬ VONG A6 (Đối soát 3 nguồn)",
        tiers: "XA",
        html: `
          <p><b>Phạm vi:</b> <span class="help-tag">Chỉ áp dụng tuyến Xã</span> (Sổ theo dõi tử vong A6 chỉ có tại Trạm Y tế xã; tab này ẩn hoàn toàn ở tuyến Tỉnh, Viện và Trung ương).</p>
          <p><b>Cách hoạt động:</b> Sổ A6 được ghép độc lập với HIV INFO và HMED theo cùng 5 tầng ghép (không làm thay đổi kết quả ghép HIV INFO–HMED và không thay đổi mẫu số còn sống của chuỗi 95-95-95). Ngày tử vong đề xuất ưu tiên theo thứ tự: <b>Sổ A6 → HMED → HIV INFO</b>; tự động gợi ý ánh xạ mã ICD / mô tả nguyên nhân tử vong sang 15 nhóm của HIV INFO.</p>
          <h5>Ma trận 6 tình huống đối soát tử vong (TH1–TH6)</h5>
          <div class="help-tw"><table class="help-table">
            <thead><tr><th>Mã</th><th>HIV INFO</th><th>HMED (OPC)</th><th>Sổ A6</th><th>Hướng xử lý đề xuất</th></tr></thead>
            <tbody>
              <tr><td><b>TH1</b></td><td>Tử vong</td><td>Tử vong</td><td>Có</td><td>Đối chiếu ngày tử vong giữa ba nguồn</td></tr>
              <tr><td><b>TH2</b></td><td>Còn sống</td><td>Tử vong</td><td>Có</td><td>Rà soát cập nhật tử vong trên HIV INFO</td></tr>
              <tr><td><b>TH3</b></td><td>Còn sống</td><td>Đang quản lý</td><td>Có</td><td>Xác minh và cập nhật HIV INFO, đồng thời rà soát kết thúc điều trị trên OPC</td></tr>
              <tr><td><b>TH4</b></td><td>Tử vong</td><td>Đang quản lý</td><td>Không</td><td>Xác minh tử vong và người nhận thuốc tại OPC</td></tr>
              <tr><td><b>TH5</b></td><td>Tử vong</td><td>Tử vong</td><td>Không</td><td>Xác minh với trạm y tế xã/phường và bổ sung Sổ A6 nếu thuộc địa bàn</td></tr>
              <tr><td><b>TH6</b></td><td>Còn sống</td><td>Tử vong</td><td>Không</td><td>Kiểm tra bệnh án OPC, xác minh với trạm y tế và rà soát cập nhật HIV INFO</td></tr>
            </tbody>
          </table></div>`,
      },
      {
        id: "sec-6-report",
        title: "6.9. Tab BÁO CÁO và danh mục tệp xuất",
        tiers: "XA,TINH,VIEN,TW",
        html: `
          <p>Mọi bảng và tệp xuất đều sử dụng chung dữ liệu đã lọc trùng, Bộ lọc chung và kỳ báo cáo hiện tại. Biểu đồ xuất ra Word, Excel biểu đồ và PowerPoint đều là <b>biểu đồ gốc chỉnh sửa được dữ liệu (Edit Data)</b>, không có đường lưới thừa (riêng bản đồ xã là hình ảnh kèm bảng số).</p>
          <div class="help-tw"><table class="help-table">
            <thead><tr><th>Nút xuất (Vị trí)</th><th>Tuyến</th><th>Tên tệp đầu ra</th><th>Nội dung chính</th><th>Định danh / Xác nhận</th></tr></thead>
            <tbody>
              <tr data-help-tiers="TINH,VIEN,TW"><td><b>Xuất báo cáo Word (.docx)</b> (Báo cáo)</td><td>Tỉnh, Viện, TW</td><td><span class="help-code">Bao_cao_HIV_tuyen_tinh_*.docx</span> / <span class="help-code">khu_vuc_*.docx</span> / <span class="help-code">toan_quoc_*.docx</span></td><td>Báo cáo tình hình dịch thể thức NĐ30/2020 kèm biểu đồ gốc</td><td><span class="help-tag is-ok">Không định danh</span></td></tr>
              <tr data-help-tiers="TINH,VIEN,TW"><td><b>Xuất báo cáo Excel</b> (Báo cáo)</td><td>Tỉnh, Viện, TW</td><td><span class="help-code">Bao_cao_HIV_*_*.xlsx</span></td><td>Báo cáo NĐ30 (sheet Bao_cao in A4 + từng bảng số)</td><td><span class="help-tag is-ok">Không định danh</span></td></tr>
              <tr data-help-tiers="XA"><td><b>Xuất Word (.docx)</b> (Báo cáo)</td><td>Chỉ tuyến Xã</td><td><span class="help-code">Bao_cao_HIV_tuyen_xa_*.docx</span></td><td>Báo cáo rút gọn 6 mục I–VI (1–2 trang A4, thể thức NĐ30/2020)</td><td><span class="help-tag is-ok">Không định danh</span></td></tr>
              <tr><td><b>Xuất Excel</b> (Báo cáo)</td><td>Cả 4 tuyến</td><td>Xã: <span class="help-code">Bao_cao_HIV_tuyen_xa_*.xlsx</span><br>Khác: <span class="help-code">Bao_cao_HIV_*.xlsx</span></td><td>Xã: mẫu rút gọn 1–2 trang. Tỉnh/Viện/TW: 19 bảng tổng hợp + sheet Bộ lọc</td><td><span class="help-tag is-ok">Không định danh</span></td></tr>
              <tr><td><b>Xuất biểu đồ ra Excel</b> (Báo cáo)</td><td>Cả 4 tuyến</td><td><span class="help-code">HEAD_BieuDo_&lt;tuyến&gt;_*.xlsx</span></td><td>Biểu đồ Excel gốc (Edit Data) kèm bảng nguồn số liệu</td><td><span class="help-tag is-ok">Không định danh</span></td></tr>
              <tr><td><b>Xuất file trình chiếu</b> (Báo cáo)</td><td>Cả 4 tuyến</td><td><span class="help-code">Trinh_chieu_HIV_*.pptx</span></td><td>Slide 16:9 (bìa, KPI, bản đồ, biểu đồ gốc)</td><td><span class="help-tag is-ok">Không định danh</span></td></tr>
              <tr data-help-tiers="XA,TINH"><td><b>Tạo biên bản</b> (Báo cáo)</td><td>Xã, Tỉnh</td><td>Mở khung <span class="help-code">bien_ban_v29</span> (xuất Word bên trong)</td><td>Biên bản hỗ trợ kỹ thuật V29 nạp số liệu trực tiếp trong bộ nhớ</td><td>Tổng hợp trong bộ nhớ</td></tr>
              <tr data-help-tiers="XA,TINH"><td><b>Xuất danh sách chất lượng dữ liệu</b> (Báo cáo)</td><td>Xã, Tỉnh</td><td><span class="help-code">Danh_sach_chat_luong_du_lieu_*.xlsx</span></td><td>Sheet Mục lục + từng sheet lỗi (tô đỏ ô sai, có Mã BN &amp; định danh)</td><td><span class="help-tag is-red">Có định danh</span> · Xuất trực tiếp khi bấm nút, không hỏi lại</td></tr>
              <tr><td><b>Xuất HTML</b> (Thanh tiêu đề)</td><td>Cả 4 tuyến</td><td><span class="help-code">HEAD_Nhung_Web_*.html</span></td><td>HTML độc lập chứa số tổng hợp 5 chiều, tự quét chặn PII</td><td><span class="help-tag is-ok">Không định danh</span> (lưu ý ô 1–2 ca)</td></tr>
              <tr data-help-tiers="XA,TINH"><td><b>Xuất danh sách gộp trùng</b> (Chất lượng)</td><td>Xã, Tỉnh</td><td><span class="help-code">HEAD_DS_gop_trung_*.xlsx</span></td><td>Nhóm gộp 3 bước, ca chính, ca bị gộp và trường bổ sung</td><td><span class="help-tag is-red">Có định danh</span> · <b>Bắt buộc xác nhận</b></td></tr>
              <tr data-help-tiers="XA,TINH"><td><b>Xuất 3 file Ghép nối / Đối soát A6</b> (Ghép nối, A6)</td><td>Xã, Tỉnh (A6 chỉ Xã)</td><td><span class="help-code">HEAD_Danh_sach_doi_soat_*.xlsx</span>, <span class="help-code">HEAD_Ca_chua_khop_Canh_bao_*.xlsx</span>, <span class="help-code">HEAD_Bo_du_lieu_chung_*.xlsx</span>, <span class="help-code">HEAD_Doi_soat_tu_vong_A6_*.xlsx</span></td><td>Đối soát cặp ghép, cảnh báo chưa khớp, bộ chung, tử vong A6</td><td><span class="help-tag is-red">Có định danh</span> · <b>Bắt buộc xác nhận</b></td></tr>
              <tr><td><b>Xuất Excel / Slide HMED</b> (HMED)</td><td>Cả 4 tuyến</td><td><span class="help-code">Tong_hop_HMED_*.xlsx</span> / <span class="help-code">Trinh_chieu_HMED_*.pptx</span></td><td>Báo cáo &amp; slide tổng hợp phân tích điều trị ARV</td><td><span class="help-tag is-ok">Không định danh</span></td></tr>
              <tr data-help-tiers="TINH,VIEN,TW"><td><b>Xuất Excel / Slide TT05</b> (TT05)</td><td>Tỉnh, Viện, TW</td><td><span class="help-code">So_lieu_HIV_TT05_*.xlsx</span> / <span class="help-code">Dashboard_HIV_TT05_*.pptx</span></td><td>Tổng hợp bảng số &amp; slide biểu đồ 9 mục Thông tư 05</td><td><span class="help-tag is-ok">Không định danh</span></td></tr>
            </tbody>
          </table></div>`,
      },
    ];

    return [
      {
        id: "sec-1",
        num: "1",
        title: "Giới thiệu",
        html: `
          <p><b>HEAD (HIV Epidemic Analytics Dashboard)</b> là ứng dụng phân tích giám sát dịch HIV/AIDS hợp nhất 4 tuyến trong một phần mềm duy nhất: theo dõi giám sát phát hiện từ <b>HIV INFO</b>, phân tích điều trị ARV từ <b>HMED</b>, tổng hợp báo cáo quý <b>Thông tư 05 (TT05)</b> và đối soát tử vong <b>Sổ A6</b> (tuyến xã).</p>
          <div class="help-callout is-ok">
            <b>Chạy ngoại tuyến 100% — Dữ liệu không rời khỏi máy:</b> HEAD khóa hoàn toàn mọi kết nối mạng ở lớp ứng dụng và trình duyệt; mọi tệp HIV INFO, HMED, TT05 và Sổ A6 chỉ được xử lý trong bộ nhớ phiên làm việc hiện tại, không gửi lên mạng và không lưu dữ liệu ca bệnh vào bộ nhớ trình duyệt.
          </div>
          <h4>Bốn tuyến công tác trong HEAD</h4>
          <div class="help-tw"><table class="help-table">
            <thead><tr><th>Tuyến công tác</th><th>Đơn vị phân tích chính</th><th>Đơn vị đối chiếu</th><th>Phạm vi tab &amp; quyền xuất</th></tr></thead>
            <tbody>${formatTierListLabel(tiersData)}</tbody>
          </table></div>
          <h4>Phân công 4 Viện khu vực phụ trách 34 tỉnh/TP</h4>
          ${formatInstitutesTable(tiersData)}`,
      },
      {
        id: "sec-2",
        num: "2",
        title: "Bắt đầu nhanh",
        html: `
          <p>Quy trình sử dụng chuẩn gồm <b>5 bước</b>:</p>
          <ol>
            <li><b>Chọn tuyến và địa bàn:</b> Trên màn hình mở đầu, chọn tuyến công tác (<i>Xã / Tỉnh / Viện / Trung ương</i>) và chọn địa bàn phụ trách. Có thể đổi lại bất cứ lúc nào bằng nút <b>Đổi tuyến</b> trên thanh tiêu đề.</li>
            <li><b>Chọn file HIV INFO:</b> Bấm <b>1. Chọn file HIV INFO</b> và chọn file danh sách ca bệnh (<span class="help-code">.xlsx</span>, <span class="help-code">.xls</span>, <span class="help-code">.xlsm</span>, <span class="help-code">.csv</span>).</li>
            <li><b>Phân tích dữ liệu:</b> Bấm <b>2. Phân tích dữ liệu</b>. HEAD tự động loại ca phụ (nếu có), chạy gộp trùng 3 bước và dựng toàn bộ chỉ số.</li>
            <li><b>Xem các tab và lọc dữ liệu:</b> Chuyển qua các tab theo tuyến (<i>Tình hình dịch, Chất lượng dữ liệu, Vấn đề, TT05, Ghép nối, Tử vong A6, Phân tích HMED</i>). Khi chỉnh <b>Bộ lọc chung</b>, bấm <b>Áp dụng lọc</b> (hoặc nhấn <span class="help-code">Enter</span>) để cập nhật.</li>
            <li><b>Xuất báo cáo:</b> Mở tab <b>BÁO CÁO</b> để xuất báo cáo Word/Excel theo thể thức NĐ30/2020, Excel 19 bảng, Biểu đồ ra Excel, Slide PowerPoint, Danh sách chất lượng (tuyến Xã/Tỉnh) hoặc bấm <b>Xuất HTML</b> trên thanh tiêu đề.</li>
          </ol>
          <div class="help-callout">
            <b>Ví dụ nhanh (CDC tỉnh lập báo cáo quý):</b> Chọn tuyến <i>Tỉnh/TP</i> → chọn tỉnh phụ trách → nạp file HIV INFO → chọn khoảng năm &amp; khoảng tháng quý báo cáo → bấm <b>Áp dụng lọc</b> → kiểm tra tab <i>Chất lượng dữ liệu</i> &amp; <i>Vấn đề</i> → vào tab <i>BÁO CÁO</i> bấm <b>Xuất báo cáo Word (.docx)</b> và <b>Xuất file trình chiếu</b>.
          </div>
          <p><b>Mẹo dùng nhanh:</b> Bấm nút <b>? Hướng dẫn</b> trên thanh tiêu đề hoặc nhấn phím <span class="help-code">F1</span> để mở ngay mục hướng dẫn của tab đang đứng; rê chuột hoặc dùng phím <span class="help-code">Tab</span> vào biểu tượng <b>ⓘ</b> cạnh từng nút/chỉ số để xem chú thích tại chỗ.</p>`,
      },
      {
        id: "sec-3",
        num: "3",
        title: "Chuẩn bị dữ liệu",
        html: `
          <h4>3.1. File HIV INFO</h4>
          <ul>
            <li><b>Cách xuất từ HIV INFO:</b> Xuất danh sách quản lý ca bệnh từ phần mềm HIV INFO 4.0 gồm đủ các cột giám sát phát hiện, địa chỉ hiện tại/thường trú, hiện trạng cư trú, đối tượng, đường lây, điều trị ARV, XNNM, tử vong và phân loại ca (nếu có)..</li>
            <li><b>Định dạng hỗ trợ:</b> <span class="help-code">.xlsx</span>, <span class="help-code">.xls</span>, <span class="help-code">.xlsm</span>, <span class="help-code">.csv</span> (hỗ trợ UTF-8/UTF-16). HEAD đọc sheet <span class="help-code">DATA</span>; nếu không có thì đọc sheet đầu tiên.</li>
            <li><b>Định dạng ngày chuẩn Việt Nam:</b> dùng <span class="help-code">dd/mm/yyyy</span> (cũng nhận <span class="help-code">d/m/yyyy</span>, <span class="help-code">dd-mm-yyyy</span>, <span class="help-code">yyyy-mm-dd</span> và ô ngày chuẩn Excel). Ngày không hợp lệ hoặc nghi đảo <span class="help-code">mm/dd</span> sẽ <b>không tự đoán</b> mà hiện cảnh báo trên tab Chất lượng dữ liệu và coi là thiếu ngày.</li>
            <li><b>Nhận diện cột tự động:</b> so khớp tên cột không phân biệt hoa/thường, dấu hay khoảng trắng. Thiếu cột nào thì chỉ số liên quan báo <i>“Không có trường dữ liệu”</i>, không gán bằng 0.</li>
          </ul>
          <h4>3.2. File HMED (nạp được nhiều file)</h4>
          <ul>
            <li><b>Định dạng:</b> <span class="help-code">.xlsx</span>, <span class="help-code">.xls</span>, <span class="help-code">.xlsm</span>, <span class="help-code">.xlsb</span>. Bắt buộc có sheet <span class="help-code">THONG_TIN_BENH_NHAN_</span> (đủ cột Họ tên và Mã bệnh án/Mã OPC); đọc bổ sung các sheet <span class="help-code">DOT_DIEU_TRI</span>, <span class="help-code">LICH_SU_KHAM_</span>, <span class="help-code">XET_NGHIEM_</span>, <span class="help-code">DIEU_TRI_LAO_</span> nếu có.</li>
            <li><b>Hỗ trợ nhiều file sau sáp nhập tỉnh:</b> có thể chọn nhiều file cùng lúc, kéo-thả thêm file hoặc gỡ từng file mà không cần đọc lại các file khác. Tự bỏ qua file trùng (theo tên+kích thước hoặc mã băm SHA-256), từ chối riêng file sai cấu trúc và cảnh báo nếu ngày khám mới nhất giữa các file lệch quá <b>30 ngày</b>.</li>
            <li>Nguồn HMED dùng chung giữa tab <b>Phân tích HMED</b> và tab <b>Ghép nối</b>.</li>
          </ul>
          <div class="help-subblock" data-help-tiers="TINH,VIEN,TW">
            <h4>3.3. File Thông tư 05 (TT05)</h4>
            <ul>
              <li><b>Định dạng:</b> <span class="help-code">.xlsx</span>, <span class="help-code">.xls</span> xuất từ phần mềm TT05 có các sheet <span class="help-code">Bảng 1</span> – <span class="help-code">Bảng 9</span> (chọn được nhiều file, nhiều quý).</li>
              <li><b>Nhận file QUÝ — cả trước và sau sáp nhập:</b> hỗ trợ cả file theo 34 tỉnh mới và file theo 63 tỉnh cũ (tự động gộp sang tỉnh mới theo bảng ánh xạ hành chính).</li>
              <li><b>Không nhận file lũy kế:</b> hệ thống tự động từ chối file báo cáo lũy kế 6 tháng, 9 tháng, 12 tháng hoặc cả năm để tránh cộng trùng số liệu.</li>
            </ul>
          </div>
          <div class="help-subblock" data-help-tiers="XA">
            <h4>3.4. Sổ theo dõi tử vong A6 <span class="help-tag">Chỉ tuyến Xã</span></h4>
            <ul>
              <li><b>Định dạng:</b> <span class="help-code">.xlsx</span>, <span class="help-code">.xls</span>, <span class="help-code">.xlsm</span>, <span class="help-code">.xlsb</span>. Nạp được nhiều file từ nhiều tháng hoặc nhiều điểm trạm.</li>
              <li><b>Cấu trúc đọc:</b> tự dò mọi sheet có cột Họ tên và Ngày tử vong trong 30 dòng đầu (file chuẩn A6 đặt tiêu đề ở dòng 6, dữ liệu từ dòng 8). Dòng lặp cùng Họ tên + Ngày sinh đầy đủ + Ngày tử vong được gộp tự động.</li>
            </ul>
          </div>`,
      },
      {
        id: "sec-4",
        num: "4",
        title: "Bộ lọc chung và kỳ báo cáo",
        html: `
          <h4>4.1. Các bộ lọc và nút “Áp dụng lọc”</h4>
          <ul>
            <li><b>7 bộ lọc chính:</b> <i>Tỉnh/TP hiện tại</i> → <i>Khu vực (tỉnh cũ)</i> → <i>Xã/Phường hiện tại</i> (thu hẹp liên hoàn theo địa bàn và tự khóa theo tuyến Xã/Tỉnh/Viện), <i>Hiện trạng cư trú (HTCT)</i>, <i>Giới tính</i>, <i>Nhóm tuổi</i> (tuổi lúc phát hiện: &lt;15, 15–19, 20–24, 25–49, 50+), <i>Đối tượng</i> (16 nhóm chuẩn).</li>
            <li><b>Bộ lọc nâng cao</b> (mở rộng khi file có cột tương ứng hoặc sau khi ghép HMED): <i>Đường lây, Dân tộc (có gộp Dân tộc thiểu số), Tình trạng sống (tại mốc T), Tình trạng ARV, AIDS, Cơ sở XNKĐ / nơi phát hiện, Cơ sở điều trị hiện tại, Nhóm ghép HMED, Trạng thái điều trị HMED</i>.</li>
            <li><b>Nút “Áp dụng lọc”:</b> chọn nhiều điều kiện cùng lúc rồi bấm <b>Áp dụng lọc</b> (hoặc nhấn <span class="help-code">Enter</span> trong khung lọc) để tính lại đồng loạt toàn bộ các tab. Khi có lựa chọn chưa áp dụng, thanh lọc hiện dòng nhắc <i>“Có thay đổi bộ lọc chưa áp dụng”</i>.</li>
          </ul>
          <h4>4.2. Kỳ báo cáo và chế độ so sánh theo năm</h4>
          <ul>
            <li><b>Khoảng năm &amp; khoảng tháng:</b> chọn dải năm phát hiện (theo Ngày XNKĐ) và dải tháng (1–12). Nếu tháng bắt đầu lớn hơn tháng kết thúc, kỳ sẽ vắt qua cuối năm trước và đầu năm sau (ví dụ Tháng 10 → Tháng 3).</li>
            <li><b>Cùng kỳ (theo tháng đã chọn):</b> mọi năm trong khoảng đều chỉ tính đúng khoảng tháng đã chọn (phù hợp so sánh T1–T8 năm nay với T1–T8 các năm trước).</li>
            <li><b>Cả năm (năm chốt chỉ đến tháng chốt):</b> các năm trước tính đủ 12 tháng; riêng năm chứa ngày chốt <i>z</i> chỉ tính đến tháng của ngày chốt <i>z</i>.</li>
          </ul>
          <h4>4.3. Mốc báo cáo T là gì?</h4>
          <p><b>Mốc báo cáo T</b> là ngày cuối tháng kết thúc của kỳ báo cáo đang áp dụng, <b>nhưng không vượt quá ngày chốt dữ liệu z</b> (mặc định <i>z</i> = Ngày XNKĐ lớn nhất trong file, sửa được ở ô <i>Thời gian chốt báo cáo</i>).</p>
          <div class="help-callout">
            <b>Ví dụ mốc T:</b> File HIV INFO có ngày chốt dữ liệu <b>z = 28/08/2026</b>.
            <ul>
              <li>Nếu chọn kỳ báo cáo đến <b>Tháng 6/2026</b> → <b>T = 30/06/2026</b>. Một bệnh nhân tử vong ngày 15/07/2026 vẫn được tính <b>Còn sống tại 30/06/2026</b>.</li>
              <li>Nếu chọn kỳ báo cáo đến <b>Tháng 12/2026</b> → vì 31/12/2026 vượt <i>z</i> nên <b>T = 28/08/2026</b>.</li>
            </ul>
          </div>`,
      },
      {
        id: "sec-5",
        num: "5",
        title: "Xử lý dữ liệu",
        html: `
          <h4>5.1. Loại dòng “Ca phụ”</h4>
          <p>Nếu file HIV INFO có cột <i>Phân loại ca (Ca chính/phụ)</i> (hoặc <i>Phân loại ca / Loại ca</i>), HEAD tự động loại toàn bộ dòng có giá trị <b>Ca phụ</b> ngay khi nạp, <b>trước khi chạy gộp trùng 3 bước</b>. Các dòng này không vào cả dữ liệu thô lẫn đã lọc trùng; số lượng đã loại được ghi rõ ở thanh kiểm tra gộp trùng và tab Chất lượng dữ liệu.</p>
          <h4>5.2. Gộp trùng 3 bước và chọn ca chính (master)</h4>
          <ol>
            <li><b>Bước 1 (CCCD):</b> <span class="help-code">Họ tên + Giới tính + Năm sinh + CCCD</span></li>
            <li><b>Bước 2 (CMND):</b> <span class="help-code">Họ tên + Giới tính + Năm sinh + CMND</span></li>
            <li><b>Bước 3 (Ngày XNKĐ):</b> <span class="help-code">Họ tên + Giới tính + Năm sinh + Ngày XNKĐ</span></li>
          </ol>
          <p>Các khóa được chuẩn hóa bỏ dấu, không phân biệt hoa/thường và loại ký tự đặc biệt; bỏ qua dòng thiếu bất kỳ thành phần khóa nào (không dùng BHYT để gộp). Dòng bị loại ở bước trước không xét lại ở bước sau.</p>
          <ul>
            <li><b>Chọn ca chính (master):</b> chọn hồ sơ có <b>Ngày XNKĐ sớm nhất</b> trong nhóm trùng (nếu bằng nhau hoặc cùng thiếu Ngày XNKĐ thì chọn dòng đứng trước trong file).</li>
            <li><b>Bổ sung trường còn thiếu:</b> mọi ô trống của ca chính được tự động điền từ hồ sơ bị gộp có <b>Ngày XNKĐ mới nhất</b> có giá trị ở trường đó.</li>
          </ul>
          <h4>5.3. Các loại nghi trùng (chỉ báo, KHÔNG tự gộp)</h4>
          <ul>
            <li><b>Trùng CCCD nhưng khác Họ tên / Giới tính / Năm sinh:</b> phát hiện trên dữ liệu thô, gắn cờ để kiểm tra nhập nhầm CCCD.</li>
            <li><b>Nghi trùng Họ tên + Năm sinh + Giới:</b> chạy sau gộp 3 bước (yêu cầu đủ cả 3 trường hợp lệ, bỏ qua “Không rõ”); chỉ báo số hồ sơ và số nhóm trên tab Chất lượng và bảng báo cáo, <b>không gộp và không đổi KPI</b>.</li>
            <li><b>Nghi trùng (cờ HIV INFO):</b> đọc trực tiếp từ cột cờ nghi trùng có sẵn trong file HIV INFO.</li>
          </ul>
          <h4>5.4. Xem, gỡ gộp trùng và che định danh</h4>
          <ul>
            <li><b>Xem &amp; gỡ gộp trùng:</b> tại mục <i>Danh sách gộp trùng</i> (tab Chất lượng dữ liệu), mỗi nhóm hiển thị khóa gộp, ca chính, các ca đã gộp và những trường ca chính đã lấy bổ sung. Tích bỏ gộp từng dòng hoặc cả nhóm rồi bấm <b>Áp dụng gỡ trùng</b> để tính lại toàn bộ chỉ số ngay trong bộ nhớ (không cần đọc lại file).</li>
            <li><b>Lưu quyết định gỡ trùng:</b> quyết định gỡ chỉ nằm trong bộ nhớ phiên hiện tại. Để tái sử dụng ở lần mở sau, bấm <b>Xuất quyết định gỡ trùng</b> (<span class="help-code">.json</span>, khớp theo Mã BN) và nạp lại bằng <b>Nạp quyết định gỡ trùng</b>. Khi có gỡ trùng, báo cáo &amp; HTML ghi chú <i>“Đã gỡ N bản ghi”</i>.</li>
            <li><b>Che định danh:</b> mặc định che Họ tên và CCCD/CMND. Tuyến Xã/Tỉnh vẫn hiển thị <b>Mã BN</b> để tra cứu và có nút <b>Hiện định danh</b> (cần xác nhận, chỉ có hiệu lực trong phiên). Tuyến Viện/TW che cả Mã BN và tắt mọi xuất định danh, nhưng vẫn cho phép gỡ trùng ở chế độ che định danh.</li>
          </ul>`,
      },
      {
        id: "sec-6",
        num: "6",
        title: "Hướng dẫn từng tab",
        subSections: sec6Subs,
        html:
          `<p>Chọn nhanh từng tab ở mục lục bên trái hoặc xem lần lượt bên dưới. Các tab không thuộc tuyến đang chọn sẽ tự ẩn.</p>` +
          sec6Subs
            .map(
              (sub) =>
                `<article class="help-subblock" id="${sub.id}" data-help-tiers="${sub.tiers}"><h4>${esc(sub.title)}</h4>${sub.html}</article>`,
            )
            .join(""),
      },
      {
        id: "sec-7",
        num: "7",
        title: "An toàn dữ liệu",
        html: `
          <div class="help-callout is-bad">
            <b>Quy tắc tuyệt đối:</b> HEAD hoạt động ngoại tuyến 100%, không gửi dữ liệu lên mạng, không lưu dữ liệu ca bệnh vào bộ nhớ trình duyệt và <b>không xuất số điện thoại</b> ở bất kỳ tệp đầu ra nào.
          </div>
          <h4>Phân loại tệp đầu ra</h4>
          <ul>
            <li><b>Nhóm tổng hợp — KHÔNG có định danh cá nhân (an toàn để báo cáo):</b> Báo cáo Word/Excel thể thức NĐ30, Excel 19 bảng, Biểu đồ ra Excel, Slide PowerPoint (.pptx), HTML nhúng web (lưu ý ô 1–2 ca ở xã nhỏ), Excel &amp; Slide HMED, Excel &amp; Slide TT05.</li>
            <li><b>Nhóm CÓ ĐỊNH DANH (chỉ bật ở tuyến Xã/Tỉnh; bị khóa hoàn toàn ở tuyến Viện/TW):</b>
              <ul>
                <li><i>Danh sách gộp trùng</i> (<span class="help-code">HEAD_DS_gop_trung_*.xlsx</span>) — yêu cầu xác nhận trước khi lưu.</li>
                <li><i>4 bộ Excel Ghép nối &amp; Đối soát tử vong A6</i> — bắt buộc xác nhận trước khi lưu.</li>
                <li><i>Danh sách chất lượng dữ liệu</i> (<span class="help-code">Danh_sach_chat_luong_du_lieu_*.xlsx</span>) — chứa Họ tên, CCCD/CMND, Mã BN.</li>
                <li><i>File quyết định gỡ trùng</i> (<span class="help-code">HEAD_quyet_dinh_go_trung_*.json</span>) — chứa Mã BN để khớp lại phiên sau.</li>
              </ul>
            </li>
          </ul>
          <h4>Quy tắc khi gửi kết quả ra ngoài</h4>
          <ul>
            <li>Khi gửi báo cáo ra ngoài đơn vị hoặc chia sẻ rộng rãi, <b>chỉ gửi bản PDF hoặc tệp báo cáo tổng hợp không định danh</b>.</li>
            <li>Không gửi file danh sách có định danh qua ứng dụng nhắn tin công cộng, thư điện tử không mã hóa hoặc tải lên công cụ AI trực tuyến.</li>
            <li>File có định danh chỉ lưu trên máy công vụ được phân quyền và xóa ngay sau khi hoàn tất rà soát, cập nhật trên HIV INFO/HMED.</li>
          </ul>`,
      },
      {
        id: "sec-8",
        num: "8",
        title: "Câu hỏi thường gặp và xử lý sự cố",
        html: `
          <div class="help-tw"><table class="help-table">
            <thead><tr><th>Tình huống</th><th>Nguyên nhân thường gặp</th><th>Cách xử lý</th></tr></thead>
            <tbody>
              <tr>
                <td><b>File không nhận / báo thiếu sheet</b></td>
                <td>Định dạng không hỗ trợ; file HMED thiếu sheet <span class="help-code">THONG_TIN_BENH_NHAN_</span>; file TT05 thiếu <span class="help-code">Bảng 1</span> hoặc là file báo cáo <b>lũy kế</b> 6/9/12 tháng/năm.</td>
                <td>Kiểm tra lại định dạng tệp và xuất lại đúng mẫu (TT05 chỉ chọn báo cáo từng <b>Quý</b>; HMED cần giữ nguyên sheet thông tin bệnh nhân).</td>
              </tr>
              <tr>
                <td><b>Số liệu lệch so với HIV INFO</b></td>
                <td>(1) HEAD tự loại <b>Ca phụ</b>; (2) đã <b>gộp trùng 3 bước</b>; (3) đang bật bộ lọc hoặc phạm vi tuyến; (4) chưa bấm <b>Áp dụng lọc</b>; (5) Còn sống/Tử vong tính tại <b>mốc T</b> thay vì trạng thái hiện tại.</td>
                <td>Kiểm tra dòng <i>Dữ liệu thô → đã lọc trùng</i>, kiểm tra chip Bộ lọc chung, bấm <b>Áp dụng lọc</b> và đối chiếu ngày mốc <b>T</b> hiển thị dưới thẻ KPI.</td>
              </tr>
              <tr>
                <td><b>Cảnh báo sai định dạng ngày / nhiều lỗi số 9</b></td>
                <td>Cột Ngày XNKĐ chứa định dạng <span class="help-code">mm/dd/yyyy</span>, ngày không tồn tại (ví dụ 31/02) hoặc có ngày lớn hơn ngày sửa đổi tệp.</td>
                <td>Chuẩn hóa cột ngày về <span class="help-code">dd/mm/yyyy</span> trong file nguồn. HEAD chỉ xét Ngày XNKĐ (không xét Ngày cập nhật) và không tự đoán đảo ngày/tháng.</td>
              </tr>
              <tr>
                <td><b>Bấm nút xuất không ra file hoặc bị ẩn</b></td>
                <td>Chưa bấm <i>Phân tích dữ liệu</i> / <i>Tiến hành Ghép nối</i>; hộp thoại xác nhận xuất định danh đang chờ bấm <i>Tiếp tục xuất</i>; hoặc đang ở tuyến <b>Viện/TW</b> nên các nút xuất định danh đã tự ẩn.</td>
                <td>Hoàn tất bước phân tích/ghép nối, kiểm tra hộp thoại xác nhận hoặc kiểm tra tuyến hiện hành trên góc phải thanh tiêu đề.</td>
              </tr>
              <tr>
                <td><b>PHCR báo “Không đủ 48 tháng dữ liệu nền”</b></td>
                <td>Ca có Ngày XNKĐ sớm nhất trong file muộn hơn tháng bắt đầu cửa sổ nền A (48 tháng trước tháng T).</td>
                <td>Nạp file HIV INFO đầy đủ tối thiểu 48 tháng tính đến tháng T; trong khi chờ đủ nền, vẫn có thể dùng tiêu chí bổ sung <i>Ca tối thiểu tháng T</i>.</td>
              </tr>
              <tr data-help-tiers="TINH,VIEN,TW">
                <td><b>Nguồn TT05 trong 95-95-95 bị khóa</b></td>
                <td>Đang lọc theo xã/phường, giới tính hoặc nhóm tuổi (TT05 không tách theo các chiều này), hoặc tỉnh trong phạm vi chưa nạp số liệu TT05.</td>
                <td>Đặt bộ lọc Xã/Giới/Tuổi về Tất cả và nạp thêm file báo cáo quý TT05 của tỉnh tương ứng tại tab TT05.</td>
              </tr>
              <tr>
                <td><b>Đang dùng giao diện tối nhưng cần in PDF</b></td>
                <td>Lo ngại bản in có nền đen tốn mực.</td>
                <td>HEAD tự động chuyển toàn bộ bản in (kể cả hướng dẫn này) về nền trắng chữ đen khi bấm <b>In / Lưu PDF</b>.</td>
              </tr>
            </tbody>
          </table></div>`,
      },
      {
        id: "sec-9",
        num: "9",
        title: "Thuật ngữ và chữ viết tắt",
        html: `
          <div class="help-tw"><table class="help-table">
            <thead><tr><th>Viết tắt / Thuật ngữ</th><th>Nghĩa đầy đủ &amp; giải thích ngắn</th></tr></thead>
            <tbody>
              <tr><td><b>HEAD</b></td><td>HIV Epidemic Analytics Dashboard — ứng dụng phân tích giám sát dịch HIV/AIDS ngoại tuyến 4 tuyến.</td></tr>
              <tr><td><b>HTCT</b></td><td>Hiện trạng cư trú (tình trạng có mặt, chuyển đi, đang điều trị hoặc không có thực tế tại địa phương).</td></tr>
              <tr><td><b>XNKĐ</b></td><td>Xét nghiệm khẳng định HIV (Ngày XNKĐ dùng để xác định năm/tháng phát hiện và chọn ca chính khi gộp trùng).</td></tr>
              <tr><td><b>XNNM</b></td><td>Xét nghiệm phát hiện nhiễm mới HIV (xác định ca mới nhiễm trong thời gian gần).</td></tr>
              <tr><td><b>RTRI</b></td><td>Rapid Test for Recent Infection — xét nghiệm nhiễm mới bằng sinh phẩm nhanh.</td></tr>
              <tr><td><b>RITA</b></td><td>Recent Infection Testing Algorithm — thuật toán kết luận chẩn đoán nhiễm mới (kết hợp RTRI với TLVR/điều trị).</td></tr>
              <tr><td><b>PNMT</b></td><td>Phụ nữ mang thai.</td></tr>
              <tr><td><b>NCMT</b></td><td>Người tiêm chích ma túy.</td></tr>
              <tr><td><b>MSM</b></td><td>Nam quan hệ tình dục đồng giới (Men who have sex with men).</td></tr>
              <tr><td><b>OPC</b></td><td>Phòng khám ngoại trú điều trị HIV/AIDS (Outpatient Clinic).</td></tr>
              <tr><td><b>ARV</b></td><td>Thuốc kháng vi rút HIV (Antiretroviral therapy).</td></tr>
              <tr><td><b>TLVR</b></td><td>Tải lượng vi rút HIV (ngưỡng ức chế theo dõi là &lt; 1.000 bản sao/mL; theo dõi bổ sung &lt; 200 và Không phát hiện).</td></tr>
              <tr><td><b>PHCR</b></td><td>Public Health Cluster Response — đáp ứng y tế công cộng với cụm lây nhiễm HIV (tiêu chí trong HEAD theo dự thảo HD PHCR 01/12/2026 – chưa ban hành).</td></tr>
              <tr><td><b>KVPN</b></td><td>Khu vực phía Nam (các tỉnh/TP thuộc phạm vi phụ trách của Viện Pasteur TP. Hồ Chí Minh theo QĐ 1108/QĐ-BYT).</td></tr>
              <tr><td><b>TT05</b></td><td>Thông tư 05/2023/TT-BYT quy định chế độ báo cáo định kỳ hoạt động phòng, chống HIV/AIDS (Bảng 1–9).</td></tr>
              <tr><td><b>GSCB</b></td><td>Giám sát ca bệnh HIV.</td></tr>
              <tr><td><b>HMED</b></td><td>Phần mềm quản lý thông tin điều trị HIV/AIDS tại cơ sở OPC.</td></tr>
              <tr><td><b>Sổ A6</b></td><td>Sổ theo dõi tử vong tại Trạm Y tế xã/phường (chỉ áp dụng ở tuyến Xã).</td></tr>
              <tr><td><b>TPT</b></td><td>Điều trị dự phòng lao tiềm ẩn (Tuberculosis Preventive Treatment — INH/3HP).</td></tr>
              <tr><td><b>PrEP</b></td><td>Điều trị dự phòng trước phơi nhiễm HIV.</td></tr>
              <tr><td><b>NĐ30</b></td><td>Nghị định 30/2020/NĐ-CP về công tác văn thư (thể thức trình bày báo cáo Word/Excel).</td></tr>
            </tbody>
          </table></div>`,
      },
      {
        id: "sec-10",
        num: "10",
        title: "Phiên bản và bản quyền",
        html: `
          <div class="help-tw"><table class="help-table">
            <thead><tr><th>Thông tin</th><th>Chi tiết</th></tr></thead>
            <tbody>
              <tr><td><b>Ứng dụng</b></td><td>HEAD — HIV Epidemic Analytics Dashboard</td></tr>
              <tr><td><b>Phiên bản</b></td><td><b>v${esc(version)}</b> (đọc tự động từ <span class="help-code">package.json</span> khi đóng gói)</td></tr>
              <tr><td><b>Bản quyền</b></td><td>${esc(COPYRIGHT_LINE)}</td></tr>
              <tr><td><b>Người phát triển</b></td><td>${esc(DEVELOPER_LINE.replace(/^Người phát triển:\s*/, ""))}</td></tr>
              <tr><td><b>Căn cứ phân tuyến</b></td><td>Quyết định số 1108/QĐ-BYT ngày 21/4/2026 của Bộ trưởng Bộ Y tế (Điều 1)</td></tr>
              <tr><td><b>Tiêu chí cảnh báo dịch</b></td><td>${esc(phcr.statusLabel)}</td></tr>
            </tbody>
          </table></div>
          <p class="help-callout"><b>Lưu ý khi đối chiếu phiên bản:</b> Hướng dẫn này được nhúng trực tiếp trong ứng dụng HEAD v${esc(version)}, không tải tài nguyên ngoài và tự động cập nhật theo tuyến công tác đang chọn.</p>`,
      },
    ];
  }

  // ===== Export cho Node (kiểm thử scripts/test-help.cjs) =====
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      APP_VERSION,
      COPYRIGHT_LINE,
      DEVELOPER_LINE,
      LOGIC_ERRORS,
      TAB_TO_SECTION,
      buildHelpSections,
      normSearch,
    };
    return;
  }

  // ===== Trạng thái & giao diện trình duyệt =====
  let modalEl = null;
  let tocEl = null;
  let mainEl = null;
  let searchInputEl = null;
  let searchClearEl = null;
  let searchStatusEl = null;
  let tierPillEl = null;
  let allBtnEl = null;
  let bubbleEl = null;

  let activeSectionId = "sec-1";
  let showAllMode = false;
  let lastTriggerEl = null;
  let activeTipBtn = null;
  let bubbleHideTimer = 0;
  let observerTimer = 0;

  function isWelcomeVisible() {
    const wlc = document.getElementById("headWelcome");
    if (!wlc || wlc.hidden) return false;
    if (wlc.classList.contains("is-hidden")) return false;
    const style = window.getComputedStyle(wlc);
    return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
  }

  function detectContextSection() {
    if (isWelcomeVisible()) return "sec-1";
    const activeTabBtn = document.querySelector("#tabs .tab.active[data-tab]");
    const tab = activeTabBtn ? activeTabBtn.getAttribute("data-tab") : "";
    return TAB_TO_SECTION[tab] || "sec-1";
  }

  function getActiveTierId() {
    const tier = getActiveTier();
    return tier && tier.id ? String(tier.id).toUpperCase() : "";
  }

  function formatTierPillText() {
    const tier = getActiveTier();
    if (!tier || !tier.id) return "Chưa chọn tuyến (hiện đủ 4 tuyến)";
    const label = tier.config?.label || tier.id;
    const area = tier.area || {};
    if (tier.id === "XA" && area.communeName) return `${label} · ${area.communeName}`;
    if (tier.id === "TINH" && area.provinceName) return `${label} · ${area.provinceName}`;
    if (tier.id === "VIEN" && area.institute) {
      const inst = tier.config?.selectedInstitute;
      return `${label} · ${inst ? inst.shortName || inst.name : area.institute}`;
    }
    if (tier.id === "TW") return `${label} · Toàn quốc`;
    return label;
  }

  function tierAllowsElement(el, tierId) {
    if (!tierId) return true;
    const attr = el.getAttribute("data-help-tiers");
    if (!attr) return true;
    const list = attr.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
    return !list.length || list.includes(tierId);
  }

  function applyTierFilterToGuide() {
    if (!modalEl) return;
    const tierId = getActiveTierId();
    if (tierPillEl) tierPillEl.textContent = "Đang xem theo: " + formatTierPillText();

    modalEl.querySelectorAll("[data-help-tiers]").forEach((el) => {
      const ok = tierAllowsElement(el, tierId);
      el.hidden = !ok;
      el.dataset.tierHidden = ok ? "false" : "true";
    });
  }

  function buildModalDom() {
    if (modalEl) return modalEl;

    modalEl = document.createElement("div");
    modalEl.id = "headHelpModal";
    modalEl.className = "help-modal";
    modalEl.setAttribute("role", "dialog");
    modalEl.setAttribute("aria-modal", "true");
    modalEl.setAttribute("aria-labelledby", "helpModalTitle");
    modalEl.hidden = true;

    modalEl.innerHTML = `
      <div class="help-shell">
        <header class="help-header">
          <div class="help-header-brand">
            <h2 id="helpModalTitle">Hướng dẫn sử dụng HEAD</h2>
            <div class="help-header-meta">
              <span>Phiên bản v${esc(APP_VERSION)}</span>
              <span>·</span>
              <span class="help-tier-pill" id="helpTierPill"></span>
            </div>
          </div>
          <div class="help-search-wrap">
            <input id="helpSearchInput" type="search" placeholder="Tìm trong hướng dẫn (ví dụ: PHCR, lỗi 9, TT05, A6…)" autocomplete="off" aria-label="Tìm trong hướng dẫn">
            <button type="button" id="helpSearchClear" class="help-search-clear" title="Xóa từ khóa" hidden>×</button>
          </div>
          <div class="help-header-actions">
            <button type="button" id="helpAllBtn" class="help-hbtn" aria-pressed="false">Xem tất cả</button>
            <button type="button" id="helpPrintBtn" class="help-hbtn">In / Lưu PDF</button>
            <button type="button" id="helpCloseBtn" class="help-hbtn" aria-label="Đóng hướng dẫn">Đóng (Esc)</button>
          </div>
        </header>
        <div class="help-body">
          <nav class="help-toc" id="helpToc" aria-label="Mục lục hướng dẫn"></nav>
          <main class="help-main" id="helpMain" tabindex="-1"></main>
        </div>
      </div>`;

    document.body.appendChild(modalEl);

    tocEl = document.getElementById("helpToc");
    mainEl = document.getElementById("helpMain");
    searchInputEl = document.getElementById("helpSearchInput");
    searchClearEl = document.getElementById("helpSearchClear");
    tierPillEl = document.getElementById("helpTierPill");
    allBtnEl = document.getElementById("helpAllBtn");

    modalEl.addEventListener("click", (ev) => {
      if (ev.target === modalEl) closeHelp();
    });
    document.getElementById("helpCloseBtn").addEventListener("click", closeHelp);
    allBtnEl.addEventListener("click", () => {
      showAllMode = !showAllMode;
      allBtnEl.classList.toggle("is-active", showAllMode);
      allBtnEl.setAttribute("aria-pressed", String(showAllMode));
      allBtnEl.textContent = showAllMode ? "Xem từng mục" : "Xem tất cả";
      updateVisibleSections();
    });
    document.getElementById("helpPrintBtn").addEventListener("click", printGuide);

    searchInputEl.addEventListener("input", () => {
      const q = searchInputEl.value;
      if (searchClearEl) searchClearEl.hidden = !q;
      applySearch(q);
    });
    searchClearEl.addEventListener("click", () => {
      searchInputEl.value = "";
      searchClearEl.hidden = true;
      applySearch("");
      searchInputEl.focus();
    });

    renderGuideContent();
    return modalEl;
  }

  function renderGuideContent() {
    if (!modalEl || !tocEl || !mainEl) return;
    const tiersData = getTiersData();
    const tierId = getActiveTierId();
    const sections = buildHelpSections(tiersData, tierId, APP_VERSION);

    const tocParts = [];
    for (const sec of sections) {
      tocParts.push(
        `<button type="button" class="help-toc-btn" data-help-nav="${sec.id}">` +
          `<span class="help-toc-num">${esc(sec.num)}</span>` +
          `<span class="help-toc-label">${esc(sec.title)}</span>` +
          `<span class="help-toc-hit" data-hit-for="${sec.id}"></span>` +
          `</button>`,
      );
      if (Array.isArray(sec.subSections)) {
        for (const sub of sec.subSections) {
          tocParts.push(
            `<button type="button" class="help-toc-btn is-sub" data-help-nav="${sub.id}" data-parent-sec="${sec.id}" data-help-tiers="${sub.tiers}">` +
              `<span class="help-toc-label">${esc(sub.title)}</span>` +
              `<span class="help-toc-hit" data-hit-for="${sub.id}"></span>` +
              `</button>`,
          );
        }
      }
    }
    tocEl.innerHTML = tocParts.join("");

    const mainParts = [
      `<div class="help-search-status" id="helpSearchStatus" role="status" aria-live="polite" hidden></div>`,
      `<div class="help-empty" id="helpEmptyState" hidden>Không tìm thấy nội dung phù hợp với từ khóa đã nhập.</div>`,
    ];

    sections.forEach((sec, idx) => {
      const prev = sections[idx - 1];
      const next = sections[idx + 1];
      const pager = `<div class="help-pager">
        ${prev ? `<button type="button" data-help-nav="${prev.id}">← ${esc(prev.num)}. ${esc(prev.title)}</button>` : "<span></span>"}
        ${next ? `<button type="button" class="is-next" data-help-nav="${next.id}">${esc(next.num)}. ${esc(next.title)} →</button>` : "<span></span>"}
      </div>`;
      mainParts.push(
        `<section class="help-section" id="${sec.id}" data-help-sec="${sec.id}">` +
          `<header class="help-sec-head"><span class="help-sec-num">${esc(sec.num)}</span><h3>${esc(sec.num)}. ${esc(sec.title)}</h3></header>` +
          `<div class="help-sec-body">${sec.html}</div>` +
          `${pager}</section>`,
      );
    });
    mainEl.innerHTML = mainParts.join("");
    searchStatusEl = document.getElementById("helpSearchStatus");

    tocEl.querySelectorAll("[data-help-nav]").forEach((btn) => {
      btn.addEventListener("click", () => selectSection(btn.getAttribute("data-help-nav")));
    });
    mainEl.querySelectorAll(".help-pager [data-help-nav]").forEach((btn) => {
      btn.addEventListener("click", () => selectSection(btn.getAttribute("data-help-nav")));
    });

    applyTierFilterToGuide();
    const curQuery = searchInputEl ? searchInputEl.value : "";
    if (curQuery.trim()) applySearch(curQuery);
    else updateVisibleSections();
  }

  function clearMarks(root) {
    if (!root) return;
    root.querySelectorAll("mark.help-mark").forEach((m) => {
      const parent = m.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(m.textContent || ""), m);
      parent.normalize();
    });
  }

  function highlightMatchesInNode(root, normQuery) {
    if (!root || !normQuery) return 0;
    let hits = 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest('[data-tier-hidden="true"]')) continue;
      if (/^(SCRIPT|STYLE|MARK)$/i.test(parent.tagName)) continue;
      if (node.nodeValue && node.nodeValue.trim()) textNodes.push(node);
    }

    for (const node of textNodes) {
      const original = node.nodeValue;
      // Map each original character index to its normalized string position
      const charStarts = [];
      let normStr = "";
      for (let i = 0; i < original.length; i++) {
        const piece = original[i]
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/đ/g, "d")
          .replace(/Đ/g, "d")
          .toLowerCase();
        for (let k = 0; k < piece.length; k++) {
          charStarts.push(i);
          normStr += piece[k];
        }
      }
      let pos = normStr.indexOf(normQuery);
      if (pos < 0) continue;

      const frag = document.createDocumentFragment();
      let cursor = 0;
      while (pos >= 0) {
        const origStart = charStarts[pos];
        const endNormIdx = pos + normQuery.length - 1;
        const origEnd = (charStarts[endNormIdx] ?? origStart) + 1;
        if (origStart > cursor) frag.appendChild(document.createTextNode(original.slice(cursor, origStart)));
        const mark = document.createElement("mark");
        mark.className = "help-mark";
        mark.textContent = original.slice(origStart, origEnd);
        frag.appendChild(mark);
        hits++;
        cursor = origEnd;
        pos = normStr.indexOf(normQuery, pos + normQuery.length);
      }
      if (cursor < original.length) frag.appendChild(document.createTextNode(original.slice(cursor)));
      node.parentNode.replaceChild(frag, node);
    }
    return hits;
  }

  function applySearch(rawQuery) {
    if (!mainEl || !tocEl) return;
    clearMarks(mainEl);
    tocEl.querySelectorAll(".help-toc-hit").forEach((b) => (b.textContent = ""));
    const emptyEl = document.getElementById("helpEmptyState");
    const qNorm = normSearch(rawQuery);

    if (!qNorm) {
      if (searchStatusEl) searchStatusEl.hidden = true;
      if (emptyEl) emptyEl.hidden = true;
      updateVisibleSections();
      return;
    }

    let totalHits = 0;
    let matchedSections = 0;
    mainEl.querySelectorAll(".help-section").forEach((sec) => {
      if (sec.dataset.tierHidden === "true") {
        sec.hidden = true;
        return;
      }
      // Also count hits per subblock if section 6
      const subs = sec.querySelectorAll(".help-subblock");
      let secHits = 0;
      if (subs.length) {
        subs.forEach((sub) => {
          if (sub.dataset.tierHidden === "true") {
            sub.hidden = true;
            return;
          }
          const h = highlightMatchesInNode(sub, qNorm);
          sub.hidden = h === 0;
          const badge = tocEl.querySelector(`[data-hit-for="${sub.id}"]`);
          if (badge) badge.textContent = h > 0 ? String(h) : "";
          secHits += h;
        });
      } else {
        secHits = highlightMatchesInNode(sec.querySelector(".help-sec-body"), qNorm);
      }
      const headHits = highlightMatchesInNode(sec.querySelector(".help-sec-head h3"), qNorm);
      secHits += headHits;

      sec.hidden = secHits === 0;
      const badge = tocEl.querySelector(`[data-hit-for="${sec.id}"]`);
      if (badge) badge.textContent = secHits > 0 ? String(secHits) : "";
      if (secHits > 0) {
        totalHits += secHits;
        matchedSections++;
      }
    });

    if (searchStatusEl) {
      searchStatusEl.hidden = false;
      searchStatusEl.innerHTML =
        totalHits > 0
          ? `Tìm thấy <b>${totalHits}</b> kết quả cho “<b>${esc(rawQuery.trim())}</b>” trong <b>${matchedSections}</b> mục.`
          : `Không tìm thấy kết quả nào cho “<b>${esc(rawQuery.trim())}</b>”.`;
    }
    if (emptyEl) emptyEl.hidden = totalHits > 0;
    if (mainEl) mainEl.scrollTop = 0;
  }

  function updateVisibleSections(scrollTargetId) {
    if (!mainEl || !tocEl) return;
    const isSub = activeSectionId.startsWith("sec-6-");
    const parentId = isSub ? "sec-6" : activeSectionId;

    mainEl.querySelectorAll(".help-section").forEach((sec) => {
      if (sec.dataset.tierHidden === "true") {
        sec.hidden = true;
        return;
      }
      sec.hidden = !showAllMode && sec.id !== parentId;
      // Restore non-tier-hidden subblocks when not searching
      sec.querySelectorAll(".help-subblock").forEach((sub) => {
        sub.hidden = sub.dataset.tierHidden === "true";
      });
    });

    tocEl.querySelectorAll(".help-toc-btn").forEach((btn) => {
      const target = btn.getAttribute("data-help-nav");
      btn.classList.toggle("is-active", target === activeSectionId);
    });

    const targetEl = scrollTargetId ? document.getElementById(scrollTargetId) : document.getElementById(activeSectionId);
    if (targetEl && !targetEl.hidden && mainEl) {
      if (scrollTargetId || isSub || showAllMode) {
        targetEl.scrollIntoView({ block: "start", behavior: "auto" });
      } else {
        mainEl.scrollTop = 0;
      }
    }
  }

  function selectSection(sectionId) {
    if (!modalEl) buildModalDom();
    const targetEl = document.getElementById(sectionId);
    if (targetEl && targetEl.dataset.tierHidden === "true") {
      sectionId = "sec-6";
    }
    activeSectionId = sectionId || "sec-1";

    if (searchInputEl && searchInputEl.value.trim()) {
      searchInputEl.value = "";
      if (searchClearEl) searchClearEl.hidden = true;
      clearMarks(mainEl);
      tocEl.querySelectorAll(".help-toc-hit").forEach((b) => (b.textContent = ""));
      if (searchStatusEl) searchStatusEl.hidden = true;
      const emptyEl = document.getElementById("helpEmptyState");
      if (emptyEl) emptyEl.hidden = true;
    }

    updateVisibleSections(activeSectionId);
  }

  function openHelp(targetSectionId) {
    hideBubble();
    if (!modalEl) buildModalDom();
    renderGuideContent();

    let resolved = targetSectionId || detectContextSection();
    const candidate = document.getElementById(resolved);
    if (!candidate || candidate.dataset.tierHidden === "true") {
      resolved = resolved.startsWith("sec-6-") ? "sec-6" : "sec-1";
    }

    lastTriggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    modalEl.hidden = false;
    selectSection(resolved);
    if (searchInputEl) {
      try {
        searchInputEl.focus({ preventScroll: true });
      } catch (_err) {
        searchInputEl.focus();
      }
    }
  }

  function closeHelp() {
    if (!modalEl || modalEl.hidden) return;
    modalEl.hidden = true;
    document.body.classList.remove("help-printing");
    if (lastTriggerEl && typeof lastTriggerEl.focus === "function" && lastTriggerEl.isConnected) {
      try {
        lastTriggerEl.focus({ preventScroll: true });
      } catch (_err) {
        lastTriggerEl.focus();
      }
    }
  }

  function printGuide() {
    if (!modalEl || modalEl.hidden) return;
    document.body.classList.add("help-printing");
    const cleanup = () => {
      document.body.classList.remove("help-printing");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    window.print();
    setTimeout(cleanup, 1500);
  }

  // ===== Gắn nút "? Hướng dẫn" lên thanh tiêu đề & màn hình chọn tuyến =====
  function mountHelpButtons() {
    const hdrActions = document.querySelector(".hdrActions");
    if (hdrActions && !document.getElementById("helpOpenBtn")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "helpOpenBtn";
      btn.className = "btn ghost help-open-btn";
      btn.setAttribute("aria-label", "Mở hướng dẫn sử dụng (F1)");
      btn.title = "Mở hướng dẫn sử dụng theo ngữ cảnh (phím tắt F1)";
      btn.innerHTML = '<span class="help-qmark" aria-hidden="true">?</span><span>Hướng dẫn</span>';
      btn.addEventListener("click", () => openHelp());
      hdrActions.appendChild(btn);
    }

    const wlcBar = document.querySelector("#headWelcome .wlc-theme-bar");
    if (wlcBar && !document.getElementById("wlcHelpOpenBtn")) {
      const wBtn = document.createElement("button");
      wBtn.type = "button";
      wBtn.id = "wlcHelpOpenBtn";
      wBtn.className = "wlc-help-btn";
      wBtn.setAttribute("aria-label", "Mở hướng dẫn sử dụng (F1)");
      wBtn.title = "Mở hướng dẫn sử dụng (phím tắt F1)";
      wBtn.innerHTML = '<span class="help-qmark" aria-hidden="true">?</span><span>Hướng dẫn</span>';
      wBtn.addEventListener("click", () => openHelp("sec-1"));
      wlcBar.insertBefore(wBtn, wlcBar.firstChild);
    }
  }

  // ===== Hệ thống chú thích ⓘ thống nhất =====
  function ensureBubble() {
    if (bubbleEl) return bubbleEl;
    bubbleEl = document.createElement("div");
    bubbleEl.id = "headHelpBubble";
    bubbleEl.className = "help-bubble";
    bubbleEl.setAttribute("role", "tooltip");
    bubbleEl.hidden = true;
    bubbleEl.innerHTML = `
      <div class="help-bubble-head">
        <span class="help-bubble-title" id="helpBubbleTitle"></span>
        <span class="help-bubble-badge" id="helpBubbleBadge" hidden></span>
      </div>
      <p class="help-bubble-text" id="helpBubbleText"></p>
      <div class="help-bubble-foot">
        <button type="button" class="help-bubble-link" id="helpBubbleLink">Xem hướng dẫn →</button>
      </div>`;
    document.body.appendChild(bubbleEl);

    bubbleEl.addEventListener("mouseenter", () => clearTimeout(bubbleHideTimer));
    bubbleEl.addEventListener("mouseleave", scheduleHideBubble);
    bubbleEl.addEventListener("focusin", () => clearTimeout(bubbleHideTimer));
    bubbleEl.addEventListener("focusout", (ev) => {
      if (!bubbleEl.contains(ev.relatedTarget) && ev.relatedTarget !== activeTipBtn) {
        scheduleHideBubble();
      }
    });
    document.getElementById("helpBubbleLink").addEventListener("click", () => {
      const sec = bubbleEl.dataset.section || detectContextSection();
      hideBubble();
      openHelp(sec);
    });
    return bubbleEl;
  }

  function positionBubble(anchor) {
    if (!bubbleEl || !anchor) return;
    const rect = anchor.getBoundingClientRect();
    const bRect = bubbleEl.getBoundingClientRect();
    const pad = 12;
    let top = rect.bottom + 8;
    if (top + bRect.height > window.innerHeight - pad && rect.top - bRect.height - 8 >= pad) {
      top = rect.top - bRect.height - 8;
    }
    let left = rect.left + rect.width / 2 - bRect.width / 2;
    left = Math.max(pad, Math.min(left, window.innerWidth - bRect.width - pad));
    bubbleEl.style.top = Math.round(top) + "px";
    bubbleEl.style.left = Math.round(left) + "px";
  }

  function showBubble(trigger) {
    clearTimeout(bubbleHideTimer);
    const tip = resolveTipForTrigger(trigger);
    if (!tip || !tip.text) return;

    const bub = ensureBubble();
    if (activeTipBtn && activeTipBtn !== trigger) {
      activeTipBtn.removeAttribute("aria-describedby");
      activeTipBtn.setAttribute("aria-expanded", "false");
    }
    activeTipBtn = trigger;
    trigger.setAttribute("aria-describedby", "headHelpBubble");
    trigger.setAttribute("aria-expanded", "true");

    const titleEl = document.getElementById("helpBubbleTitle");
    const badgeEl = document.getElementById("helpBubbleBadge");
    const textEl = document.getElementById("helpBubbleText");
    titleEl.textContent = tip.title || "Chú thích";
    textEl.textContent = tip.text;
    if (tip.badge) {
      badgeEl.textContent = tip.badge;
      badgeEl.classList.toggle("is-pii", /định danh|Mã BN/i.test(tip.badge) && !/^Không định danh/i.test(tip.badge));
      badgeEl.hidden = false;
    } else {
      badgeEl.hidden = true;
    }
    bub.dataset.section = tip.section || detectContextSection();
    bub.hidden = false;
    positionBubble(trigger);
  }

  function scheduleHideBubble() {
    clearTimeout(bubbleHideTimer);
    bubbleHideTimer = setTimeout(hideBubble, 180);
  }

  function hideBubble() {
    clearTimeout(bubbleHideTimer);
    if (bubbleEl) bubbleEl.hidden = true;
    if (activeTipBtn) {
      activeTipBtn.removeAttribute("aria-describedby");
      activeTipBtn.setAttribute("aria-expanded", "false");
      activeTipBtn = null;
    }
  }

  function resolveTipForTrigger(trigger) {
    const key = trigger.getAttribute("data-help-tip-key");
    const dict = window.HEADHelpTips || {};
    if (key && dict[key]) return dict[key];
    const inlineText = trigger.getAttribute("data-help-tip-text");
    if (inlineText) {
      return {
        title: trigger.getAttribute("data-help-tip-title") || "Giải thích chỉ số",
        text: inlineText,
        section: trigger.getAttribute("data-help-section") || detectContextSection(),
      };
    }
    return null;
  }

  function bindTipTrigger(span, key, meta) {
    span.classList.add("helpTipBtn");
    span.setAttribute("role", "button");
    span.setAttribute("tabindex", "0");
    span.setAttribute("aria-expanded", "false");
    if (key) span.setAttribute("data-help-tip-key", key);
    if (meta && meta.title) span.setAttribute("aria-label", "Chú thích: " + meta.title);
    else if (!span.getAttribute("aria-label")) span.setAttribute("aria-label", "Xem chú thích");

    if (span.dataset.helpBound === "1") return;
    span.dataset.helpBound = "1";

    span.addEventListener("mouseenter", () => showBubble(span));
    span.addEventListener("mouseleave", scheduleHideBubble);
    span.addEventListener("focus", () => showBubble(span));
    span.addEventListener("blur", (ev) => {
      if (!bubbleEl || !bubbleEl.contains(ev.relatedTarget)) scheduleHideBubble();
    });
    span.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (activeTipBtn === span && bubbleEl && !bubbleEl.hidden) hideBubble();
      else showBubble(span);
    });
    span.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        ev.stopPropagation();
        if (activeTipBtn === span && bubbleEl && !bubbleEl.hidden) {
          const link = document.getElementById("helpBubbleLink");
          if (link) link.focus();
        } else {
          showBubble(span);
        }
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        hideBubble();
      }
    });
  }

  function createTipSpan(key, meta, extraClass, keepLiteralChar = false) {
    const span = document.createElement("span");
    if (keepLiteralChar) {
      span.textContent = "ⓘ";
      span.classList.add("helpTipBtn--has-text");
    }
    if (extraClass) span.classList.add(extraClass);
    bindTipTrigger(span, key, meta);
    return span;
  }

  function upgradeExistingInfoChar(container, key, meta) {
    if (!container || container.querySelector(`[data-help-tip-key="${CSS.escape(key)}"]`)) return true;
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const idx = node.nodeValue.indexOf("ⓘ");
      if (idx >= 0) {
        const before = node.nodeValue.slice(0, idx);
        const after = node.nodeValue.slice(idx + 1);
        const frag = document.createDocumentFragment();
        if (before) frag.appendChild(document.createTextNode(before));
        frag.appendChild(createTipSpan(key, meta, null, true));
        if (after) frag.appendChild(document.createTextNode(after));
        node.parentNode.replaceChild(frag, node);
        container.removeAttribute("title");
        return true;
      }
    }
    return false;
  }

  function attachTipForEntry(key, meta) {
    const target =
      key.startsWith("[") || key.startsWith("#") || key.startsWith(".")
        ? document.querySelector(key)
        : document.getElementById(key);
    if (!target) return;

    const existing = document.querySelector(`.helpTipBtn[data-help-tip-key="${CSS.escape(key)}"]`);
    if (existing) {
      if (meta.placement === "after" || meta.placement === "before") {
        existing.hidden = Boolean(target.hidden);
      }
      return;
    }

    const placement = meta.placement || "after";
    if (placement === "after") {
      const tip = createTipSpan(key, meta, "helpTipBtn--after");
      tip.hidden = Boolean(target.hidden);
      target.insertAdjacentElement("afterend", tip);
      return;
    }

    if (placement === "before") {
      const tip = createTipSpan(key, meta, "helpTipBtn--after");
      tip.hidden = Boolean(target.hidden);
      target.insertAdjacentElement("beforebegin", tip);
      return;
    }

    if (placement === "kpi-corner") {
      const card = target.closest(".kpi, .metric");
      if (!card) return;
      card.classList.add("help-has-corner");
      const tip = createTipSpan(key, meta, "helpTipBtn--corner");
      card.appendChild(tip);
      return;
    }

    if (placement === "kpi-existing") {
      const card = target.closest(".kpi, .metric");
      const kEl = card ? card.querySelector(".k") : null;
      if (kEl && upgradeExistingInfoChar(kEl, key, meta)) return;
      if (card) {
        card.classList.add("help-has-corner");
        card.appendChild(createTipSpan(key, meta, "helpTipBtn--corner"));
      }
      return;
    }

    if (placement === "label-existing") {
      const lbl =
        (target.id && document.querySelector(`label[for="${CSS.escape(target.id)}"]`)) ||
        target.closest("label");
      if (lbl && upgradeExistingInfoChar(lbl, key, meta)) return;
      if (lbl) lbl.appendChild(createTipSpan(key, meta));
      return;
    }

    if (placement === "label") {
      let lbl = null;
      if (target.id) lbl = document.querySelector(`label[for="${CSS.escape(target.id)}"]`);
      if (!lbl) lbl = target.closest("label");
      if (!lbl) {
        const wrap = target.closest(".fItem, .tt05-f, .phcrField");
        if (wrap) lbl = wrap.querySelector(":scope > label, :scope > .tt05-lbl");
      }
      if (lbl) {
        if (lbl.tagName === "LABEL" && lbl.contains(target)) {
          const span = lbl.querySelector(":scope > span");
          if (span) span.appendChild(createTipSpan(key, meta));
          else lbl.insertBefore(createTipSpan(key, meta), target);
        } else {
          lbl.appendChild(createTipSpan(key, meta));
        }
      } else {
        target.insertAdjacentElement("afterend", createTipSpan(key, meta, "helpTipBtn--after"));
      }
      return;
    }

    if (placement === "period-label") {
      const wrap = target.parentElement;
      const lbl = wrap ? wrap.querySelector(":scope > .fLabel") : null;
      if (lbl) lbl.appendChild(createTipSpan(key, meta));
      return;
    }

    if (placement === "card-heading") {
      const card = target.matches("section, .card, .tt05-card, .lk-card")
        ? target
        : target.closest(".card, .tt05-card, .lk-card, section");
      if (!card) return;
      const heading = card.querySelector(".mapHead h2, :scope > h3, :scope > h2, .hmed-card-head h3");
      if (heading) heading.appendChild(createTipSpan(key, meta));
    }
  }

  function upgradeLegacyTipSpans() {
    document.querySelectorAll("span.tipI[title]").forEach((span) => {
      const title = span.getAttribute("title");
      if (!title) return;
      span.setAttribute("data-help-tip-text", title);
      const sec = span.closest("#view-problem") ? "sec-6-problem" : "sec-6-quality";
      span.setAttribute("data-help-section", sec);
      const cardLabel = span.closest(".qLabel, td, th");
      if (cardLabel) {
        const cleanTitle = (cardLabel.textContent || "").replace(/ⓘ/g, "").replace(/\s+/g, " ").trim();
        if (cleanTitle) span.setAttribute("data-help-tip-title", cleanTitle);
      }
      span.removeAttribute("title");
      span.classList.add("helpTipBtn--has-text");
      bindTipTrigger(span, null, { title: span.getAttribute("data-help-tip-title") || "Giải thích chỉ số" });
    });
  }

  function attachAllTips() {
    const dict = window.HEADHelpTips || {};
    for (const [key, meta] of Object.entries(dict)) {
      attachTipForEntry(key, meta);
    }
    upgradeLegacyTipSpans();
  }

  function scheduleSyncTips() {
    if (observerTimer) return;
    observerTimer = window.setTimeout(() => {
      observerTimer = 0;
      mountHelpButtons();
      attachAllTips();
    }, 60);
  }

  function init() {
    mountHelpButtons();
    buildModalDom();
    attachAllTips();

    window.addEventListener("keydown", (ev) => {
      if (ev.key === "F1") {
        ev.preventDefault();
        if (modalEl && !modalEl.hidden) closeHelp();
        else openHelp();
      } else if (ev.key === "Escape") {
        if (bubbleEl && !bubbleEl.hidden) {
          hideBubble();
        } else if (modalEl && !modalEl.hidden) {
          closeHelp();
        }
      }
    });

    document.addEventListener("click", (ev) => {
      if (!bubbleEl || bubbleEl.hidden) return;
      if (bubbleEl.contains(ev.target)) return;
      if (activeTipBtn && activeTipBtn.contains(ev.target)) return;
      hideBubble();
    });

    window.addEventListener("scroll", () => {
      if (activeTipBtn && bubbleEl && !bubbleEl.hidden) positionBubble(activeTipBtn);
    }, true);
    window.addEventListener("resize", () => {
      if (activeTipBtn && bubbleEl && !bubbleEl.hidden) positionBubble(activeTipBtn);
    });

    document.addEventListener("head:tier-selected", () => {
      applyTierFilterToGuide();
      if (modalEl && !modalEl.hidden) renderGuideContent();
      scheduleSyncTips();
    });

    document.addEventListener("head:hiv-ready", scheduleSyncTips);
    document.addEventListener("head:data-changed", scheduleSyncTips);

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (
          m.target instanceof Element &&
          (m.target.closest("#headHelpModal") || m.target.closest("#headHelpBubble"))
        ) {
          continue;
        }
        scheduleSyncTips();
        break;
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden"],
    });

    window.HEADHelp = Object.freeze({
      open: openHelp,
      close: closeHelp,
      selectSection,
      attachAllTips,
      getActiveSection: () => activeSectionId,
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
