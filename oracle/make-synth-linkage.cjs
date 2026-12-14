"use strict";

// Sinh dữ liệu giả (hoàn toàn hư cấu) cho oracle ghép nối HIV INFO – HMED và Sổ A6 (thiết kế mục 8.1, bước G1).
//   - HMED: năm tệp hợp lệ của make-synth-hmed.cjs (cùng seed, giữ nguyên từng byte) và một tệp riêng cho các ca ghép đặc
//     biệt: cầu nối qua Sổ A6, hồ sơ có hai giấy tờ khớp hai bệnh nhân HMED, hai bệnh nhân HMED cùng họ tên, năm sinh, giới,
//     ngày XNKĐ.
//   - HIV INFO: một tệp, người lấy từ mô hình HMED, mỗi người ghép theo một tầng định sẵn (CCCD/CMND, ngày XNKĐ, BHYT,
//     địa chỉ thường trú, địa chỉ hiện tại) hoặc lệch họ tên để không ghép được; thêm người chỉ có ở HIV INFO; cặp hồ sơ
//     cùng địa chỉ (khớp nhiều); trạng thái sống còn và điều trị lệch hoặc khớp với HMED; ngày tử vong không hợp lệ, trước
//     ngày XNKĐ, không có ngày; ARV trước XNKĐ; tải lượng virus; ngày kết thúc điều trị ARV; bản sao trùng, ca phụ.
//   - Sổ A6: tệp theo mẫu sổ (dòng tiêu đề sau các dòng ghi chú, dòng đánh số cột, dòng "Cộng", số giấy tờ ghi dạng số mất
//     số 0 đầu, đơn vị nhập "Việt Nam/Tỉnh/Xã/"), tệp gọn (cột Nam, Nữ đánh dấu, địa chỉ "xã/tỉnh", sheet hướng dẫn đứng
//     trước), tệp hệ ngày 1904 có bản ghi trùng tệp đầu (gộp), tệp lỗi không có tiêu đề. Ca tử vong ở cả ba nguồn, chỉ HIV
//     INFO, chỉ HMED, chỉ A6, A6 khi HMED còn điều trị, A6 sau ngày chốt, hai dòng A6 cho cùng một người, dòng thiếu năm sinh
//     hoặc giới; nguyên nhân và mã VN (ICD) phủ các nhánh ánh xạ nguyên nhân tử vong.
// Cùng seed cho cùng tệp.
//
//   node oracle/make-synth-linkage.cjs [--seed 20261214] [--out oracle/out/linkage]
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const { XLSX } = require("./lib/read-table.cjs");
const H = require("./make-synth-hmed.cjs");
const { HEADERS } = require("./make-synth-hivinfo.cjs");

const HMED_SEED = 20261213;
const { addDays, utc, DAY } = H;

function parseArgs(argv) {
  const args = { seed: 20261214, out: path.join(__dirname, "out", "linkage") };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--seed") args.seed = Number(argv[++i]);
    else if (argv[i] === "--out") args.out = argv[++i];
  }
  return args;
}

// Cột HIV INFO: như make-synth-hivinfo, thêm xã thường trú, cơ sở điều trị, ngày kết thúc điều trị ARV và tải lượng virus.
const HIV_HEADERS = [...HEADERS];
HIV_HEADERS.splice(HIV_HEADERS.indexOf("Tỉnh/TP thường trú") + 1, 0, "Phường/Xã thường trú");
HIV_HEADERS.push("Cơ sở điều trị hiện tại", "Ngày kết thúc điều trị ARV", "TLVR gần nhất", "Ngày XN TLVR");

// Nhãn đối tượng kiểu HIV INFO cho nhãn kiểu HMED (cùng nhóm sau khi quy về danh mục).
const RISK_HIV = {
  "Tình dục khác giới": "Tình dục khác giới", MSM: "Nam có quan hệ tình dục đồng giới (MSM)",
  "Nam có quan hệ tình dục đồng giới": "MSM", "Người nghiện chích ma túy": "Người nghiện chích ma túy (NCMT)",
  "NCMT; MSM": "NCMT|MSM", "Bạn tình/vợ chồng người nhiễm HIV": "Vợ/chồng người nhiễm HIV", "Phụ nữ bán dâm": "Người bán dâm",
  "Phụ nữ mang thai": "Phụ nữ mang thai", "Con của người nhiễm HIV": "Con của người nhiễm HIV", "Bệnh nhân lao": "Bệnh nhân lao",
  "Phạm nhân": "Trại viên", Khác: "Khác", "Không rõ": "Không rõ",
};
const OTHER_RISKS = ["Người mua dâm", "Người cho máu", "Người mắc STI", "Khám tuyển NVQS", "Tình dục khác giới", "MSM"];
const DEATH_CAUSES_HIV = ["01 - Tử vong do AIDS", "02 - Tử vong do quá liều ma túy", "05 - Tai nạn", "", "Không rõ", "Mã 7 - Khác", "0"];
const VL_HIV = ["Không phát hiện", "<50", "< 200 copies/ml", "1.250", "999", "1000", "<1000", "35.000 copies/ml", "KPH", "≤ 20", "<= 40", "Undetectable", ""];

// Cặp (nguyên nhân chính, mã VN) của Sổ A6 phủ các nhánh ánh xạ: theo nhóm mã VN, theo ICD, theo nội dung, mâu thuẫn.
const A6_CAUSES = [
  ["Lao", "2. Lao (A15-A19)"], ["Bệnh liên quan HIV", "3. Bệnh do HIV (B20-B24)"], ["Viêm phổi", "45. Viêm phổi (J12-J18)"],
  ["Tự tử", "76. Cố ý tự hại (X60-X84)"], ["", "51. Suy thận (N17-N19)"], ["Tai nạn giao thông", "70. Tai nạn giao thông (V01-V89)"],
  ["Sốc do quá liều ma túy", "77. Ngộ độc (X40-X49)"], ["Già yếu", "79. Suy yếu do tuổi già (R54)"],
  ["Đột quỵ", "40. Bệnh mạch máu não (I60-I69)"], ["Không rõ", "99. Không xác định (R99)"], ["Ung thư gan", "20. U ác gan (C22)"],
  ["AIDS", "B20"], ["Zona", "B02"], ["Hạch toàn thân", "R59.1"], ["Sút cân > 10%", ""], ["Tiêu chảy kéo dài", "A09"],
  ["Ho kéo dài > 1 tháng", ""], ["Hay sốt về buổi chiều tối", ""], ["Khác", "Y87.0"], ["Bệnh khác", "I21; J18"], ["", "A15-B24"],
  ["Lao", "B20"], ["", ""], ["Tử vong do lao", "A16.2"], ["Quá liều heroin", "X42"], ["Bệnh lý khác", "K74"],
  ["Ngã", "W19"], ["Đuối nước", "W74"], ["Nhồi máu cơ tim", "I21"], ["Sốc ma túy", "Y12"],
];
const DEATH_PLACES = ["Tại nhà", "Bệnh viện", "Trên đường đến cơ sở y tế", "Khác", ""];

const iso = (d) => d.toISOString().slice(0, 10);
const dmyUtc = (d, sep = "/") => `${String(d.getUTCDate()).padStart(2, "0")}${sep}${String(d.getUTCMonth() + 1).padStart(2, "0")}${sep}${d.getUTCFullYear()}`;
const SERIAL_1900 = (d) => Math.round((d.getTime() - Date.UTC(1899, 11, 30)) / DAY);
const SERIAL_1904 = (d) => Math.round((d.getTime() - Date.UTC(1904, 0, 1)) / DAY);

// Ô ngày của HIV INFO: chuỗi dd/mm/yyyy, ô Date của Excel (giờ địa phương), số serial, d/m/yy.
function hivDate(g) {
  return (d) => {
    if (!d) return "";
    const x = g.rand();
    if (x < 0.6) return dmyUtc(d);
    if (x < 0.85) return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    if (x < 0.95) return SERIAL_1900(d);
    return `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${String(d.getUTCFullYear()).slice(2)}`;
  };
}

const stripPrefix = (name) => name.replace(/^(Phường|Xã|Thị trấn|Đặc khu) /, "");
const noMarks = (name) => name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
const cccdFor = (g, p) => H.ID_CODE[p.home] + ((p.birthYear >= 2000 ? 2 : 0) + (p.sex === "Nữ" ? 1 : 0)) + String(p.birthYear).slice(2) + g.digits(6);
const validCccd = (p) => /^\d{12}$/.test(p.id) && p.id.slice(0, 3) === H.ID_CODE[p.home] &&
  Number(p.id[3]) === (p.birthYear >= 2000 ? 2 : 0) + (p.sex === "Nữ" ? 1 : 0) && p.id.slice(4, 6) === String(p.birthYear).slice(2);
const validBhyt = (p) => /^[A-Z]{2}\d[0-9A-Z]+$/.test(p.bhyt);

// Đợt cuối của một người trên mọi cơ sở: trạng thái HMED dự kiến (để đặt trạng thái HIV INFO và Sổ A6 tương ứng).
function finalEpisode(stints) {
  let best = null;
  for (const st of stints) for (const ep of st.episodes) {
    if (!ep.start) continue;
    if (!best || ep.start > best.ep.start) best = { st, ep };
  }
  if (!best) return { kind: "none" };
  const { ep } = best;
  const reason = (ep.reason || "").toLowerCase();
  const kind = ep.end && /tử vong|đã chết/.test(reason) ? "dead" : ep.end && /chuyển đi/.test(reason) ? "out"
    : ep.end && /bỏ trị|mất dấu/.test(reason) ? "lost" : ep.end ? "stopped" : "active";
  return { kind, ep, st: best.st };
}

function makeLinkage(seed) {
  const { files: hmedAll, cohort } = H.makeCohortFiles(HMED_SEED);
  const hmedFiles = hmedAll.filter((f) => f.name.startsWith("HMED_"));
  const g = H.makeGenerator(seed);
  const date = hivDate(g);
  const exportHcm = cohort.exportOf.HCM;

  // Người trong mô hình HMED, theo thứ tự xuất hiện; các đợt tại mọi cơ sở của cùng người.
  const persons = [];
  const stintsOf = new Map();
  for (const account of Object.keys(cohort.stints)) {
    for (const st of cohort.stints[account]) {
      if (!stintsOf.has(st.person)) {
        stintsOf.set(st.person, []);
        persons.push(st.person);
      }
      stintsOf.get(st.person).push(st);
    }
  }

  // ---------- Tệp HMED riêng cho các ca ghép đặc biệt ----------
  const state = { seq: 90000 };
  const extra = [];
  const special = { bridge: [], component: [], twins: [] };
  const activeEpisode = (start) => H.makeEpisode(g, { start, exportDate: exportHcm, patientType: "Bệnh nhân mới", outcome: "active" });
  const facility = () => g.pick(["PKNT Giả định HCM-1", "PKNT Giả định HCM-2", "PKNT Giả định HCM-3"]);
  // Cầu nối: HMED không có giấy tờ, khác ngày XNKĐ và địa chỉ với HIV INFO; Sổ A6 khớp HIV INFO theo CCCD và HMED theo địa chỉ.
  for (let i = 0; i < 4; i++) {
    const p = H.makePerson(g);
    p.id = "";
    p.bhyt = "";
    p.perm = { province: p.home, commune: g.pick(H.COMMUNES.get(p.home)), detail: "" };
    p.cur = { province: "", commune: "", detail: "" };
    const st = H.newStint(g, state, p, "HCM", facility());
    const start = addDays(exportHcm, -g.int(400, 1500));
    const dead = i % 2 === 0;
    const ep = H.makeEpisode(g, { start, exportDate: exportHcm, patientType: "Bệnh nhân mới", end: dead ? addDays(exportHcm, -g.int(20, 200)) : null, reason: dead ? "Tử vong" : null, outcome: dead ? "ended" : "active" });
    ep.firstArv = start;
    st.episodes.push(ep);
    H.fillClinical(g, st, exportHcm);
    extra.push(st);
    special.bridge.push({ p, st, hivId: cccdFor(g, p), dead });
  }
  // Một hồ sơ HIV INFO có CCCD và CMND, mỗi số khớp một bệnh nhân HMED khác nhau (cùng họ tên, năm sinh, giới).
  for (let i = 0; i < 2; i++) {
    const a = H.makePerson(g);
    a.id = cccdFor(g, a);
    a.bhyt = "";
    const b = { ...a, id: g.digits(9), dx: addDays(a.dx, -300 - g.int(0, 200)), perm: { province: "", commune: "", detail: "" } };
    for (const person of [a, b]) {
      const st = H.newStint(g, state, person, "HCM", facility());
      st.episodes.push(activeEpisode(addDays(exportHcm, -g.int(200, 900))));
      extra.push(st);
    }
    special.component.push({ a, b });
  }
  // Hai bệnh nhân HMED cùng họ tên, năm sinh, giới, ngày XNKĐ, không giấy tờ, khác địa chỉ: HIV INFO khớp nhiều ở tầng 2.
  for (let i = 0; i < 2; i++) {
    const p = H.makePerson(g);
    p.id = "";
    p.bhyt = "";
    const twin = { ...p, perm: { province: p.home, commune: g.pick(H.COMMUNES.get(p.home)), detail: "" }, cur: { province: "", commune: "", detail: "" } };
    for (const person of [p, twin]) {
      const st = H.newStint(g, state, person, "HCM", facility());
      st.episodes.push(activeEpisode(addDays(exportHcm, -g.int(200, 900))));
      extra.push(st);
    }
    special.twins.push(p);
  }
  hmedFiles.push({
    name: "HMED_HoChiMinh_GhepNoi_T11.xlsx",
    wb: H.buildWorkbook(g, extra, { names: H.STANDARD, address: "flat", personEpisode: false, exportDate: exportHcm }),
  });

  // ---------- HIV INFO ----------
  const rows = [];
  const truth = [];
  let code = 0;
  const nextCode = () => `GIA-GN-${String(++code).padStart(6, "0")}`;
  const nameVariant = (name) => {
    const x = g.rand();
    if (x < 0.75) return name;
    if (x < 0.85) return name.toUpperCase();
    if (x < 0.93) return noMarks(name);
    return "  " + name.replace(/ /g, "  ") + " ";
  };
  const communeVariant = (c) => (c && g.chance(0.3) ? stripPrefix(c) : c);
  const provinceVariant = (p) => (p && g.chance(0.15) ? p.replace(/^(Thành phố|Tỉnh) /, "") : p);
  const otherCommune = (province, not) => {
    const list = (H.COMMUNES.get(province) || []).filter((c) => c !== not);
    return list.length ? g.pick(list) : "";
  };

  function baseRow(p) {
    const cur = p.cur.province ? p.cur : p.perm;
    return {
      "Mã bệnh nhân": nextCode(),
      "Họ và tên": nameVariant(p.name),
      "Giới tính": p.sex,
      "Năm sinh": g.chance(0.03) ? "" : p.birthYear,
      "Số CCCD": "",
      "Số CMND": "",
      "Số thẻ BHYT": "",
      "Tỉnh/TP hiện tại": cur.province || p.home,
      "Xã/Phường hiện tại": cur.commune || "",
      "Hiện trạng cư trú theo Tỉnh hiện tại": "Có thực tế tại địa phương",
      "Tỉnh/TP thường trú": p.perm.province,
      "Phường/Xã thường trú": p.perm.commune,
      "Hiện trạng cư trú theo Tỉnh thường trú": "Có thực tế tại địa phương",
      // Vài người HMED "nghi trùng" của make-synth-hmed có ngày XNKĐ sau ngày xuất tệp: lùi lại hai năm.
      "Ngày XN khẳng định đầu tiên": date(p.dx > utc("2026-11-28") ? addDays(p.dx, -730) : p.dx),
      "Cơ sở khẳng định đầu tiên": p.dxFacility || "Phòng xét nghiệm khẳng định giả định 1",
      "Đối tượng": "",
      "Đường lây": "",
      "Dân tộc": "Kinh",
      "Trạng thái người nhiễm": "Còn sống",
      "Ngày tử vong": "",
      "Nguyên nhân tử vong": "",
      "Ngày điều trị ARV lần đầu": "",
      "Trạng thái điều trị hiện tại": "",
      "Tình trạng AIDS": "Không",
      "Ngày chẩn đoán AIDS": "",
      "Kết quả XN bằng sinh phẩm nhanh": "",
      "Kết luận chẩn đoán nhiễm mới": "",
      "Ngày chuyển giám sát ca bệnh": "",
      "Nghi trùng": "",
      "Phân loại ca (Ca chính/phụ)": "Ca chính",
      "Cơ sở điều trị hiện tại": "",
      "Ngày kết thúc điều trị ARV": "",
      "TLVR gần nhất": "",
      "Ngày XN TLVR": "",
    };
  }

  // Khóa ghép theo tầng: chỉ giữ đúng một khóa chung với HMED (các khóa khác lệch đi).
  // Ngày lệch đi `days` ngày, không vượt quá ngày xuất tệp (ngày XNKĐ không ở tương lai).
  const LATEST = utc("2026-11-20");
  const shifted = (d, days) => {
    const later = addDays(d, days);
    return g.chance(0.5) && later <= LATEST ? later : addDays(d, -days);
  };

  function applyTier(row, p, tier) {
    const shiftDx = () => { row["Ngày XN khẳng định đầu tiên"] = date(shifted(p.dx, g.int(20, 400))); };
    const otherPerm = () => {
      row["Phường/Xã thường trú"] = otherCommune(p.perm.province || p.home, p.perm.commune);
      row["Tỉnh/TP thường trú"] = p.perm.province || p.home;
    };
    const otherCur = () => {
      row["Tỉnh/TP hiện tại"] = row["Tỉnh/TP thường trú"] || p.home;
      row["Xã/Phường hiện tại"] = otherCommune(row["Tỉnh/TP hiện tại"], p.cur.commune);
    };
    if (tier === "id") {
      if (/^\d{12}$/.test(p.id)) row["Số CCCD"] = p.id;
      else row["Số CMND"] = p.id;
      if (row["Số CCCD"] && g.chance(0.25)) row["Số CMND"] = g.digits(9);
      if (g.chance(0.3)) shiftDx();
      if (validBhyt(p) && g.chance(0.5)) row["Số thẻ BHYT"] = p.bhyt;
    } else if (tier === "dx") {
      if (g.chance(0.3)) row["Số CCCD"] = g.pick(["079" + g.digits(9), "12345", "000000000000"]);
      if (validBhyt(p) && g.chance(0.3)) row["Số thẻ BHYT"] = "GD4" + g.digits(12);
    } else if (tier === "bhyt") {
      row["Số thẻ BHYT"] = g.chance(0.2) ? p.bhyt.toLowerCase().replace(/(\w{3})/, "$1 ") : p.bhyt;
      shiftDx();
    } else if (tier === "perm") {
      shiftDx();
      row["Tỉnh/TP thường trú"] = provinceVariant(p.perm.province);
      row["Phường/Xã thường trú"] = communeVariant(p.perm.commune);
      otherCur();
    } else if (tier === "cur") {
      shiftDx();
      otherPerm();
      row["Tỉnh/TP hiện tại"] = provinceVariant(p.cur.province);
      row["Xã/Phường hiện tại"] = communeVariant(p.cur.commune);
    } else if (tier === "none") {
      row["Họ và tên"] = p.name.replace(/\S+$/, (w) => (w === "An" ? "Bình" : "An"));
      if (validCccd(p)) row["Số CCCD"] = p.id;
    }
  }

  function chooseTier(p) {
    const options = [];
    if (validCccd(p) || /^\d{9}$/.test(p.id)) options.push(["id", 46]);
    if (p.dx) options.push(["dx", 14]);
    if (validBhyt(p)) options.push(["bhyt", 10]);
    if (p.perm.province && p.perm.commune) options.push(["perm", 10]);
    if (p.cur.province && p.cur.commune) options.push(["cur", 8]);
    options.push(["none", 5]);
    return g.weighted(options);
  }

  // Trạng thái sống còn, điều trị của HIV INFO theo đợt cuối của HMED (khớp hoặc lệch có chủ đích).
  function applyStatus(row, p, fin) {
    const dxIso = iso(p.dx);
    let dead = null;
    if (fin.kind === "dead") {
      const x = g.rand();
      if (x < 0.45) dead = { date: fin.ep.end };
      else if (x < 0.6) dead = { date: addDays(fin.ep.end, g.pick([-1, 1]) * g.int(3, 40)) };
      else if (x < 0.85) dead = null;
      else if (x < 0.95) dead = { date: null };
      else dead = { date: "invalid" };
    } else if (g.chance(fin.kind === "active" ? 0.08 : 0.05)) {
      dead = { date: g.chance(0.85) ? addDays(fin.ep ? fin.ep.start : p.dx, g.int(60, 900)) : addDays(p.dx, -g.int(10, 300)) };
    }
    if (dead && dead.date instanceof Date && dead.date > utc("2026-11-30")) dead.date = utc("2026-11-30");
    if (dead) {
      row["Trạng thái người nhiễm"] = "Tử vong";
      row["Ngày tử vong"] = dead.date === "invalid" ? g.pick(["30/02/2025", "31/04/2024"]) : date(dead.date);
      row["Nguyên nhân tử vong"] = g.pick(DEATH_CAUSES_HIV);
      row["Trạng thái điều trị hiện tại"] = g.chance(0.85) ? "Tử vong" : "Đang điều trị";
    } else {
      row["Trạng thái người nhiễm"] = g.chance(0.05) ? "Mất dấu" : "Còn sống";
      const byKind = {
        active: ["Đang điều trị", "Đang điều trị", "Đang dùng ARV", "Chuyển đến"],
        out: ["Chuyển đi", "Đang điều trị"], lost: ["Bỏ trị", "Mất dấu", "Đang điều trị"], stopped: ["Ngừng điều trị", "Tạm ngừng"],
        none: ["Chưa điều trị", "Đang điều trị", ""], dead: ["Đang điều trị", "Chuyển đến"],
      };
      row["Trạng thái điều trị hiện tại"] = g.chance(0.12) ? g.pick(["Đang điều trị", "Chưa điều trị", "Không điều trị", "Bỏ trị", ""]) : g.pick(byKind[fin.kind]);
    }
    const firstArv = fin.ep ? fin.ep.firstArv || fin.ep.start : null;
    if (firstArv && g.chance(0.9)) row["Ngày điều trị ARV lần đầu"] = date(firstArv);
    else if (g.chance(0.3)) row["Ngày điều trị ARV lần đầu"] = date(addDays(p.dx, g.int(0, 300)));
    if (g.chance(0.04)) row["Ngày điều trị ARV lần đầu"] = date(addDays(p.dx, -g.int(5, 200)));
    if (/Bỏ trị|Chuyển đi|Ngừng|Tạm ngừng/.test(row["Trạng thái điều trị hiện tại"]) && g.chance(0.5)) {
      row["Ngày kết thúc điều trị ARV"] = date(fin.ep && fin.ep.end ? fin.ep.end : addDays(exportHcm, -g.int(30, 700)));
    } else if (g.chance(0.03)) {
      row["Ngày kết thúc điều trị ARV"] = date(addDays(exportHcm, g.int(10, 90)));
    }
    if (g.chance(0.45)) {
      row["TLVR gần nhất"] = g.pick(VL_HIV);
      row["Ngày XN TLVR"] = g.chance(0.9) ? date(addDays(exportHcm, -g.int(0, 700))) : "";
    }
    row["Cơ sở điều trị hiện tại"] = fin.st ? fin.st.facility : "";
    return { dead: Boolean(dead), deathDate: dead && dead.date instanceof Date ? dead.date : null, dxIso };
  }

  const riskFor = (p) => {
    const x = g.rand();
    if (x < 0.55) return p.risk;
    if (x < 0.85) return RISK_HIV[p.risk] ?? p.risk;
    return g.pick(OTHER_RISKS);
  };

  // 1. Người có ở HMED: phần lớn có ở HIV INFO (mỗi người một tầng ghép), phần còn lại chỉ có ở HMED.
  for (const p of persons) {
    if (g.chance(0.15)) {
      truth.push({ kind: "hmedOnly", person: p });
      continue;
    }
    const fin = finalEpisode(stintsOf.get(p));
    const row = baseRow(p);
    const tier = chooseTier(p);
    applyTier(row, p, tier);
    row["Đối tượng"] = riskFor(p);
    const life = applyStatus(row, p, fin);
    rows.push(row);
    truth.push({ kind: "linked", tier, person: p, fin, life, row });
  }

  // 2. Ca ghép đặc biệt của tệp HMED riêng.
  for (const b of special.bridge) {
    const row = baseRow(b.p);
    row["Số CCCD"] = b.hivId;
    row["Ngày XN khẳng định đầu tiên"] = date(shifted(b.p.dx, 365));
    row["Tỉnh/TP thường trú"] = b.p.home;
    row["Phường/Xã thường trú"] = otherCommune(b.p.home, b.p.perm.commune);
    row["Tỉnh/TP hiện tại"] = b.p.home;
    row["Xã/Phường hiện tại"] = row["Phường/Xã thường trú"];
    row["Đối tượng"] = riskFor(b.p);
    row["Trạng thái điều trị hiện tại"] = "Đang điều trị";
    rows.push(row);
    truth.push({ kind: "bridge", row, ...b });
  }
  for (const { a, b } of special.component) {
    const row = baseRow(a);
    row["Số CCCD"] = a.id;
    row["Số CMND"] = b.id;
    row["Trạng thái điều trị hiện tại"] = "Đang điều trị";
    rows.push(row);
  }
  for (const p of special.twins) {
    const row = baseRow(p);
    row["Tỉnh/TP thường trú"] = p.home;
    row["Phường/Xã thường trú"] = "";
    row["Xã/Phường hiện tại"] = "";
    rows.push(row);
  }

  // 3. Cặp hồ sơ HIV INFO cùng họ tên, năm sinh, giới, địa chỉ thường trú, khác ngày XNKĐ, không giấy tờ: khớp nhiều ở tầng 4.
  const permLinked = truth.filter((t) => t.kind === "linked" && t.tier === "perm").slice(0, 4);
  for (const t of permLinked) {
    const twin = { ...t.row, "Mã bệnh nhân": nextCode(), "Ngày XN khẳng định đầu tiên": date(shifted(t.person.dx, 700)), "Số CCCD": "", "Số CMND": "", "Số thẻ BHYT": "" };
    rows.push(twin);
  }

  // 4. Người chỉ có ở HIV INFO.
  const hivOnly = [];
  for (let i = 0; i < 360; i++) {
    const p = H.makePerson(g);
    const row = baseRow(p);
    if (validCccd(p)) row["Số CCCD"] = p.id;
    else if (/^\d{9}$/.test(p.id)) row["Số CMND"] = p.id;
    if (validBhyt(p) && g.chance(0.5)) row["Số thẻ BHYT"] = p.bhyt;
    row["Đối tượng"] = riskFor(p);
    if (g.chance(0.03)) row["Giới tính"] = "";
    const kind = g.weighted([["active", 50], ["lost", 8], ["out", 5], ["stopped", 4], ["none", 18], ["dead", 15]]);
    const start = addDays(p.dx, g.int(0, 400));
    const fin = kind === "none" ? { kind } : { kind: kind === "dead" ? "active" : kind, ep: { start, firstArv: start, end: kind === "active" ? null : addDays(start, g.int(100, 1500)) } };
    if (fin.ep && fin.ep.end && fin.ep.end > utc("2026-11-25")) fin.ep.end = utc("2026-11-25");
    const life = applyStatus(row, p, fin);
    if (kind === "dead" && !life.dead) {
      row["Trạng thái người nhiễm"] = "Tử vong";
      const d = addDays(start, g.int(30, 2000));
      row["Ngày tử vong"] = date(d > utc("2026-11-30") ? utc("2026-11-30") : d);
      row["Nguyên nhân tử vong"] = g.pick(DEATH_CAUSES_HIV);
      life.dead = true;
      life.deathDate = d > utc("2026-11-30") ? utc("2026-11-30") : d;
    }
    // Ngày XNKĐ gần ngày chốt (ngoài quần thể ở ngày chốt sớm hơn).
    if (g.chance(0.04)) row["Ngày XN khẳng định đầu tiên"] = date(utc("2026-0" + g.int(1, 9) + "-1" + g.int(0, 9)));
    rows.push(row);
    hivOnly.push({ person: p, life, row });
  }

  // 5. Bản sao trùng CCCD (gộp trùng của HEAD 1.0), ca phụ.
  for (let k = 0; k < 6; k++) {
    const src = rows[g.int(0, rows.length - 1)];
    if (src["Số CCCD"]) rows.push({ ...src, "Mã bệnh nhân": nextCode(), "Dân tộc": "" });
  }
  for (let k = 0; k < 3; k++) rows.push({ ...rows[g.int(0, rows.length - 1)], "Mã bệnh nhân": nextCode(), "Phân loại ca (Ca chính/phụ)": "Ca phụ" });

  // ---------- Sổ A6 ----------
  const a6 = [];
  const birthDateOf = (p) => new Date(Date.UTC(p.birthYear, g.int(0, 11), g.int(1, 28)));
  const unitOf = (area) => "Việt Nam/" + (area.province || "") + "/" + (area.commune || "") + "/";
  const a6Entry = (p, deathDate, extraFields = {}) => {
    const [cause, icd] = g.pick(A6_CAUSES);
    const area = p.cur.province && p.cur.commune && g.chance(0.4) ? p.cur : p.perm;
    return {
      name: p.name, sex: p.sex, birth: birthDateOf(p), year: p.birthYear, document: "", area, deathDate,
      place: g.pick(DEATH_PLACES), cause, icd, paper: g.pick(["Có", "Không", "x", ""]),
      bhyt: validBhyt(p) && g.chance(0.3) ? p.bhyt : "", dx: g.chance(0.3) ? p.dx : null, perm: p.perm, ...extraFields,
    };
  };
  const idOf = (p) => (validCccd(p) || /^\d{9}$/.test(p.id) ? p.id : "");
  // Ca có ở HIV INFO và HMED.
  for (const t of truth.filter((x) => x.kind === "linked")) {
    const hmedDead = t.fin.kind === "dead";
    const deathFrom = hmedDead ? t.fin.ep.end : t.life.deathDate;
    if ((hmedDead || t.life.dead) && deathFrom && g.chance(0.7)) {
      a6.push(a6Entry(t.person, addDays(deathFrom, g.chance(0.7) ? 0 : g.int(-15, 15)), { document: g.chance(0.6) ? idOf(t.person) : "" }));
    } else if (!hmedDead && !t.life.dead && t.fin.kind === "active" && g.chance(0.02)) {
      a6.push(a6Entry(t.person, addDays(exportHcm, -g.int(5, 120)), { document: idOf(t.person) }));
    }
  }
  // Chỉ có ở HIV INFO.
  for (const h of hivOnly) {
    if (h.life.dead && h.life.deathDate && g.chance(0.5)) a6.push(a6Entry(h.person, h.life.deathDate, { document: g.chance(0.7) ? h.row["Số CCCD"] || h.row["Số CMND"] : "" }));
  }
  // Chỉ có ở HMED (tử vong ở OPC).
  for (const t of truth.filter((x) => x.kind === "hmedOnly")) {
    const p = t.person;
    const fin = finalEpisode(stintsOf.get(p));
    if (fin.kind === "dead" && g.chance(0.5)) a6.push(a6Entry(p, fin.ep.end, { document: g.chance(0.5) ? idOf(p) : "" }));
  }
  // Cầu nối.
  for (const b of special.bridge) {
    const end = b.st.episodes[0].end || addDays(exportHcm, -g.int(10, 60));
    a6.push(a6Entry(b.p, end, { document: b.hivId, area: b.p.perm }));
  }
  // Chỉ có ở Sổ A6; sau ngày chốt; thiếu năm sinh hoặc giới; hai dòng cho cùng người khác ngày tử vong.
  for (let i = 0; i < 16; i++) a6.push(a6Entry(H.makePerson(g), addDays(exportHcm, -g.int(1, 600))));
  for (let i = 0; i < 4; i++) {
    const t = g.pick(truth.filter((x) => x.kind === "linked" && x.life.dead && x.life.deathDate));
    a6.push(a6Entry(t.person, utc("2026-12-0" + g.int(1, 9)), { document: idOf(t.person) }));
  }
  for (let i = 0; i < 4; i++) {
    const e = a6Entry(H.makePerson(g), addDays(exportHcm, -g.int(1, 300)));
    if (i % 2) e.sex = "";
    else { e.birth = null; e.year = ""; }
    a6.push(e);
  }
  for (let i = 0; i < 3; i++) {
    const t = g.pick(truth.filter((x) => x.kind === "linked" && x.tier === "id"));
    const d = addDays(exportHcm, -g.int(30, 300));
    a6.push(a6Entry(t.person, d, { document: idOf(t.person) }));
    a6.push(a6Entry(t.person, addDays(d, 40), { document: idOf(t.person) }));
  }
  for (let i = a6.length - 1; i > 0; i--) {
    const j = g.int(0, i);
    [a6[i], a6[j]] = [a6[j], a6[i]];
  }

  // Tệp mẫu sổ (21 cột): ghi chú đầu, tiêu đề, dòng đánh số cột, dữ liệu, dòng "Cộng".
  const a6Headers = ["TT", "Ngày tháng năm ghi sổ", "Ngày tháng năm nhập liệu vào phần mềm", "Đơn vị nhập", "Họ và tên",
    "Giới tính", "Ngày tháng năm sinh", "ĐDCN/ Giấy tờ tùy thân", "Địa chỉ", "Nghề nghiệp", "Dân tộc", "Ngày tháng tử vong",
    "Nơi tử vong", "Nguyên nhân chính gây tử vong", "Mã VN", "Đã khám/điều trị tại CSYT trong vòng …",
    "Được CBYT chăm sóc khi tử vong", "Được cấp giấy báo tử", "Người thu thập", "Số điện thoại người nhà …", "Ghi chú"];
  const docCell = (doc) => (doc && g.chance(0.4) ? Number(doc) : doc);
  const addressCell = (e) => (g.chance(0.4) ? `Ấp ${g.int(1, 9)}, ${e.area.commune}, ${e.area.province}` : `${g.int(1, 300)} Đường Giả Định`);
  const standardRow = (e, i) => [
    i + 1, dmyUtc(addDays(e.deathDate, 3), "-"), dmyUtc(addDays(e.deathDate, 5), "-"), unitOf(e.area), g.chance(0.7) ? e.name.toUpperCase() : e.name,
    e.sex, e.birth ? (g.chance(0.8) ? dmyUtc(e.birth, "-") : String(e.year)) : "", docCell(e.document), addressCell(e), "Không rõ", "Kinh",
    dmyUtc(e.deathDate, "-"), e.place, e.cause, e.icd, "Không rõ", "Không rõ", e.paper, "", "", "",
  ];
  const part = (k) => a6.filter((_, i) => i % 3 === k);
  const fileA = part(0);
  const fileB = part(1);
  const fileC = part(2);
  const bookA = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(bookA, XLSX.utils.aoa_to_sheet([
    [], ["Đơn vị báo cáo: Trạm Y tế xã giả định"], ["SỔ THEO DÕI TỬ VONG (DỮ LIỆU GIẢ)"], ["Báo cáo tháng 11/2026"],
    ["Ngày kết xuất báo cáo: 30/11/2026"], a6Headers, a6Headers.map((_, i) => i + 1), ...fileA.map(standardRow),
    ["Cộng", "", "", "", "Cộng"],
  ]), "Sheet 1");

  // Tệp gọn: sheet hướng dẫn, sheet dữ liệu có cột Nam, Nữ đánh dấu và địa chỉ "xã/tỉnh" hoặc "xã, tỉnh".
  const bookB = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(bookB, XLSX.utils.aoa_to_sheet([["Hướng dẫn nhập sổ"], ["Tệp giả định để kiểm thử"]]), "Hướng dẫn");
  XLSX.utils.book_append_sheet(bookB, XLSX.utils.aoa_to_sheet([
    ["Danh sách tử vong (dữ liệu giả)"], [],
    ["Họ và tên", "Ngày tháng năm sinh/Năm sinh", "Nam", "Nữ", "Địa chỉ (xã/tỉnh)", "Ngày chết", "ICD", "Nguyên nhân chết", "Số CCCD", "Nơi chết"],
    ...fileB.map((e) => [
      e.name, e.birth ? (g.chance(0.5) ? String(e.year) : dmyUtc(e.birth)) : "", e.sex === "Nam" ? "x" : "", e.sex === "Nữ" ? "x" : "",
      g.chance(0.5) ? `${stripPrefix(e.area.commune)}/${e.area.province}` : `${e.area.commune}, ${e.area.province}`,
      g.chance(0.5) ? dmyUtc(e.deathDate) : new Date(e.deathDate.getUTCFullYear(), e.deathDate.getUTCMonth(), e.deathDate.getUTCDate()),
      e.icd, e.cause, /^\d{12}$/.test(e.document) ? e.document : "", e.place,
    ]),
    ["Tổng cộng"],
  ], { cellDates: true }), "Tử vong");

  // Tệp hệ ngày 1904: ngày là số serial; thêm bản ghi trùng của tệp mẫu sổ (cùng họ tên, ngày sinh, ngày tử vong).
  const dupes = fileA.filter((e) => e.birth).slice(0, 6);
  const rowsC = fileC.concat(dupes.map((e) => ({ ...e, place: "", cause: g.chance(0.5) ? "" : e.cause, icd: "" })));
  const bookC = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(bookC, XLSX.utils.aoa_to_sheet([
    ["Họ tên người tử vong", "Giới", "Ngày sinh", "Năm sinh", "CMND/CCCD", "Tỉnh", "Xã", "Ngày tử vong", "Nơi tử vong", "Nguyên nhân tử vong", "Mã ICD", "Có giấy báo tử",
      "Địa chỉ thường trú", "Số thẻ BHYT", "Ngày XNKĐ"],
    ...rowsC.map((e) => [
      e.name, e.sex, e.birth ? SERIAL_1904(e.birth) : "", e.year, e.document, e.area.province, e.area.commune, SERIAL_1904(e.deathDate),
      e.place, e.cause, e.icd, e.paper,
      e.perm && e.perm.commune && g.chance(0.5) ? `Tổ ${g.int(1, 20)}; ${e.perm.commune}; ${e.perm.province}` : "", e.bhyt, e.dx ? SERIAL_1904(e.dx) : "",
    ]),
  ]), "A6");
  bookC.Workbook = { WBProps: { date1904: true } };

  const bookErr = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(bookErr, XLSX.utils.aoa_to_sheet([["Danh sách"], ["Tên", "Ngày"], ["Không có cột chuẩn", "01/01/2026"]]), "Sheet1");

  const hivBook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(hivBook, XLSX.utils.json_to_sheet(rows, { header: HIV_HEADERS, cellDates: true, dateNF: "dd/mm/yyyy" }), "DATA");

  return {
    hiv: { name: "HIVINFO_GhepNoi.xlsx", wb: hivBook, rows: rows.length },
    hmed: hmedFiles,
    a6: [
      { name: "A6_Xa_mau_so.xlsx", wb: bookA },
      { name: "A6_Xa_gon.xlsx", wb: bookB },
      { name: "A6_Xa_1904.xlsx", wb: bookC },
    ],
    a6Error: { name: "A6_Loi_khong_tieu_de.xlsx", wb: bookErr },
    a6Rows: a6.length,
    causes: A6_CAUSES,
  };
}

function write(data, out) {
  fs.mkdirSync(out, { recursive: true });
  const put = ({ name, wb }) => {
    const file = path.join(out, name);
    fs.writeFileSync(file, XLSX.write(wb, { type: "buffer", bookType: "xlsx", compression: true }));
    return file;
  };
  return {
    hiv: put(data.hiv),
    hmed: data.hmed.map(put),
    a6: data.a6.map(put),
    a6Error: put(data.a6Error),
  };
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const data = makeLinkage(args.seed);
  const files = write(data, args.out);
  console.log(`HIV INFO ${data.hiv.rows} dòng, HMED ${files.hmed.length} tệp, Sổ A6 ${data.a6Rows} dòng → ${args.out}`);
}

module.exports = { makeLinkage, write, A6_CAUSES };
