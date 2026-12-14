"use strict";

// Sinh tệp HMED giả (hoàn toàn hư cấu) cho oracle phân tích HMED (thiết kế mục 8.1, bước H1). Mỗi tệp giống bản xuất
// của một tài khoản tỉnh cũ: sheet THONG_TIN_BENH_NHAN_, DOT_DIEU_TRI, LICH_SU_KHAM_, XET_NGHIEM_, DIEU_TRI_LAO_ (có tệp
// thiếu sheet tùy chọn, có sheet dự phòng lao riêng). Các trường hợp cài sẵn:
//   - ca chuyển OPC giữa hai tệp và trong cùng tệp, nối theo CCCD, CMND, BHYT, họ tên + năm sinh + giới + ngày XNKĐ;
//     chuỗi chuyển ba cơ sở; ca bị từ chối (mâu thuẫn, cùng cơ sở, thiếu cơ sở, chồng lấn, thiếu mốc thời gian);
//     đợt mới chồng lên đợt cũ quanh ngưỡng 30 ngày; nhóm nghi trùng có nhiều lý do;
//   - đợt điều trị chỉ có loại bệnh nhân, không có ngày (cả trong bản xuất lại, cả ở cơ sở đầu của chuỗi chuyển ba cơ sở);
//   - xuất lại cùng tài khoản (trùng UUID giữa hai tệp), UUID lặp trong sheet, cùng cơ sở + mã bệnh án khác UUID;
//   - tiêu đề hai tầng có ô gộp, tiêu đề không ở dòng đầu, vùng dữ liệu bắt đầu ở cột B, hệ ngày 1904;
//   - ngày dạng ô Date, số serial (kèm giờ), chuỗi dd/mm/yyyy, yyyy-mm-dd, chuỗi serial, ngày không tồn tại;
//   - tải lượng virus nhiều cách ghi; giấy tờ CCCD hợp lệ, sai cấu trúc, CMND, giá trị lạ; nhóm đối tượng ghép;
//   - đủ các trạng thái điều trị tại nhiều ngày chốt (đang điều trị, chuyển đến, chuyển đi, bỏ trị, quá hẹn,
//     thiếu ngày khám, tử vong, ngừng, chưa có đợt điều trị, chưa xác định ARV, đợt bắt đầu sau ngày chốt).
//   - lý do bỏ trị ghi trước ngày kết thúc (sau ngày chốt), hai đợt cũ cùng hạng trước một đợt bắt đầu sau ngày chốt.
// Thêm các tệp lỗi: thiếu sheet bắt buộc, thiếu cột bắt buộc, tiêu đề sau dòng 30, sheet trống. Cùng seed cho cùng tệp.
//
//   node oracle/make-synth-hmed.cjs [--seed 20261213] [--out oracle/out/hmed]
process.env.TZ = "Asia/Ho_Chi_Minh";

const fs = require("node:fs");
const path = require("node:path");
const { XLSX } = require("./lib/read-table.cjs");

function parseArgs(argv) {
  const args = { seed: 20261213, out: path.join(__dirname, "out", "hmed") };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--seed") args.seed = Number(argv[++i]);
    else if (argv[i] === "--out") args.out = argv[++i];
  }
  return args;
}

// mulberry32, như make-synth-hivinfo.cjs.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FAMILY = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Vũ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương", "Lý"];
const MIDDLE = ["Văn", "Thị", "Hữu", "Minh", "Thanh", "Ngọc", "Quốc", "Kim", "Đức", "Thu", "Hoài"];
const GIVEN = ["An", "Bình", "Châu", "Dũng", "Giang", "Hà", "Khánh", "Lâm", "Mai", "Nam", "Phúc", "Quân", "Sơn", "Tâm",
  "Uyên", "Việt", "Yến", "Thảo", "Hùng", "Linh"];
const MAPROWS = require("../legacy/src/data/maprows.json");
const COMMUNES = new Map();
for (const r of MAPROWS) {
  if (!COMMUNES.has(r[0])) COMMUNES.set(r[0], []);
  COMMUNES.get(r[0]).push(r[1]);
}
// Mã tỉnh trên CCCD (danh mục công khai) theo tỉnh mới dùng trong tệp giả.
const ID_CODE = {
  "Thành phố Hồ Chí Minh": "079", "Tỉnh Đồng Nai": "075", "Tỉnh Tây Ninh": "072", "Thành phố Cần Thơ": "092",
  "Thành phố Hà Nội": "001", "Tỉnh An Giang": "089",
};
const HOME = Object.keys(ID_CODE);
const RISKS = [
  "Tình dục khác giới", "MSM", "Nam có quan hệ tình dục đồng giới", "Người nghiện chích ma túy", "NCMT; MSM",
  "Bạn tình/vợ chồng người nhiễm HIV", "Phụ nữ bán dâm", "Người mua dâm", "Phụ nữ mang thai", "Con của người nhiễm HIV",
  "Bệnh nhân lao", "Phạm nhân", "Người nguy cơ cao khác", "Khác", "Không rõ", "", "", "TCMT|Tình dục khác giới",
  "Nghi ngờ AIDS", "Người mắc STI", "Hiến máu", "Khám tuyển NVQS", "nhóm lạ chưa phân loại",
];
const END_REASONS = [
  ["Chuyển đi", 6], ["Bỏ trị", 5], ["Mất dấu", 3], ["Tử vong", 4], ["Ngừng điều trị", 2], ["Chuyển đi điều trị nơi khác", 1],
  ["Đã chết", 1], ["Bệnh nhân bỏ trị", 1], ["Khác", 1],
];
const TYPES_FIRST = [["Bệnh nhân mới", 12], ["Điều trị lại", 1], ["Chuyển đến", 3], ["Bệnh nhân chuyển tuyến", 1], ["Chuyển tuyến đến", 1], ["", 1]];
const REGIMENS = ["TDF/3TC/DTG", "TDF/3TC/EFV", "AZT/3TC/NVP", "ABC/3TC/DTG", "TLD", ""];
const VL_RESULTS = [
  ["Không phát hiện", ""], ["Không phát hiện", "<20 copies/ml"], ["<50", ""], ["< 200 copies/ml", ""], ["1.250 bản sao/mL", ""],
  ["999", ""], ["1000", ""], ["<1000", ""], ["1,5", ""], ["Trên ngưỡng phát hiện", "35.000 copies/ml"], ["", "35 copies/ml"],
  [0, ""], ["Không tìm thấy", ""], ["Undetectable", ""], ["≤ 20 copies", ""], ["1.000.000", ""], ["KPH", ""],
  ["Phát hiện", "1200"], ["Dưới ngưỡng", "<40"],
];

const DAY = 86400000;
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * DAY);
const utc = (s) => new Date(s + "T00:00:00Z");

function makeGenerator(seed) {
  const rand = rng(seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const weighted = (list) => {
    const total = list.reduce((s, [, w]) => s + w, 0);
    let x = rand() * total;
    for (const [v, w] of list) if ((x -= w) < 0) return v;
    return list[list.length - 1][0];
  };
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const chance = (p) => rand() < p;
  const digits = (n) => Array.from({ length: n }, () => int(0, 9)).join("");
  return { rand, pick, weighted, int, chance, digits };
}

// ---------- Mô hình: người, đợt tại một cơ sở (stint), đợt điều trị (episode) ----------

function makePeople(g, count) {
  const people = [];
  for (let i = 0; i < count; i++) people.push(makePerson(g));
  return people;
}

function makePerson(g) {
  const sex = g.chance(0.68) ? "Nam" : "Nữ";
  const birthYear = g.int(1950, 2012);
  const home = g.pick(HOME);
  const name = `${g.pick(FAMILY)} ${sex === "Nữ" && g.chance(0.6) ? "Thị" : g.pick(MIDDLE)} ${g.pick(GIVEN)}`;
  const idKind = g.weighted([["cccd", 60], ["cccdBad", 6], ["cmnd", 14], ["invalid", 4], ["none", 14], ["zeros", 2]]);
  let id = "";
  if (idKind === "cccd" || idKind === "cccdBad") {
    const century = birthYear >= 2000 ? 2 : 0;
    let digit = century + (sex === "Nữ" ? 1 : 0);
    let yy = String(birthYear).slice(2);
    let code = ID_CODE[home];
    if (idKind === "cccdBad") {
      const fault = g.int(0, 2);
      if (fault === 0) digit = (digit + 1) % 4;
      else if (fault === 1) yy = String((Number(yy) + 7) % 100).padStart(2, "0");
      else code = "099";
    }
    id = code + digit + yy + g.digits(6);
  } else if (idKind === "cmnd") id = g.digits(9);
  else if (idKind === "invalid") id = g.pick(["12345", g.digits(10), "079 2" + g.digits(7), "AB" + g.digits(7)]);
  else if (idKind === "zeros") id = g.pick(["000000000", "0", "Không có"]);
  const bhyt = g.chance(0.55) ? g.pick(["DN4", "GD4", "HT3", "CN3"]) + ID_CODE[home].slice(1) + g.digits(10) : g.chance(0.1) ? g.pick(["0", "AAAAAAAA", "Không"]) : "";
  const dx = new Date(Date.UTC(g.int(2004, 2026), g.int(0, 10), g.int(1, 28)));
  const commune = g.chance(0.93) ? g.pick(COMMUNES.get(home)) : `Xã Giả Định ${g.int(1, 5)}`;
  const curHome = g.chance(0.8) ? home : g.pick(HOME);
  return {
    name, sex, birthYear, home, id, bhyt, dx,
    risk: g.pick(RISKS),
    perm: { province: g.chance(0.04) ? "" : home, commune: g.chance(0.05) ? "" : commune, detail: g.chance(0.6) ? `Số ${g.int(1, 300)} đường Giả Định ${g.int(1, 40)}` : "" },
    cur: g.chance(0.1) ? { province: "", commune: "", detail: "" } : { province: curHome, commune: g.pick(COMMUNES.get(curHome)), detail: "" },
    dxFacility: g.chance(0.7) ? `Phòng xét nghiệm khẳng định giả định ${g.int(1, 6)}` : "",
  };
}

// Một đợt điều trị: ngày bắt đầu, kết thúc, lý do, lịch khám. `exportDate` là ngày xuất của tệp chứa đợt.
function makeEpisode(g, { start, exportDate, patientType, end = null, reason = null, outcome = null }) {
  const ep = { patientType, start, firstArv: null, end, reason, visits: [], transferFrom: null, transferTo: "" };
  const kind = outcome || (end ? "ended" : g.weighted([["active", 66], ["overdue", 10], ["ended", 18], ["novisit", 3], ["reasonOnly", 2], ["endNoReason", 1]]));
  if (kind === "ended" && !end) {
    const span = Math.max(1, Math.floor((exportDate - start) / DAY) - 1);
    ep.end = addDays(start, g.int(Math.min(20, span), span));
    ep.reason = weightedReason(g);
  } else if (kind === "endNoReason") {
    ep.end = addDays(start, g.int(30, Math.max(31, Math.floor((exportDate - start) / DAY) - 1)));
    ep.reason = "";
  } else if (kind === "reasonOnly") {
    ep.reason = weightedReason(g);
  }
  const lastDay = ep.end || (kind === "overdue" ? addDays(exportDate, -g.int(100, 400)) : addDays(exportDate, -g.int(0, 75)));
  if (kind !== "novisit" && lastDay > start) {
    let d = new Date(start);
    const dates = [];
    while (d <= lastDay) {
      dates.push(d);
      d = addDays(d, g.pick([28, 30, 56, 60, 84, 90]));
    }
    if (dates[dates.length - 1] < lastDay && !ep.end) dates.push(lastDay);
    for (const date of dates.slice(-g.int(3, 9))) {
      const gap = g.pick([28, 30, 56, 84, 90]);
      ep.visits.push({
        date,
        next: g.chance(0.04) ? null : g.chance(0.02) ? addDays(date, -g.int(1, 20)) : addDays(date, gap),
        regimen: g.pick(REGIMENS),
        tb: g.pick(["Âm tính", "Âm tính", "Dương tính", "Không", "", "Có", "Đã sàng lọc"]),
      });
    }
  }
  return ep;
}

function weightedReason(g) {
  return g.weighted(END_REASONS);
}

// Phòng khám (cơ sở) theo tài khoản tỉnh cũ của tệp.
const ACCOUNTS = {
  BD: { label: "Bình Dương", province: "Tỉnh Bình Dương", facilities: ["PKNT Giả định BD-1", "PKNT Giả định BD-2"] },
  HCM: { label: "Hồ Chí Minh", province: "Thành phố Hồ Chí Minh", facilities: ["PKNT Giả định HCM-1", "PKNT Giả định HCM-2", "PKNT Giả định HCM-3"] },
  LA: { label: "Long An", province: "Long An", facilities: ["PKNT Giả định LA-1"] },
  DN: { label: "Đồng Nai", province: "Tỉnh Đồng Nai", facilities: ["PKNT Giả định ĐN-1", "PKNT Giả định ĐN-2"] },
};

// stint: { person, account, facility, uuid, caseCode, episodes[], labs[], tb[], ltbi, extra }
function newStint(g, state, person, account, facility) {
  state.seq++;
  return {
    person, account, facility,
    uuid: `${account.toLowerCase()}-${g.digits(4)}-${String(state.seq).padStart(5, "0")}-gia-dinh`,
    caseCode: `${account}-${String(state.seq).padStart(6, "0")}`,
    episodes: [], labs: [], tb: [], ltbi: null, extra: {},
  };
}

function fillClinical(g, stint, exportDate) {
  const eps = stint.episodes;
  for (const ep of eps) {
    for (const v of ep.visits) {
      if (g.chance(0.18)) {
        const pair = g.pick(VL_RESULTS);
        stint.labs.push({ type: g.pick(["Tải lượng vi rút", "Xét nghiệm TLVR", "Tải lượng HIV", "TẢI LƯỢNG VIRUS"]), date: v.date, result: pair[0], detail: pair[1], dateCol: g.int(0, 3) });
      }
      if (g.chance(0.05)) stint.labs.push({ type: g.pick(["CD4", "Creatinin", "Xét nghiệm CD4"]), date: v.date, result: String(g.int(50, 900)), detail: "", dateCol: 1 });
    }
  }
  if (g.chance(0.04)) stint.labs.push({ type: "Tải lượng vi rút", date: null, result: "<50", detail: "", dateCol: 0 });
  if (g.chance(0.03)) stint.labs.push({ type: "Tải lượng vi rút", date: addDays(exportDate, g.int(5, 40)), result: "Không phát hiện", detail: "", dateCol: 0 });
  if (g.chance(0.45)) {
    const first = eps[0]?.start || exportDate;
    stint.tb.push({
      screenDate: g.chance(0.8) ? addDays(first, g.int(0, 400)) : null,
      result: g.pick(["Âm tính", "Dương tính", "Không rõ", "", "Nghi lao"]),
      treat: g.pick(["Có", "Không", "", "x", true, 1, "Yes"]),
      treatDate: g.chance(0.15) ? addDays(first, g.int(10, 500)) : null,
    });
  }
  if (g.chance(0.3)) stint.ltbi = { regimen: g.pick(["3HP", "INH", "6H", "3RH", "Có", "Không rõ", ""]), start: g.chance(0.7) ? addDays(eps[0]?.start || exportDate, g.int(0, 200)) : null, done: g.pick(["Hoàn thành", "Đang điều trị", "", "Bỏ dở", null]) };
}

// ---------- Kịch bản cho từng tệp ----------

function buildCohort(seed) {
  const g = makeGenerator(seed);
  const state = { seq: 0 };
  const exportOf = { BD: utc("2026-11-28"), HCM: utc("2026-11-27"), LA: utc("2026-09-30"), DN: utc("2026-11-25") };
  const stints = { BD: [], HCM: [], LA: [], DN: [] };
  const add = (stint) => stints[stint.account].push(stint);

  // 1. Người điều trị tại một cơ sở, một hoặc nhiều đợt (điều trị lại).
  const plan = { BD: 210, HCM: 260, LA: 120, DN: 150 };
  for (const account of Object.keys(plan)) {
    for (let i = 0; i < plan[account]; i++) {
      const person = makePerson(g);
      const st = newStint(g, state, person, account, g.pick(ACCOUNTS[account].facilities));
      const ex = exportOf[account];
      const noEpisode = g.chance(0.04);
      if (!noEpisode) {
        const startMin = Math.max(person.dx.getTime(), utc("2008-01-01").getTime());
        const start = new Date(startMin + Math.floor(g.rand() * Math.max(DAY, ex.getTime() - 20 * DAY - startMin)));
        const ep = makeEpisode(g, { start: start > ex ? addDays(ex, -30) : start, exportDate: ex, patientType: g.weighted(TYPES_FIRST) });
        if (/chuyển/i.test(ep.patientType)) ep.transferFrom = addDays(ep.start, g.int(0, 3));
        ep.firstArv = /chuyển|lại/i.test(ep.patientType) && g.chance(0.7) ? addDays(ep.start, -g.int(200, 3000)) : g.chance(0.85) ? ep.start : null;
        st.episodes.push(ep);
        if (ep.end && /bỏ trị|mất dấu/i.test(ep.reason || "") && g.chance(0.5) && ex - ep.end > 90 * DAY) {
          const again = makeEpisode(g, { start: addDays(ep.end, g.int(30, Math.floor((ex - ep.end) / DAY) - 5)), exportDate: ex, patientType: "Điều trị lại" });
          again.firstArv = ep.firstArv;
          st.episodes.push(again);
        }
      }
      st.extra.noEpisode = noEpisode;
      fillClinical(g, st, ex);
      add(st);
    }
  }

  // 2. Ca chuyển OPC: đợt cũ kết thúc "Chuyển đi", đợt mới "Chuyển đến" ở cơ sở khác (tệp khác hoặc cùng tệp).
  const transfer = (fromAcc, toAcc, keyKind, opts = {}) => {
    const person = opts.person || makePerson(g);
    if (keyKind === "cccd") person.id = ID_CODE[person.home] + ((person.birthYear >= 2000 ? 2 : 0) + (person.sex === "Nữ" ? 1 : 0)) + String(person.birthYear).slice(2) + g.digits(6);
    if (keyKind === "cmnd") person.id = g.digits(9);
    if (keyKind === "bhyt" || keyKind === "demoDx") person.id = "";
    if (keyKind === "bhyt") person.bhyt = "DN4" + g.digits(12);
    if (keyKind === "demoDx") person.bhyt = "";
    const fA = opts.facilityA || g.pick(ACCOUNTS[fromAcc].facilities);
    let fB = opts.facilityB || g.pick(ACCOUNTS[toAcc].facilities);
    if (fB === fA && !opts.sameFacility) fB = ACCOUNTS[toAcc].facilities.find((f) => f !== fA) || fB;
    const exA = exportOf[fromAcc];
    const exB = exportOf[toAcc];
    const startA = addDays(exA, -g.int(900, 2500));
    const endA = opts.noEnd ? null : addDays(startA, g.int(200, 700));
    const a = newStint(g, state, person, fromAcc, fA);
    const epA = makeEpisode(g, { start: startA, exportDate: exA, patientType: "Bệnh nhân mới", end: endA, reason: endA ? (opts.reasonA ?? "Chuyển đi") : null, outcome: endA ? "ended" : "active" });
    epA.firstArv = startA;
    epA.transferTo = fB;
    a.episodes.push(epA);
    const startB = opts.overlapDays != null
      ? addDays(endA, -opts.overlapDays)
      : opts.overlap ? addDays(startA, g.int(30, 120)) : addDays(endA || startA, g.int(1, 25));
    const b = newStint(g, state, { ...person, ...(opts.personB || {}) }, toAcc, fB);
    const epB = makeEpisode(g, { start: startB, exportDate: exB, patientType: "Chuyển đến" });
    epB.transferFrom = startB;
    epB.firstArv = g.chance(0.7) ? startA : null;
    b.episodes.push(epB);
    if (opts.noEpisodes) { a.episodes = []; b.episodes = []; a.extra.noEpisode = b.extra.noEpisode = true; }
    if (opts.dropFacility) b.facility = "";
    fillClinical(g, a, exA);
    fillClinical(g, b, exB);
    add(a);
    add(b);
    return [a, b];
  };
  for (const kind of ["cccd", "cmnd", "bhyt", "demoDx"]) {
    for (let i = 0; i < 8; i++) transfer(g.pick(["BD", "HCM", "DN"]), g.pick(["HCM", "LA", "DN", "BD"]), kind);
  }
  for (let i = 0; i < 4; i++) transfer("HCM", "HCM", "cccd"); // trong cùng tệp, hai cơ sở
  for (let i = 0; i < 3; i++) transfer("BD", "HCM", "cccd", { personB: { name: "Trần Văn Khác Tên" } }); // mâu thuẫn
  for (let i = 0; i < 3; i++) transfer("HCM", "HCM", "cmnd", { sameFacility: true, facilityA: "PKNT Giả định HCM-1", facilityB: "PKNT Giả định HCM-1" }); // cùng cơ sở
  for (let i = 0; i < 2; i++) transfer("DN", "BD", "cccd", { dropFacility: true }); // thiếu cơ sở
  for (let i = 0; i < 3; i++) transfer("BD", "DN", "bhyt", { overlap: true, noEnd: true }); // chồng lấn
  for (let i = 0; i < 2; i++) transfer("HCM", "DN", "cccd", { noEpisodes: true }); // thiếu mốc thời gian
  for (let i = 0; i < 2; i++) transfer("BD", "HCM", "cmnd", { reasonA: "Bỏ trị" }); // đợt cũ không phải chuyển đi

  // 3. Chuỗi chuyển ba cơ sở (hợp lệ và không hợp lệ). `undated`: cơ sở đầu có thêm một đợt chỉ có loại bệnh nhân, không có
  //    ngày. HEAD 1.0 chọn đợt mới nhất bằng localeCompare: "|" của ô trống đứng trước chữ số, nên đợt "Chuyển đi" có ngày vẫn
  //    là đợt mới nhất và chuỗi được nối; so theo mã ký tự thì đợt không ngày thắng, cơ sở đầu mất "chuyển đi", chuỗi bị từ chối.
  const chain = (valid, overlap = 0, undated = false) => {
    const person = makePerson(g);
    person.id = ID_CODE[person.home] + ((person.birthYear >= 2000 ? 2 : 0) + (person.sex === "Nữ" ? 1 : 0)) + String(person.birthYear).slice(2) + g.digits(6);
    const route = [["BD", "PKNT Giả định BD-1"], ["HCM", "PKNT Giả định HCM-2"], ["DN", "PKNT Giả định ĐN-1"]];
    let start = addDays(utc("2026-11-01"), -g.int(1500, 2200));
    route.forEach(([acc, fac], k) => {
      const st = newStint(g, state, person, acc, fac);
      const last = k === route.length - 1;
      const end = last ? null : addDays(start, g.int(200, 400));
      const ep = makeEpisode(g, { start, exportDate: exportOf[acc], patientType: k ? "Chuyển đến" : "Bệnh nhân mới", end, reason: end ? (valid || k ? "Chuyển đi" : "Bỏ trị") : null, outcome: end ? "ended" : "active" });
      if (k) ep.transferFrom = start;
      ep.firstArv = k ? null : start;
      st.episodes.push(ep);
      fillClinical(g, st, exportOf[acc]);
      if (undated && k === 0) st.episodes.push(undatedEpisode());
      add(st);
      start = addDays(end || start, overlap ? -overlap : g.int(1, 20));
    });
  };
  for (let i = 0; i < 3; i++) chain(true);
  for (let i = 0; i < 2; i++) chain(false);
  for (let i = 0; i < 2; i++) chain(true, 0, true);

  // 4. Nghi trùng không gộp: trùng số giấy tờ khác người, khớp mơ hồ theo địa chỉ (không giấy tờ).
  for (let i = 0; i < 3; i++) {
    const a = stints.HCM[g.int(0, 200)];
    const p = makePerson(g);
    p.id = a.person.id || g.digits(9);
    const st = newStint(g, state, p, "BD", "PKNT Giả định BD-2");
    st.episodes.push(makeEpisode(g, { start: addDays(exportOf.BD, -g.int(200, 900)), exportDate: exportOf.BD, patientType: "Bệnh nhân mới" }));
    add(st);
  }
  for (let i = 0; i < 4; i++) {
    const p = makePerson(g);
    p.id = "";
    p.bhyt = "";
    const twin = { ...p, dx: addDays(p.dx, 400) };
    for (const [person, acc] of [[p, "HCM"], [twin, "DN"]]) {
      const st = newStint(g, state, person, acc, g.pick(ACCOUNTS[acc].facilities));
      st.episodes.push(makeEpisode(g, { start: addDays(exportOf[acc], -g.int(100, 800)), exportDate: exportOf[acc], patientType: "Bệnh nhân mới" }));
      add(st);
    }
  }

  // 5. Ngưỡng 30 ngày khi nối ca chuyển OPC: đợt mới bắt đầu trước khi đợt cũ kết thúc 10, 25, 30 ngày (nối được) và 31,
  //    45 ngày (chồng lấn); chuỗi ba cơ sở có đoạn chồng 10 ngày (nối được) và 40 ngày (không nối).
  for (const days of [10, 25, 30, 31, 45]) transfer("BD", "DN", "cccd", { overlapDays: days });
  chain(true, 10);
  chain(true, 40);

  // 6. Nhóm nghi trùng có nhiều lý do: cặp mâu thuẫn họ tên (bị từ chối khi nối), thêm một hồ sơ cùng họ tên, năm sinh,
  //    giới, địa chỉ thường trú với hồ sơ đầu nhưng khác ngày XNKĐ, không có giấy tờ (khớp mơ hồ theo địa chỉ).
  for (let i = 0; i < 3; i++) {
    const person = makePerson(g);
    person.perm = { province: person.home, commune: g.pick(COMMUNES.get(person.home)), detail: "" };
    const [a] = transfer("BD", "HCM", "cccd", { person, personB: { name: "Lê Văn Khác Họ" } });
    const twin = { ...a.person, id: "", bhyt: "", dx: addDays(a.person.dx, 500) };
    const c = newStint(g, state, twin, "DN", g.pick(ACCOUNTS.DN.facilities));
    c.episodes.push(makeEpisode(g, { start: addDays(exportOf.DN, -g.int(100, 600)), exportDate: exportOf.DN, patientType: "Bệnh nhân mới" }));
    fillClinical(g, c, exportOf.DN);
    add(c);
  }

  // 7. Đợt điều trị chỉ có loại bệnh nhân, không có ngày: HEAD 1.0 so chuỗi bằng localeCompare, ô trống đứng trước ngày.
  for (const st of stints.BD.filter((s) => s.episodes.length).slice(0, 6)) st.episodes.push(undatedEpisode());

  // 8. Ngày chốt nằm giữa các mốc của đợt (Bình Dương, ngày chốt 31/12/2025):
  //    - đợt có lý do "Bỏ trị" nhưng ngày kết thúc sau ngày chốt, lần khám cuối quá hẹn >90 ngày tại ngày chốt: bỏ trị do
  //      quá hẹn, không phải do lý do kết thúc;
  //    - hai đợt cũ cùng ngày bắt đầu, cùng ngày kết thúc (khác lý do) và một đợt mới bắt đầu sau ngày chốt: hai đợt cũ
  //      cùng hạng, HEAD 1.0 lấy đợt đứng sau.
  for (let i = 0; i < 3; i++) {
    const st = newStint(g, state, makePerson(g), "BD", g.pick(ACCOUNTS.BD.facilities));
    const start = utc("2021-03-01");
    const ep = { patientType: "Bệnh nhân mới", start, firstArv: start, end: utc("2026-03-15"), reason: g.pick(["Bỏ trị", "Mất dấu"]), visits: [], transferFrom: null, transferTo: "" };
    for (let d = utc("2024-12-10"); d <= utc("2025-06-10"); d = addDays(d, 60)) {
      ep.visits.push({ date: d, next: addDays(d, 30), regimen: g.pick(REGIMENS), tb: "Âm tính" });
    }
    st.episodes.push(ep);
    fillClinical(g, st, exportOf.BD);
    add(st);
  }
  for (const [a, b] of [["Bỏ trị", "Ngừng điều trị"], ["Ngừng điều trị", "Mất dấu"]]) {
    const st = newStint(g, state, makePerson(g), "BD", g.pick(ACCOUNTS.BD.facilities));
    const old = (reason) => ({ patientType: "Bệnh nhân mới", start: utc("2019-04-01"), firstArv: utc("2019-04-01"), end: utc("2020-02-01"), reason, visits: [], transferFrom: null, transferTo: "" });
    const again = makeEpisode(g, { start: utc("2026-02-01"), exportDate: exportOf.BD, patientType: "Điều trị lại", outcome: "active" });
    again.firstArv = utc("2019-04-01");
    st.episodes.push(old(a), old(b), again);
    fillClinical(g, st, exportOf.BD);
    add(st);
  }
  return { g, stints, exportOf, state };
}

const undatedEpisode = () => ({ patientType: "Điều trị lại", start: null, firstArv: null, end: null, reason: "", visits: [], transferFrom: null, transferTo: "" });

// ---------- Ghi ô ----------

const SERIAL_1900 = (d) => (d.getTime() - Date.UTC(1899, 11, 30)) / DAY;
const SERIAL_1904 = (d) => (d.getTime() - Date.UTC(1904, 0, 1)) / DAY;
const dmy = (d) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;

function dateWriter(g, { date1904 = false, mix = true } = {}) {
  return (d) => {
    if (!d) return "";
    if (date1904) return g.chance(0.85) ? SERIAL_1904(d) : dmy(d);
    if (!mix) return dmy(d);
    const x = g.rand();
    if (x < 0.4) return dmy(d);
    if (x < 0.65) return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); // ô Date (local)
    if (x < 0.78) return SERIAL_1900(d);
    if (x < 0.84) return SERIAL_1900(d) + g.pick([0.25, 0.5, 0.99]);
    if (x < 0.9) return iso(d);
    if (x < 0.94) return `${iso(d).replace(/-/g, "/")} 08:30`;
    if (x < 0.97) return String(SERIAL_1900(d));
    return `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()}`;
  };
}

// Sheet: aoa → worksheet; `origin` dời vùng dữ liệu (cả !ref) sang ô khác.
function sheetOf(aoa, { origin = null, merges = null } = {}) {
  const ws = XLSX.utils.aoa_to_sheet(aoa, origin ? { origin } : undefined);
  if (origin) {
    const o = XLSX.utils.decode_cell(origin);
    const r = XLSX.utils.decode_range(ws["!ref"]);
    ws["!ref"] = XLSX.utils.encode_range({ s: o, e: r.e });
  }
  if (merges) ws["!merges"] = merges;
  return ws;
}

// ---------- Dựng từng tệp ----------

function personRow(g, st, layout, date) {
  const p = st.person;
  const ep = st.episodes[st.episodes.length - 1];
  const yearCell = g.chance(0.05) ? "" : g.chance(0.05) ? `${p.birthYear}.0` : g.chance(0.02) ? g.pick([1850, 2031, "19xx"]) : p.birthYear;
  const birthDate = g.chance(0.3) ? date(new Date(Date.UTC(p.birthYear, g.int(0, 11), g.int(1, 28)))) : "";
  const sexCell = g.chance(0.03) ? g.pick(["", "Khác", "male", "F", "NỮ"]) : p.sex;
  const row = {
    uuid: st.uuid, code: st.caseCode, name: g.chance(0.05) ? p.name.toUpperCase() : p.name, sex: sexCell,
    year: yearCell, birth: birthDate, id: p.id, bhyt: p.bhyt, risk: p.risk, dxFac: p.dxFacility,
    dxDate: g.chance(0.02) ? "31/02/2024" : date(p.dx),
    facility: st.facility, province: g.pick([ACCOUNTS[st.account].province, ACCOUNTS[st.account].label]),
    permP: p.perm.province, permC: p.perm.commune, permD: p.perm.detail,
    curP: p.cur.province, curC: p.cur.commune, curD: p.cur.detail,
    tbNow: g.pick(["", "", "Có", "Không"]), tbFirst: g.chance(0.05) ? date(addDays(p.dx, g.int(0, 900))) : "",
    prevRegimen: g.chance(0.1) ? g.pick(REGIMENS) : "",
    bhytExp: p.bhyt && g.chance(0.6) ? date(new Date(Date.UTC(2027, g.int(0, 11), 28))) : "",
  };
  if (layout.personEpisode && ep) {
    row.type = ep.patientType;
    row.start = date(ep.start);
    row.firstArv = date(ep.firstArv);
    row.end = date(ep.end);
    row.reason = ep.reason || "";
    const lastV = ep.visits[ep.visits.length - 1];
    row.lastVisit = lastV ? date(lastV.date) : "";
    row.nextVisit = lastV ? date(lastV.next) : "";
  }
  return row;
}

function episodeRow(g, st, ep, date) {
  const lastV = ep.visits[ep.visits.length - 1];
  const vl = g.chance(0.25) ? g.pick(VL_RESULTS) : null;
  return {
    uuid: st.uuid, type: ep.patientType, start: date(ep.start), firstArv: date(ep.firstArv), end: date(ep.end),
    reason: ep.reason || "", lastVisit: lastV && g.chance(0.8) ? date(lastV.date) : "", nextVisit: lastV && g.chance(0.8) ? date(lastV.next) : "",
    transferFrom: date(ep.transferFrom), transferTo: ep.transferTo || "", facility: st.facility,
    province: ACCOUNTS[st.account].province, regimen: g.pick(REGIMENS), initRegimen: g.pick(REGIMENS),
    vl: vl ? vl[0] : "", vlDate: vl && g.chance(0.8) ? date(lastV ? lastV.date : ep.start) : "",
    cd4: g.chance(0.3) ? String(g.int(30, 1200)) : "", dxDate: g.chance(0.5) ? date(st.person.dx) : "",
    bhytExp: "",
  };
}

const PERSON_COLS = {
  uuid: "Mã UUID của bệnh nhân", code: "Mã bệnh án", name: "Họ và tên", sex: "Giới tính", year: "Năm sinh", birth: "Ngày sinh",
  id: "CMND/CCCD", bhyt: "Số thẻ BHYT", risk: "Nhóm đối tượng", dxFac: "Nơi khẳng định HIV", dxDate: "Ngày khẳng định HIV",
  facility: "Cơ sở", province: "Tỉnh", tbNow: "Đang điều trị lao", tbFirst: "Ngày bắt đầu ĐT lao lần đầu",
  prevRegimen: "Phác đồ đang ĐT tại CS trước", bhytExp: "Ngày hết hạn BHYT",
  type: "Loại bệnh nhân", start: "Ngày bắt đầu điều trị", firstArv: "Ngày bắt đầu ĐT thuốc kháng HIV", end: "Ngày kết thúc điều trị",
  reason: "Lý do kết thúc điều trị", lastVisit: "Ngày khám cuối cùng", nextVisit: "Ngày hẹn khám cuối cùng",
};
const EPISODE_COLS = {
  uuid: "Mã UUID", type: "Loại bệnh nhân", start: "Ngày bắt đầu điều trị", firstArv: "Ngày bắt đầu ĐT thuốc kháng HIV",
  end: "Ngày kết thúc điều trị", reason: "Lý do kết thúc điều trị", lastVisit: "Ngày khám cuối cùng", nextVisit: "Ngày hẹn khám cuối cùng",
  transferFrom: "Ngày chuyển đến cơ sở hiện tại", transferTo: "Cơ sở chuyển đi", facility: "Cơ sở", province: "Tỉnh",
  regimen: "Phác đồ hiện tại", initRegimen: "Phác đồ ban đầu", vl: "Tải lượng virut gần nhất", vlDate: "Ngày XN TLVR",
  cd4: "CD4 gần nhất", dxDate: "Ngày khẳng định HIV", bhytExp: "Ngày hết hạn BHYT",
};

// Sheet thông tin bệnh nhân với một trong ba kiểu địa chỉ:
//   "two": tiêu đề hai tầng "Địa chỉ thường trú (2 Cấp)" / "Tỉnh, Xã, Địa chỉ" có ô gộp;
//   "flat": cột phẳng "Tỉnh/TP thường trú", "Phường/Xã thường trú", "Địa chỉ thường trú", tương tự tạm trú;
//   "three": tiêu đề hai tầng (3 Cấp) có Huyện, con "Tỉnh/TP" và "Phường/Xã" ở tạm trú.
function personSheet(g, rows, layout) {
  const keys = Object.keys(PERSON_COLS).filter((k) => layout.personEpisode || !["type", "start", "firstArv", "end", "reason", "lastVisit", "nextVisit"].includes(k));
  const heads = keys.map((k) => layout.alias?.[k] || PERSON_COLS[k]);
  const addr = layout.address;
  if (addr === "flat") {
    const extra = ["Tỉnh/TP thường trú", "Phường/Xã thường trú", "Địa chỉ thường trú", "Tỉnh tạm trú", "Xã tạm trú", "Địa chỉ tạm trú"];
    const aoa = [heads.concat(extra), ...rows.map((r) => keys.map((k) => r[k] ?? "").concat([r.permP, r.permC, r.permD, r.curP, r.curC, r.curD]))];
    return { aoa, merges: null };
  }
  const n = heads.length;
  if (addr === "two") {
    const top = heads.concat(["Địa chỉ thường trú (2 Cấp)", "", "", "Địa chỉ tạm trú (2 Cấp)", "", "", "", "Ghi chú"]);
    const sub = heads.map(() => "").concat(["Tỉnh", "Xã", "Địa chỉ", "Tỉnh", "Xã", "Địa chỉ", "", ""]);
    const merges = [
      { s: { r: 0, c: n }, e: { r: 0, c: n + 2 } },
      { s: { r: 0, c: n + 3 }, e: { r: 0, c: n + 5 } },
      ...heads.map((_, c) => ({ s: { r: 0, c }, e: { r: 1, c } })),
    ];
    const body = rows.map((r) => keys.map((k) => r[k] ?? "").concat([r.permP, r.permC, r.permD, r.curP, r.curC, r.curD, g.chance(0.05) ? "ghi chú" : "", ""]));
    return { aoa: [top, sub, ...body], merges };
  }
  // three
  const top = heads.concat(["Địa chỉ thường trú (3 Cấp)", "", "", "", "Địa chỉ tạm trú (3 Cấp)", "", "", ""]);
  const sub = heads.map(() => "").concat(["Tỉnh", "Huyện", "Xã", "Địa chỉ", "Tỉnh/TP", "Huyện", "Phường/Xã", "Địa chỉ"]);
  const merges = [{ s: { r: 0, c: n }, e: { r: 0, c: n + 3 } }, { s: { r: 0, c: n + 4 }, e: { r: 0, c: n + 7 } }];
  const body = rows.map((r) => keys.map((k) => r[k] ?? "").concat([r.permP, r.permP ? "Huyện Giả Định" : "", r.permC, r.permD, r.curP, "", r.curC, r.curD]));
  return { aoa: [top, sub, ...body], merges };
}

function buildWorkbook(g, stints, layout) {
  const date = dateWriter(g, { date1904: layout.date1904 });
  const sheets = [];
  const persons = [];
  for (const st of stints) {
    persons.push(personRow(g, st, layout, date));
    if (layout.dupUuid && g.chance(0.03)) {
      // UUID lặp trong sheet: bản sao nguyên dòng, hoặc dòng thiếu cột đợt điều trị.
      const copy = personRow(g, st, layout, date);
      if (g.chance(0.5)) for (const k of ["type", "start", "reason", "firstArv", "end", "lastVisit", "nextVisit"]) copy[k] = "";
      persons.push(copy);
    }
    if (layout.sameCode && g.chance(0.02)) {
      const twin = personRow(g, st, layout, date);
      twin.uuid = st.uuid + "-moi";
      persons.push(twin);
    }
  }
  // Dòng rỗng, dòng không có mã và tên, dòng chỉ có tên.
  persons.splice(5, 0, {}, { risk: "MSM" }, { name: "Người Không Mã" });
  const ps = personSheet(g, persons, layout);
  const title = layout.titleRows ? [["DANH SÁCH BỆNH NHÂN (DỮ LIỆU GIẢ)"], ["Xuất ngày " + dmy(layout.exportDate)], []] : [];
  sheets.push([layout.names[0], sheetOf(title.concat(ps.aoa), { origin: layout.origin, merges: ps.merges && ps.merges.map((m) => ({ s: { r: m.s.r + title.length, c: m.s.c }, e: { r: m.e.r + title.length, c: m.e.c } })) })]);

  if (layout.names[1]) {
    const keys = Object.keys(EPISODE_COLS);
    const aoa = [keys.map((k) => layout.alias?.[k] || EPISODE_COLS[k])];
    for (const st of stints) for (const ep of st.episodes) aoa.push(keys.map((k) => episodeRow(g, st, ep, date)[k] ?? ""));
    sheets.push([layout.names[1], sheetOf(aoa, layout.episodeOrigin ? { origin: layout.episodeOrigin } : {})]);
  }
  if (layout.names[2]) {
    const aoa = [["Mã UUID", "Ngày khám", "Ngày bắt đầu điều trị", "Ngày hẹn khám", "Phác đồ điều trị mới", "Sàng lọc lao"]];
    for (const st of stints) for (const ep of st.episodes) for (const v of ep.visits) {
      aoa.push([st.uuid, date(v.date), g.chance(0.7) ? date(ep.start) : g.chance(0.05) ? date(addDays(ep.start, 3)) : "", date(v.next), v.regimen, v.tb]);
    }
    if (layout.orphanVisits) aoa.push(["uuid-khong-co-nguoi", date(addDays(layout.exportDate, 2)), "", "", "", ""]);
    sheets.push([layout.names[2], sheetOf(aoa)]);
  }
  if (layout.names[3]) {
    const aoa = [["Mã UUID", "Loại xét nghiệm", "Ngày lấy mẫu", "Ngày xét nghiệm", "Ngày có kết quả xét nghiệm", "Ngày khám", "Kết quả xét nghiệm", "Kết quả xét nghiệm chi tiết"]];
    for (const st of stints) for (const lab of st.labs) {
      const dates = ["", "", "", ""];
      if (lab.date) dates[lab.dateCol] = date(lab.date);
      aoa.push([st.uuid, lab.type, dates[0], dates[1], dates[2], dates[3], lab.result, lab.detail]);
    }
    sheets.push([layout.names[3], sheetOf(aoa)]);
  }
  if (layout.names[4]) {
    const aoa = [["Mã UUID", "Ngày sàng lọc", "Kết quả sàng lọc lao", "Có điều trị bệnh", "Ngày bắt đầu điều trị lao"]];
    for (const st of stints) for (const t of st.tb) aoa.push([st.uuid, date(t.screenDate), t.result, t.treat, date(t.treatDate)]);
    sheets.push([layout.names[4], sheetOf(aoa)]);
  }
  if (layout.ltbiSheet) {
    const aoa = [["Ghi chú: dữ liệu giả"], ["UUID", "Phác đồ dự phòng lao", "Ngày bắt đầu", "Ngày hoàn thành", "Kết quả dự phòng"]];
    for (const st of stints) if (st.ltbi) aoa.push([st.uuid, st.ltbi.regimen, date(st.ltbi.start), st.ltbi.done === "Hoàn thành" ? date(addDays(st.ltbi.start || layout.exportDate, 90)) : "", st.ltbi.done ?? ""]);
    sheets.push([layout.ltbiSheet, sheetOf(aoa)]);
  }
  if (layout.extraSheet) sheets.push(["Huong_dan", sheetOf([["Tệp giả định để kiểm thử"], ["Không chứa dữ liệu thật"]])]);

  const wb = XLSX.utils.book_new();
  for (const [name, ws] of sheets) XLSX.utils.book_append_sheet(wb, ws, name);
  if (layout.date1904) wb.Workbook = { ...(wb.Workbook || {}), WBProps: { date1904: true } };
  return wb;
}

const STANDARD = ["THONG_TIN_BENH_NHAN_", "DOT_DIEU_TRI", "LICH_SU_KHAM_", "XET_NGHIEM_", "DIEU_TRI_LAO_"];

function makeFiles(seed) {
  return makeCohortFiles(seed).files;
}

// Các tệp kèm mô hình người và đợt đã dùng để sinh, cho oracle ghép nối (make-synth-linkage.cjs).
function makeCohortFiles(seed) {
  const cohort = buildCohort(seed);
  const { g, stints, exportOf } = cohort;
  const files = [];
  const push = (name, wb) => files.push({ name, wb });

  push("HMED_BinhDuong_T11.xlsx", buildWorkbook(g, stints.BD, {
    names: STANDARD, address: "two", personEpisode: false, exportDate: exportOf.BD, dupUuid: true, extraSheet: true,
  }));
  push("HMED_HoChiMinh_T11.xlsx", buildWorkbook(g, stints.HCM, {
    names: ["Thong tin benh nhan", "DOT_DIEU_TRI", "LICH_SU_KHAM_", "XET_NGHIEM_", "dieu_tri_lao"], address: "flat", personEpisode: true,
    exportDate: exportOf.HCM, titleRows: true, origin: "B1", dupUuid: true, sameCode: true, orphanVisits: true,
    alias: { uuid: "Mã UUID", code: "Mã OPC", name: "Họ tên", sex: "Giới", id: "Số CCCD", facility: "Tên cơ sở", province: "Tên tỉnh" },
  }));
  push("HMED_LongAn_T09.xlsx", buildWorkbook(g, stints.LA, {
    names: ["THONG_TIN_BENH_NHAN_", null, "LICH_SU_KHAM_", "XET_NGHIEM_", null], address: "three", personEpisode: true,
    exportDate: exportOf.LA, date1904: true,
  }));
  // Xuất lại tài khoản Hồ Chí Minh: một phần bệnh nhân, thêm lần khám mới; một số đổi UUID nhưng giữ cơ sở + mã bệnh án.
  const again = stints.HCM.filter(() => g.chance(0.35)).map((st) => {
    const copy = { ...st, episodes: st.episodes.map((ep) => ({ ...ep, visits: ep.visits.slice() })) };
    const last = copy.episodes[copy.episodes.length - 1];
    if (last && !last.end && last.visits.length && g.chance(0.5)) {
      const v = last.visits[last.visits.length - 1];
      last.visits.push({ ...v, date: addDays(exportOf.HCM, -g.int(0, 3)), next: addDays(exportOf.HCM, 56) });
    }
    if (g.chance(0.1)) copy.uuid = st.uuid + "-x";
    // Bản xuất lại thiếu ngày của đợt điều trị (chỉ còn loại bệnh nhân, không có lần khám).
    if (g.chance(0.1)) copy.episodes = [undatedEpisode()];
    return copy;
  });
  push("HMED_HoChiMinh_T11_ban2.xlsx", buildWorkbook(g, again, {
    names: STANDARD, address: "flat", personEpisode: false, exportDate: exportOf.HCM,
  }));
  push("HMED_DongNai_T11.xlsx", buildWorkbook(g, stints.DN, {
    names: ["THONG_TIN_BENH_NHAN_", "DOT_DIEU_TRI", null, "XET_NGHIEM_", "DIEU_TRI_LAO_"], address: "two", personEpisode: false,
    exportDate: exportOf.DN, ltbiSheet: "DU_PHONG_LAO_TIEM_AN", episodeOrigin: "C5",
  }));

  // Tệp lỗi.
  const small = stints.BD.slice(0, 20);
  const broken = (name, mutate) => {
    const wb = buildWorkbook(g, small, { names: STANDARD, address: "flat", personEpisode: false, exportDate: exportOf.BD });
    mutate(wb);
    push(name, wb);
  };
  broken("Loi_thieu_sheet_benh_nhan.xlsx", (wb) => {
    wb.SheetNames = wb.SheetNames.filter((n) => n !== "THONG_TIN_BENH_NHAN_");
    delete wb.Sheets.THONG_TIN_BENH_NHAN_;
  });
  broken("Loi_thieu_cot_ma_benh_an.xlsx", (wb) => {
    const ws = wb.Sheets.THONG_TIN_BENH_NHAN_;
    for (const k of Object.keys(ws)) if (ws[k] && ws[k].v === "Mã bệnh án") ws[k].v = "Mã hồ sơ";
  });
  broken("Loi_thieu_cot_xet_nghiem.xlsx", (wb) => {
    const ws = wb.Sheets.XET_NGHIEM_;
    for (const k of Object.keys(ws)) if (ws[k] && ws[k].v === "Loại xét nghiệm") ws[k].v = "Tên xét nghiệm";
  });
  broken("Loi_tieu_de_sau_dong_30.xlsx", (wb) => {
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets.DOT_DIEU_TRI, { header: 1, raw: true });
    wb.Sheets.DOT_DIEU_TRI = sheetOf(aoa, { origin: "A32" });
  });
  broken("Loi_sheet_trong.xlsx", (wb) => {
    wb.Sheets.LICH_SU_KHAM_ = {};
  });
  broken("Loi_tieu_de_khong_day_du.xlsx", (wb) => {
    wb.Sheets.DIEU_TRI_LAO_ = sheetOf([["Ghi chú"], ["Mã UUID", "Ngày khám"], ["x", "y"]]);
  });
  return { files, cohort };
}

function write(files, out) {
  fs.mkdirSync(out, { recursive: true });
  const written = [];
  for (const { name, wb } of files) {
    const file = path.join(out, name);
    fs.writeFileSync(file, XLSX.write(wb, { type: "buffer", bookType: "xlsx", compression: true }));
    written.push(file);
  }
  return written;
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  for (const file of write(makeFiles(args.seed), args.out)) console.log(file);
}

module.exports = {
  makeFiles, makeCohortFiles, write, makeGenerator, makePerson, makeEpisode, newStint, fillClinical, buildWorkbook,
  ACCOUNTS, ID_CODE, HOME, COMMUNES, RISKS, REGIMENS, VL_RESULTS, STANDARD, DAY, addDays, utc, iso,
};
