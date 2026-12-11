function createLinkageEngine() {
  "use strict";

  const DAY = 86400000;
  const UNKNOWN = "Không rõ";
  const ACTIVE = "Đang điều trị";
  const IN = "Chuyển đến";
  const OUT = "Chuyển đi";
  const LOST = "Bỏ trị / Mất dấu";
  const MISSING_VISIT = "Thiếu ngày khám";
  const DEAD = "Tử vong";
  const ARV_UNKNOWN = "Chưa xác định ARV tại ngày chốt";
  const STOPPED = "Đã ngừng điều trị";
  const NO_EPISODE = "Chưa có đợt điều trị";
  const ALIVE = "Còn sống";
  const AMBIGUOUS = "Khớp nhiều – cần xác minh";
  const BOTH = "Có ở cả hai – đã bổ sung thông tin điều trị";
  const HIV_ONLY = "Có ở HIV INFO, không có thông tin điều trị HMED";
  const HMED_ONLY = "Có ở HMED, không có ở HIV INFO";
  const STATES = [ACTIVE, IN, OUT, LOST, MISSING_VISIT, DEAD, NO_EPISODE, ARV_UNKNOWN, STOPPED];
  const isManaged = status => status === ACTIVE || status === IN;
  const TIER_LABELS = ["CCCD/CMND", "Ngày XNKĐ", "BHYT", "Địa chỉ thường trú", "Địa chỉ tạm trú/hiện tại"];
  const CMND_FLAG = "Ca bệnh đang dùng CMND 9 số - Cần thu thập và cập nhật đổi sang số CCCD 12 số mới";
  const ID_FLAGS = [
    "Mã tỉnh không tồn tại trên CCCD",
    "Mâu thuẫn giới tính hoặc thế kỷ sinh trên CCCD",
    "Mâu thuẫn năm sinh trên CCCD",
    "Định dạng CMND/CCCD không hợp lệ",
  ];
  const PROVINCE_CODES = new Set(
    "001 002 004 006 008 010 011 012 014 015 017 019 020 022 024 025 026 027 030 031 033 034 035 036 037 038 040 042 044 045 046 048 049 051 052 054 056 058 060 062 064 066 067 068 070 072 074 075 077 079 080 082 083 084 086 087 089 091 092 093 094 095 096".split(" ")
  );
  const clean = value => String(value ?? "").replace(/[\uFEFF\u200B-\u200D]/g, "").trim().replace(/\s+/g, " ");
  const fold = value => clean(value).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  const key = value => fold(value).replace(/[^a-z0-9]/g, "");
  const unknown = value => /^(?:|0+|khong ro|chua ro|chua co|khong co|khong xac dinh|na|n\/a|nan|null|none|[-–—]+)$/.test(fold(value));
  const valueOrBlank = value => unknown(value) ? "" : clean(value);
  const first = (...values) => values.find(value => value != null && value !== "") ?? "";
  const countrySex = value => {
    const entry = fold(value);
    if (entry === "nam" || entry === "male" || entry === "m") return "Nam";
    if (entry === "nu" || entry === "female" || entry === "f") return "Nữ";
    return "";
  };

  function normalizeId(value) {
    if (unknown(value)) return "";
    const id = clean(value).replace(/\.0+$/, "").replace(/[\s.-]/g, "").toUpperCase();
    return /^0*$/.test(id) ? "" : id;
  }

  function formatDate(year, month, day) {
    if (year < 1900 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return "";
    const utc = new Date(Date.UTC(year, month - 1, day));
    if (utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return "";
    return String(year) + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  }

  function normalizeDate(value, date1904 = false) {
    // Date từ app mang ngày địa phương. Serial Excel được giải bằng UTC độc lập múi giờ.
    if (value instanceof Date && Number.isFinite(value.getTime())) {
      return formatDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
    }
    const raw = clean(value);
    const yearFirst = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?=$|[ T])/.exec(raw);
    if (yearFirst) return formatDate(+yearFirst[1], +yearFirst[2], +yearFirst[3]);
    const dayFirst = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?=$|[ T])/.exec(raw);
    if (dayFirst) return formatDate(+dayFirst[3], +dayFirst[2], +dayFirst[1]);
    if (typeof value !== "number" && !/^\d{5,7}(?:\.\d+)?$/.test(raw)) return "";
    const serial = Math.floor(Number(value));
    if (!Number.isFinite(serial) || serial < (date1904 ? 0 : 1) || serial > 2958465 || (!date1904 && serial === 60)) return "";
    const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, serial < 60 ? 31 : 30);
    const date = new Date(epoch + serial * DAY);
    return formatDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }

  function validYear(value) {
    const raw = clean(value);
    if (!/^\d{4}(?:\.0+)?$/.test(raw)) return null;
    const year = Number(raw);
    return year >= 1900 && year <= new Date().getFullYear() ? year : null;
  }

  function normalizeBirthYear(year, birthDate, date1904 = false) {
    const explicit = validYear(year);
    if (explicit != null) return explicit;
    if (/^\d{4}(?:\.0+)?$/.test(clean(birthDate))) return validYear(birthDate);
    return validYear(normalizeDate(birthDate, date1904).slice(0, 4));
  }

  function normalizeAddress(value) {
    if (unknown(value)) return "";
    let address = fold(value);
    const prefix = /^(?:thanh pho|thi tran|thi xa|khu pho|tinh|huyen|quan|phuong|xa|ap|thon|tp|tx|tt|q|p|x)(?:[\s.:,-]+|(?=\d))/;
    while (prefix.test(address)) address = address.replace(prefix, "");
    return address.replace(/[.,:]+/g, " ").replace(/\s+/g, " ").trim();
  }

  const normalize = Object.freeze({
    name: fold, nameKey: key, id: normalizeId, birthYear: normalizeBirthYear,
    date: normalizeDate, address: normalizeAddress, sex: countrySex,
  });

  function validateIdOpc(value, sex, birthYear) {
    const id = normalizeId(value);
    if (!id) return { kind: "EMPTY", flags: [] };
    if (/^\d{9}$/.test(id)) return { kind: "CMND9", flags: [CMND_FLAG] };
    if (!/^\d{12}$/.test(id)) return { kind: "INVALID", flags: [ID_FLAGS[3]] };
    const flags = [];
    if (!PROVINCE_CODES.has(id.slice(0, 3))) flags.push(ID_FLAGS[0]);
    const year = validYear(birthYear);
    const digit = Number(id[3]);
    const gender = countrySex(sex);
    if (digit > 3 || (gender && digit % 2 !== Number(gender === "Nữ")) ||
        (year && Math.floor(digit / 2) !== Math.floor(year / 100) - 19)) flags.push(ID_FLAGS[1]);
    if (year && id.slice(4, 6) !== String(year).slice(2)) flags.push(ID_FLAGS[2]);
    return { kind: "CCCD12", flags };
  }

  // Các nhóm tương ứng danh mục của app. Một hồ sơ có thể có nhiều nhóm.
  const RISK_ALIASES = [
    ["MSM", ["msm", "dong gioi"]],
    ["NCMT", ["ncmt", "tcmt", "chich ma tuy"]],
    ["Tình dục khác giới", ["tinh duc khac gioi"]],
    ["Bạn tình/vợ chồng NN HIV", ["ban tinh/vo chong nn hiv", "ban tinh", "vo/chong", "vo, chong", "voi nguoi nhiem"]],
    ["Người bán dâm", ["ban dam", "mai dam"]],
    ["Người mua dâm", ["mua dam"]],
    ["PNMT", ["pnmt", "mang thai"]],
    ["Con của NN HIV", ["con cua nn hiv", "con cua nguoi nhiem"]],
    ["Bệnh nhân lao", ["benh nhan lao", "nguoi mac lao"]],
    ["Nghi ngờ AIDS", ["nghi ngo", "nghi aids"]],
    ["Người mắc STI", ["sti", "nhiem trung"]],
    ["Phạm nhân/trại viên", ["tu nhan", "pham nhan", "trai vien", "trai giam", "tam giam", "giao duong", "cai nghien"]],
    ["Người cho máu", ["cho mau", "hien mau"]],
    ["Khám tuyển NVQS", ["nvqs", "quan su"]],
    ["Khác", ["khac"]],
    [UNKNOWN, ["khong ro", "chua ro"]],
  ];
  function riskGroups(value) {
    if (unknown(value)) return [];
    const groups = new Set(clean(value).split(/[;|]/).filter(Boolean).map(part => {
      const term = fold(part);
      if (unknown(term)) return UNKNOWN;
      if (term.includes("nguoi nguy co cao")) return "Khác";
      return RISK_ALIASES.find(([label, aliases]) => fold(label) === term ||
        aliases.some(alias => term.includes(alias)))?.[0] || "Khác";
    }));
    return RISK_ALIASES.map(([label]) => label).filter(label => groups.has(label));
  }

  const HIV_COLUMNS = {
    patientCode: ["Mã bệnh nhân", "Mã BN", "Mã HIV Info 3.1"],
    name: ["Họ và tên", "Họ tên"], sex: ["Giới", "Giới tính"],
    birthYear: ["Năm sinh"], birthDate: ["Ngày sinh", "Ngày tháng năm sinh"],
    cccd: ["Số CCCD", "CCCD"], cmnd: ["Số CMND", "CMND"], bhyt: ["Số thẻ BHYT", "Thẻ BHYT"],
    dxDate: ["Ngày XNKĐ", "Ngày XN khẳng định đầu tiên"], arvDate: ["Ngày ARV", "Ngày điều trị ARV lần đầu"],
    permProvince: ["Tỉnh/TP thường trú", "Tỉnh thường trú"],
    permCommune: ["Xã/Phường thường trú", "Xã thường trú", "Phường/Xã thường trú"],
    permAddress: ["Địa chỉ thường trú chi tiết"],
    curProvince: ["Tỉnh HT", "Tỉnh/TP hiện tại", "Tỉnh hiện tại"],
    curCommune: ["Xã HT", "Xã/Phường hiện tại", "Phường/Xã hiện tại", "Xã hiện tại", "Phường xã hiện tại"],
    curAddress: ["Địa chỉ hiện tại chi tiết"],
    status: ["Trạng thái người nhiễm", "Trạng thái 2"],
    treatStatus: ["Trạng thái điều trị hiện tại", "Trạng thái điều trị", "artStatus"],
    facility: ["Cơ sở điều trị hiện tại"], risk: ["Đối tượng 2", "Đối tượng"],
    vl: ["TLVR gần nhất", "Tải lượng virus", "Tải lượng virut", "Tải lượng virus gần nhất", "Tải lượng virut gần nhất", "Kết quả tải lượng virus", "Kết quả tải lượng virut"],
    vlDate: ["Ngày XN TLVR", "Ngày TLVR gần nhất", "Ngày xét nghiệm tải lượng virus", "Ngày xét nghiệm tải lượng virut", "Ngày xét nghiệm tải lượng virus gần nhất"],
    arvEndDate: ["Ngày kết thúc điều trị", "Ngày kết thúc điều trị ARV", "Ngày bỏ trị", "Ngày chuyển đi", "Ngày ngừng điều trị"],
    deathDate: ["Ngày tử vong"], deathCause: ["Nguyên nhân tử vong", "Nguyên nhân TV", "Lý do tử vong"],
  };

  const hivAliases = Object.entries(HIV_COLUMNS).map(([field, aliases]) => [field, [field, ...aliases].map(key)]);
  const mappedHiv = new WeakSet();
  const columnKeys = new Map();
  const columnKey = name => {
    if (!columnKeys.has(name)) columnKeys.set(name, key(name));
    return columnKeys.get(name);
  };
  function mapHivRecord(row, { date1904 = false } = {}) {
    if (mappedHiv.has(row)) return row;
    // Nhận cả dòng gốc đã gộp và kết quả Ne() của app có _raw.
    const raw = new Map(Object.entries(row._raw || {}).map(([k, v]) => [columnKey(k), v]));
    const columns = new Map(Object.entries(row).map(([k, v]) => [columnKey(k), v]));
    const mapped = {};
    for (const [field, names] of hivAliases) {
      mapped[field] = first(...names.map(name => raw.get(name)), ...names.map(name => columns.get(name)));
    }
    mapped.birthYear = normalizeBirthYear(mapped.birthYear, mapped.birthDate, date1904);
    mapped.birthDate = normalizeDate(mapped.birthDate, date1904);
    mapped.sex = countrySex(mapped.sex);
    const deathValue = mapped.deathDate;
    for (const field of ["dxDate", "arvDate", "deathDate", "vlDate"]) mapped[field] = normalizeDate(mapped[field], date1904);
    const endColumns = ["arvEndDate", ...HIV_COLUMNS.arvEndDate].map(columnKey);
    mapped.arvEndDate = isoMin(endColumns.flatMap(name => [raw.get(name), columns.get(name)]).map(value => normalizeDate(value, date1904)));
    mapped.deathDateInvalid = Boolean(row.deathDateInvalid || (clean(deathValue) && !mapped.deathDate));
    for (const field of ["cmnd", "cccd", "bhyt"]) mapped[field] = normalizeId(mapped[field]);
    for (const field of ["name", "patientCode", "status", "treatStatus", "facility", "risk", "deathCause",
      "permProvince", "permCommune", "permAddress", "curProvince", "curCommune", "curAddress"]) {
      mapped[field] = clean(mapped[field]);
    }
    mappedHiv.add(mapped);
    return mapped;
  }

  function sheetApi(explicit) {
    if (explicit) return explicit;
    if (typeof XLSX !== "undefined") return XLSX;
    if (typeof module !== "undefined" && typeof require === "function") return require("../../vendor/xlsx.js");
    throw new Error("Chưa có SheetJS để đọc hoặc tạo workbook.");
  }

  function table(workbook, sheet, required, xlsx, twoLevels = false) {
    const api = sheetApi(xlsx);
    const worksheet = workbook.Sheets[sheet];
    if (!worksheet?.["!ref"]) return null;
    const original = api.utils.decode_range(worksheet["!ref"]);
    // Dò theo số dòng Excel, kể cả khi vùng dữ liệu bắt đầu sau A1.
    if (original.s.r >= 30) return null;
    const range = { s: { r: 0, c: original.s.c }, e: original.e };
    const rows = api.utils.sheet_to_json(worksheet, { range, header: 1, raw: true, defval: "", blankrows: true });
    const headerIndex = rows.slice(0, 30).findIndex(row => {
      const names = new Set(row.map(key));
      return required.every(aliases => aliases.some(alias => names.has(key(alias))));
    });
    if (headerIndex < 0) return null;
    const base = rows[headerIndex];
    const next = rows[headerIndex + 1] || [];
    const hasSubheader = twoLevels && base.some((cell, i) => /dia chi (thuong tru|tam tru|hien tai)/.test(fold(cell)) &&
      ["tinh", "tinhtp"].includes(key(next[i])));
    const columns = new Map();
    let group = "";
    const merges = (worksheet["!merges"] || []).filter(merge => merge.s.r === headerIndex && merge.e.c > merge.s.c);
    base.forEach((head, index) => {
      if (head) group = /dia chi (thuong tru|tam tru|hien tai)/.test(fold(head)) ? key(head) : "";
      const child = key(next[index]);
      const absCol = index + range.s.c;
      if (merges.some(merge => absCol === merge.e.c + 1) && !head) group = "";
      const name = hasSubheader && group && ["tinh", "tinhtp", "huyen", "xa", "phuongxa", "diachi"].includes(child)
        ? group + child : key(head);
      if (name && !columns.has(name)) columns.set(name, index);
    });
    return {
      rows: rows.slice(headerIndex + (hasSubheader ? 2 : 1)).filter(row => row.some(v => v !== "")),
      get(row, ...aliases) {
        return first(...aliases.map(alias => row[columns.get(key(alias))]));
      },
    };
  }

  function sha256Hex(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const len = bytes.length;
    const bitLen = len * 8;
    const total = ((len + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(total);
    buf.set(bytes);
    buf[len] = 0x80;
    const view = new DataView(buf.buffer);
    view.setUint32(total - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(total - 4, bitLen >>> 0, false);
    const w = new Uint32Array(64);
    for (let offset = 0; offset < total; offset += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map(v => v.toString(16).padStart(8, "0")).join("");
  }

  function diagnoseMissingColumns(workbook, sheet, required, labels, xlsx) {
    const api = sheetApi(xlsx);
    const worksheet = workbook.Sheets[sheet];
    if (!worksheet?.["!ref"]) return "Sheet " + sheet + " trống hoặc không có dữ liệu.";
    const original = api.utils.decode_range(worksheet["!ref"]);
    if (original.s.r >= 30) return "Sheet " + sheet + " không có dòng tiêu đề trong 30 dòng đầu.";
    const range = { s: { r: 0, c: original.s.c }, e: { r: Math.min(original.e.r, 29), c: original.e.c } };
    const rows = api.utils.sheet_to_json(worksheet, { range, header: 1, raw: true, defval: "", blankrows: true });
    let bestMatched = -1;
    let bestMissing = labels.slice();
    for (const row of rows) {
      if (!row.some(v => clean(v) !== "")) continue;
      const names = new Set(row.map(key));
      const missing = [];
      let matched = 0;
      required.forEach((aliases, idx) => {
        if (aliases.some(alias => names.has(key(alias)))) matched++;
        else missing.push(labels[idx] || aliases[0]);
      });
      if (matched > bestMatched) {
        bestMatched = matched;
        bestMissing = missing;
      }
    }
    if (bestMatched < 0) return "Sheet " + sheet + " trống hoặc không có tiêu đề hợp lệ.";
    return "Sheet " + sheet + " thiếu cột bắt buộc: " + bestMissing.join(", ") + ".";
  }

  function extractLatentTbByUuid(workbook, xlsx) {
    const map = new Map();
    const api = sheetApi(xlsx);
    if (!workbook || !api) return map;
    const yesRe = /^(?:co|yes|true|1|x|hoan thanh|dang dieu tri|da dieu tri)$/;
    const doneRe = /^(?:hoan thanh|completed|da hoan thanh)$/;
    for (const sheetName of workbook.SheetNames || []) {
      const ws = workbook.Sheets[sheetName];
      if (!ws || !ws["!ref"]) continue;
      const rows = api.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" });
      const sheetFold = fold(sheetName);
      const isLtbiSheet = /lao tiem an|du phong lao|tpt|ltbi/.test(sheetFold);
      let headIdx = -1;
      for (let i = 0; i < Math.min(20, rows.length); i++) {
        const joined = rows[i].map(fold).join("|");
        if (/uuid/.test(joined) && (isLtbiSheet || /lao tiem an|du phong lao|dieu tri du phong|inh|3hp|tpt/.test(joined))) {
          headIdx = i;
          break;
        }
      }
      if (headIdx < 0) continue;
      const headers = rows[headIdx].map(fold);
      const uuidCol = headers.findIndex(h => /uuid/.test(h));
      if (uuidCol < 0) continue;
      const treatedCols = [];
      const doneCols = [];
      headers.forEach((h, idx) => {
        if (idx === uuidCol) return;
        if (/lao tiem an|du phong lao|inh|3hp|tpt/.test(h) || (isLtbiSheet && /dieu tri|ngay bat dau|phac do/.test(h))) {
          treatedCols.push(idx);
        }
        if (/hoan thanh|ket qua du phong|ngay ket thuc/.test(h) && (isLtbiSheet || /lao tiem an|du phong|inh|3hp|tpt/.test(h))) {
          doneCols.push(idx);
        }
      });
      if (!treatedCols.length) continue;
      for (let r = headIdx + 1; r < rows.length; r++) {
        const row = rows[r];
        const uuid = clean(row[uuidCol]).toLowerCase();
        if (!uuid) continue;
        const treated = treatedCols.some(c => {
          const v = fold(row[c]);
          return v && !unknown(v) && (yesRe.test(v) || /^\d{4}-\d{2}-\d{2}$/.test(v) || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v) || typeof row[c] === "number" || /inh|3hp|3rh/.test(v));
        });
        const completed = doneCols.some(c => {
          const v = fold(row[c]);
          return v && (doneRe.test(v) || typeof row[c] === "number" || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v));
        });
        if (treated || completed) {
          const prev = map.get(uuid) || { treated: false, completed: false };
          map.set(uuid, { treated: prev.treated || treated, completed: prev.completed || completed });
        }
      }
    }
    return map;
  }

  const UUID = ["Mã UUID của bệnh nhân", "Mã UUID", "UUID"];
  const CASE_CODE = ["Mã bệnh án", "Mã OPC"];
  const VISIT_DATE = ["Ngày khám", "Ngày khám cuối cùng", "Ngày khám gần nhất"];
  const APPOINTMENT = ["Ngày hẹn khám", "Ngày hẹn khám cuối cùng", "Ngày hẹn khám gần nhất"];
  const EPISODE_START = ["Ngày bắt đầu điều trị", "Ngày bắt đầu điều trị ARV"];
  const ARV_START = ["Ngày bắt đầu ĐT thuốc kháng HIV", "Ngày điều trị ARV lần đầu", "Ngày ARV"];
  const HMED_SHEETS = ["THONG_TIN_BENH_NHAN_", "DOT_DIEU_TRI", "LICH_SU_KHAM_", "XET_NGHIEM_", "DIEU_TRI_LAO_"];
  const isoMin = dates => dates.filter(Boolean).sort()[0] || "";
  const isoMax = dates => dates.filter(Boolean).sort().at(-1) || "";
  const yes = value => /^(co|yes|true|1|x)$/.test(fold(value));
  const uuidKey = value => clean(value).toLowerCase();

  function parseHmed(workbook, { xlsx, fileName = "" } = {}) {
    if (!workbook || !Array.isArray(workbook.SheetNames) || !workbook.SheetNames.length) {
      throw new Error("Tệp không phải bảng tính Excel hợp lệ hoặc không có sheet dữ liệu.");
    }
    const from = {};
    const sheetNames = new Map(workbook.SheetNames.map(sheet => [key(sheet), sheet]));
    const requirements = [
      [["Họ tên", "Họ và tên"], CASE_CODE],
      [UUID, EPISODE_START],
      [UUID, VISIT_DATE],
      [UUID, ["Loại xét nghiệm"]],
      [UUID, ["Ngày sàng lọc", "Có điều trị bệnh"]],
    ];
    const reqLabels = [
      ["Họ tên / Họ và tên", "Mã bệnh án / Mã OPC"],
      ["Mã UUID", "Ngày bắt đầu điều trị"],
      ["Mã UUID", "Ngày khám"],
      ["Mã UUID", "Loại xét nghiệm"],
      ["Mã UUID", "Ngày sàng lọc / Có điều trị bệnh"],
    ];
    const personActual = sheetNames.get(key(HMED_SHEETS[0]));
    if (!personActual) throw new Error("HMED thiếu sheet bắt buộc THONG_TIN_BENH_NHAN_.");
    HMED_SHEETS.forEach((sheet, index) => {
      const actual = sheetNames.get(key(sheet));
      if (!actual) return;
      const data = table(workbook, actual, requirements[index], xlsx, index === 0);
      if (!data) throw new Error(diagnoseMissingColumns(workbook, actual, requirements[index], reqLabels[index], xlsx));
      from[sheet] = { ...data, sheet: actual };
    });
    const [person, episodes, visits, labs, tb] = HMED_SHEETS.map(sheet => from[sheet]);
    const ltbiMap = extractLatentTbByUuid(workbook, xlsx);
    const srcName = clean(fileName);
    const date1904 = !!workbook.Workbook?.WBProps?.date1904;
    const date = value => normalizeDate(value, date1904);
    const episode = get => ({
      patientType: clean(get("Loại bệnh nhân", "Loại bệnh nhân ARV")),
      startDate: date(get(...EPISODE_START)), firstArvDate: date(get(...ARV_START)),
      endDate: date(get("Ngày kết thúc điều trị", "Ngày kết thúc điều trị ARV")),
      endReason: clean(get("Lý do kết thúc điều trị")), lastVisitDate: date(get(...VISIT_DATE)),
      nextVisitDate: date(get(...APPOINTMENT)), transferFromDate: date(get("Ngày chuyển đến cơ sở hiện tại")),
      transferToFacility: clean(get("Cơ sở chuyển đi")), facility: clean(get("Cơ sở", "Tên cơ sở")),
      province: clean(get("Tỉnh", "Tên tỉnh")), regimen: clean(get("Phác đồ hiện tại", "Phác đồ điều trị hiện tại")),
      initialRegimen: clean(get("Phác đồ ban đầu")), vl: clean(get("Tải lượng virut gần nhất", "Tải lượng virus gần nhất")),
      cd4: clean(get("CD4 gần nhất")), dxDate: date(get("Ngày khẳng định HIV", "Ngày XNKĐ")),
      vlDate: date(get(...HIV_COLUMNS.vlDate)), bhytExpiry: date(get("Ngày hết hạn BHYT")),
    });
    const indexByUuid = (source, mapRow) => {
      const index = new Map();
      if (!source) return index;
      for (const row of source.rows) {
        const get = (...aliases) => source.get(row, ...aliases);
        const uuid = uuidKey(get(...UUID));
        if (!uuid) continue;
        const parsed = mapRow(get);
        if (!parsed) continue;
        if (!index.has(uuid)) index.set(uuid, []);
        index.get(uuid).push(parsed);
      }
      return index;
    };
    const byEpisode = indexByUuid(episodes, episode);
    const byVisit = indexByUuid(visits, get => ({
      date: date(get(...VISIT_DATE)), startDate: date(get(...EPISODE_START)),
      nextDate: date(get(...APPOINTMENT)), regimen: clean(get("Phác đồ điều trị mới", "Phác đồ điều trị cũ")),
      screened: /^(am tinh|duong tinh|co|da sang loc)$/.test(fold(get("Sàng lọc lao"))),
    }));
    const byLab = indexByUuid(labs, get => {
      const type = fold(get("Loại xét nghiệm"));
      if (!/tai luong|tlvr/.test(type)) return null;
      return {
        date: date(get("Ngày có kết quả xét nghiệm")) || date(get("Ngày xét nghiệm")) ||
          date(get("Ngày lấy mẫu")) || date(get("Ngày khám")),
        result: clean(get("Kết quả xét nghiệm")), detail: clean(get("Kết quả xét nghiệm chi tiết")),
      };
    });
    const byTb = indexByUuid(tb, get => ({
      screened: !!date(get("Ngày sàng lọc")) || !unknown(get("Kết quả sàng lọc lao")),
      treated: yes(get("Có điều trị bệnh")) || !!date(get("Ngày bắt đầu điều trị lao")),
    }));
    const latest = (items, order) => items.slice().sort((a, b) => order(a).localeCompare(order(b))).at(-1);
    const allVisitDates = visits ? visits.rows.map(row => date(visits.get(row, ...VISIT_DATE))) : [];
    const uuidCounts = new Map();
    const uuidsWithEpisode = new Set();
    for (const row of person.rows) {
      const uuid = uuidKey(person.get(row, ...UUID));
      if (!uuid) continue;
      uuidCounts.set(uuid, (uuidCounts.get(uuid) || 0) + 1);
      if (person.get(row, "Loại bệnh nhân", ...EPISODE_START, "Lý do kết thúc điều trị")) uuidsWithEpisode.add(uuid);
    }
    const patients = [];
    for (const row of person.rows) {
      const get = (...aliases) => person.get(row, ...aliases);
      if (!get(...UUID, ...CASE_CODE, "Họ và tên", "Họ tên")) continue;
      const uuid = uuidKey(get(...UUID));
      const base = episode(get);
      const duplicateUuid = (uuidCounts.get(uuid) || 0) > 1;
      const sharedHistory = duplicateUuid && uuidsWithEpisode.has(uuid) && !base.patientType && !base.startDate && !base.endReason;
      const history = sharedHistory ? [] : byEpisode.get(uuid) || [];
      const lastEpisode = latest(history, e =>
        [e.startDate || e.transferFromDate || e.firstArvDate || e.lastVisitDate || e.endDate, e.endDate || e.lastVisitDate].join("|"));
      const visitHistory = sharedHistory ? [] : byVisit.get(uuid) || [];
      const episodeVisits = visitHistory.filter(v => v.date && (!lastEpisode?.startDate ||
        (v.date >= lastEpisode.startDate && (!v.startDate || v.startDate === lastEpisode.startDate))));
      const lastVisit = latest(episodeVisits, v => v.date);
      const viralLoads = sharedHistory ? [] : (byLab.get(uuid) || []).slice();
      appendSummaryVL(viralLoads, base);
      for (const item of history) appendSummaryVL(viralLoads, item);
      const lastVL = latest(viralLoads, lab => lab.date);
      const tbHistory = sharedHistory ? [] : byTb.get(uuid) || [];
      const current = lastEpisode || base;
      const lastVisitDate = isoMax([current.lastVisitDate, base.lastVisitDate, lastVisit?.date]);
      // Ghép ngày hẹn với lần khám tương ứng, tránh lấy hẹn của đợt cũ.
      const nextVisitDate = lastVisit?.date === lastVisitDate && lastVisit
        ? lastVisit.nextDate || (current.lastVisitDate === lastVisitDate ? current.nextVisitDate : "") ||
          (base.lastVisitDate === lastVisitDate ? base.nextVisitDate : "")
        : first(current.lastVisitDate === lastVisitDate ? current.nextVisitDate : "",
          base.lastVisitDate === lastVisitDate ? base.nextVisitDate : "");
      const address = (type, field) => clean(get(
        "Địa chỉ " + type + " (2 Cấp) " + field, "Địa chỉ " + type + " (3 Cấp) " + field,
        field + " " + type, ...(field === "Tỉnh" ? ["Tỉnh/TP " + type] : field === "Xã" ? ["Phường/Xã " + type] : [])));
      const area = type => {
        const levels = ["2", "3"].map(level => ["Tỉnh", "Xã", "Địa chỉ"].map(field => valueOrBlank(get(
          "Địa chỉ " + type + " (" + level + " Cấp) " + field))));
        // Chọn cặp tỉnh và xã cùng cấp trước khi xét địa chỉ chưa đầy đủ.
        const chosen = levels.find(([province, commune]) => province && commune) ||
          levels.find(([province, commune, detail]) => province || commune || detail);
        return chosen || ["Tỉnh", "Xã", "Địa chỉ"].map(field => address(type, field));
      };
      const [permProvince, permCommune, permAddress] = area("thường trú");
      const [curProvince, curCommune, curAddress] = area("tạm trú");
      const name = clean(get("Họ tên", "Họ và tên"));
      const sex = countrySex(get("Giới tính", "Giới"));
      const birthYear = normalizeBirthYear(get("Năm sinh"), get("Ngày sinh", "Ngày tháng năm sinh"), date1904);
      const id = normalizeId(get("CMND/CCCD", "CCCD/CMND", "Số CCCD", "Số CMND"));
      const idCheck = validateIdOpc(id, sex, birthYear);
      const hasEpisode = Boolean(lastEpisode || base.patientType || base.startDate || base.endDate || base.endReason || base.firstArvDate || (!episodes && lastVisit));
      const firstArvDate = isoMin([base.firstArvDate, ...history.map(e => e.firstArvDate)]) ||
        isoMin([base.startDate, ...history.map(e => e.startDate)]);
      const ltbi = uuid ? ltbiMap.get(uuid) : null;
      patients.push({
        idx: patients.length, caseCode: clean(get(...CASE_CODE)), uuid, duplicateUuid, name, sex, birthYear, id, idCheck,
        cccd: idCheck.kind === "CCCD12" ? id : "", cmnd: idCheck.kind === "CMND9" ? id : "",
        bhyt: normalizeId(get("Số thẻ BHYT", "Thẻ BHYT")), bhytExpiry: base.bhytExpiry,
        permProvince, permCommune, permAddress, curProvince, curCommune, curAddress,
        facility: current.facility || base.facility, province: current.province || base.province,
        dxDate: current.dxDate || base.dxDate, dxFacility: clean(get("Nơi khẳng định HIV")),
        risk: clean(get("Nhóm đối tượng")), patientType: current.patientType || base.patientType,
        firstPatientType: (history.find(e => e.startDate === firstArvDate) || {}).patientType || base.patientType || current.patientType,
        hasEpisode, firstArvDate, arvDate: current.transferFromDate || current.startDate || firstArvDate, endDate: current.endDate,
        endReason: current.endReason, transferFromDate: current.transferFromDate || base.transferFromDate,
        transferToFacility: current.transferToFacility,
        lastVisitDate, nextVisitDate,
        regimen: (lastVisit?.date === lastVisitDate ? lastVisit?.regimen : "") || current.regimen || base.regimen ||
          current.initialRegimen || clean(get("Phác đồ đang ĐT tại CS trước")),
        cd4: current.cd4 || base.cd4, vl: current.vl || base.vl, vlDate: current.vlDate || base.vlDate, lastVL, viralLoads,
        tbScreened: tbHistory.some(record => record.screened) || visitHistory.some(v => v.screened),
        tbTreated: yes(get("Đang điều trị lao")) || !!date(get("Ngày bắt đầu ĐT lao lần đầu")) || tbHistory.some(record => record.treated),
        ...(ltbi ? { ltbiTreated: Boolean(ltbi.treated), ltbiCompleted: Boolean(ltbi.completed) } : {}),
        episodeHistory: history.length ? history : hasEpisode ? [base] : [],
        visits: visitHistory, visitDates: visitHistory.map(v => v.date).filter(Boolean),
        sourceFile: srcName ? [srcName] : [],
      });
      allVisitDates.push(base.lastVisitDate, ...history.map(e => e.lastVisitDate));
    }
    const unique = field => [...new Set(patients.map(p => p[field]).filter(Boolean))].sort();
    const maxVisitDate = isoMax(allVisitDates);
    Object.defineProperty(patients, "maxVisitDate", { value: maxVisitDate, configurable: true });
    for (const patient of patients) Object.defineProperty(patient, "maxVisitDate", { value: maxVisitDate, configurable: true });
    return { patients, meta: {
      facilities: unique("facility"), provinces: unique("province"), maxVisitDate,
      sheetsFound: Object.values(from).map(source => source.sheet),
      fileName: srcName,
      files: srcName ? [srcName] : [],
    }};
  }

  function appendSummaryVL(labs, source) {
    if (source.vlDate && (!unknown(source.vl) || clean(source.vl) === "0")) labs.push({ date: source.vlDate, result: source.vl });
  }

  function episodeRank(item) {
    const hasEp = item.hasEpisode ?? Boolean(
      item.patientType || item.startDate || item.transferFromDate || item.arvDate ||
      item.endDate || item.endReason || item.lastVisitDate || item.firstArvDate
    );
    const begin = normalizeDate(item.transferFromDate || item.startDate || item.arvDate || item.firstArvDate) ||
      normalizeDate(item.lastVisitDate || item.endDate);
    const activity = isoMax([normalizeDate(item.lastVisitDate), normalizeDate(item.endDate), begin]);
    const notTransferOut = /chuyen di/.test(fold(item.endReason)) ? 0 : 1;
    const hasEndReason = item.endReason ? 1 : 0;
    return [Number(hasEp), begin, activity, notTransferOut, hasEndReason].join("|");
  }

  const TRANSFER_KEY_ORDER = [
    ["cccd", "CCCD"],
    ["cmnd", "CMND"],
    ["bhyt", "BHYT"],
    ["demoDx", "HT+NS+Giới+XNKĐ"],
  ];
  const SUSPECTED_REASON_ORDER = [
    "khớp nhiều hồ sơ",
    "mâu thuẫn thông tin",
    "đợt điều trị chồng lấn",
    "cùng cơ sở",
    "thiếu thông tin cơ sở",
    "thiếu mốc thời gian",
    "khớp mơ hồ theo địa chỉ",
  ];
  const TRANSFER_TOLERANCE_DAYS = 30;

  function formatHmedSummary(meta, totalPatients, explicitFileCount) {
    const m = meta || {};
    const nf = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
    const fmt = v => nf.format(Math.round(Number(v || 0)));
    const fileCount = explicitFileCount != null
      ? Number(explicitFileCount)
      : (Array.isArray(m.fileEntries) && m.fileEntries.length) || Number(m.fileCount || 0) || (Array.isArray(m.files) ? m.files.length : 0) || (totalPatients ? 1 : 0);
    const mergedCount = Number(m.mergedPatientsCount || 0);
    const transferCount = Number(m.transferMergedCount || 0);
    const byKey = m.transferMergedByKey || {};
    const keyParts = TRANSFER_KEY_ORDER
      .filter(([id]) => Number(byKey[id] || 0) > 0)
      .map(([id, label]) => label + " " + fmt(byKey[id]));
    const transferPart = "nối " + fmt(transferCount) + " ca chuyển OPC" + (keyParts.length ? " (" + keyParts.join(" · ") + ")" : "");
    const suspectedCount = Number(m.suspectedDuplicates || 0);
    const byReason = m.suspectedByReason || {};
    const seenReasons = new Set(SUSPECTED_REASON_ORDER);
    const orderedReasons = [
      ...SUSPECTED_REASON_ORDER,
      ...Object.keys(byReason).filter(r => !seenReasons.has(r)).sort(),
    ];
    const reasonParts = orderedReasons
      .filter(r => Number(byReason[r] || 0) > 0)
      .map(r => r + " " + fmt(byReason[r]));
    const suspectedPart = fmt(suspectedCount) + " nghi trùng" + (reasonParts.length ? " (" + reasonParts.join(" · ") + ")" : "");
    return "Đã nạp " + fmt(fileCount) + " file · " + fmt(totalPatients) + " bệnh nhân · gộp " +
      fmt(mergedCount) + " bệnh nhân trùng giữa các file · " + transferPart + " · " + suspectedPart;
  }

  function validBhytOf(value) {
    const bhyt = normalizeId(value);
    if (!bhyt || bhyt.length < 8 || !/^[A-Z0-9]+$/.test(bhyt) || !/\d/.test(bhyt) || /^(.)\1+$/.test(bhyt)) return "";
    return bhyt;
  }

  function mergeHmed(sources, { dedupWithinFile = true } = {}) {
    const sourceList = Array.isArray(sources) ? sources.filter(Boolean) : [];
    const fileNames = sourceList.map((source, si) =>
      clean(source.fileName || source.meta?.fileName || (Array.isArray(source.meta?.files) && source.meta.files[0]) || "") ||
      ("File " + (si + 1)));
    const entries = [];
    sourceList.forEach((source, srcIdx) => {
      const fName = fileNames[srcIdx];
      for (const row of source.patients || []) {
        entries.push({ row, srcIdx, fileName: fName });
      }
    });
    const emptyTransferByKey = () => ({ cccd: 0, cmnd: 0, bhyt: 0, demoDx: 0 });
    if (!entries.length) {
      const emptyPatients = [];
      Object.defineProperty(emptyPatients, "maxVisitDate", { value: "", configurable: true });
      return {
        patients: emptyPatients,
        meta: {
          facilities: [], provinces: [], sheetsFound: [], maxVisitDate: "", minMaxVisitDate: "",
          maxDateSpreadDays: 0, dateSpreadWarning: false, fileCount: sourceList.length, files: fileNames,
          duplicateRows: 0, withinFileDuplicateRows: 0, mergedPatientsCount: 0, crossFileDuplicateRows: 0,
          transferMergedCount: 0, transferMergedByKey: emptyTransferByKey(),
          suspectedDuplicates: 0, suspectedByReason: {}, suspectedGroups: [],
        },
      };
    }

    const parent = entries.map((_, i) => i);
    const srcSets = entries.map(entry => new Set([entry.srcIdx]));
    const facSets = entries.map(({ row }) => {
      const fk = key(row.facility);
      return fk ? new Set([fk]) : new Set();
    });
    const root = index => {
      while (parent[index] !== index) {
        parent[index] = parent[parent[index]];
        index = parent[index];
      }
      return index;
    };
    const disjointSets = (a, b) => {
      for (const v of a) if (b.has(v)) return false;
      return true;
    };
    const sameOpcCompatible = (ra, rb) => {
      if (!facSets[ra].size || !facSets[rb].size) return true;
      for (const f of facSets[ra]) {
        if (!facSets[rb].has(f)) return false;
      }
      return facSets[ra].size === facSets[rb].size;
    };
    const unite = (a, b, allowSameFile, requireSameOpc = false) => {
      const ra = root(a);
      const rb = root(b);
      if (ra === rb) return false;
      if (!allowSameFile && !disjointSets(srcSets[ra], srcSets[rb])) return false;
      if (requireSameOpc && !sameOpcCompatible(ra, rb)) return false;
      parent[rb] = ra;
      for (const v of srcSets[rb]) srcSets[ra].add(v);
      for (const f of facSets[rb]) facSets[ra].add(f);
      return true;
    };

    // Bước 1 — Gộp trong cùng một OPC: UUID (cùng OPC) hoặc (Cơ sở + Mã bệnh án).
    // Khi bệnh nhân chuyển OPC, HMED tạo UUID mới nên UUID chỉ định danh trong cùng một OPC.
    const byKey = new Map();
    entries.forEach(({ row }, i) => {
      const facKey = key(row.facility);
      const keys = [
        row.uuid && "u:" + uuidKey(row.uuid),
        row.caseCode && facKey && "c:" + JSON.stringify([facKey, clean(row.caseCode).toUpperCase()]),
      ];
      for (const id of keys.filter(Boolean)) {
        if (!byKey.has(id)) byKey.set(id, []);
        const list = byKey.get(id);
        for (const prev of list) {
          if (unite(prev, i, dedupWithinFile, true)) break;
        }
        list.push(i);
      }
    });

    // Bước 2 — Nối ca chuyển OPC (giữa các file và cả trong cùng một file khi dedupWithinFile=true)
    // theo thứ tự ưu tiên khóa: 1) CCCD 12 số hợp lệ; 2) CMND 9 hoặc 12 số hợp lệ;
    // 3) số thẻ BHYT (chuẩn hóa); 4) họ tên chuẩn hóa + năm sinh + giới + ngày XNKĐ.
    const describeOpcCluster = list => {
      const facSet = new Set();
      const names = new Set();
      const sexes = new Set();
      const years = new Set();
      const validCccds = new Set();
      const validCmnds = new Set();
      const validBhyts = new Set();
      const demoDxKeys = new Set();
      const rawIds = new Set();
      const srcSet = new Set();
      let hasEpisode = false;
      const epStarts = [];
      const firstArvDates = [];
      const endDates = [];
      const visitDates = [];
      let latestEp = null;
      let latestEpRank = "";

      for (const { row, srcIdx } of list) {
        srcSet.add(srcIdx);
        const fk = key(row.facility);
        if (fk) facSet.add(fk);
        const nk = unknown(row.name) ? "" : key(row.name);
        if (nk) names.add(nk);
        const sx = countrySex(row.sex);
        if (sx) sexes.add(sx);
        const by = normalizeBirthYear(row.birthYear, row.birthDate);
        if (by != null) years.add(by);

        const idCandidates = [...new Set([row.cccd, row.cmnd, row.id].map(normalizeId).filter(Boolean))];
        for (const id of idCandidates) {
          if (/^\d{12}$/.test(id) && !/^(\d)\1{11}$/.test(id)) {
            rawIds.add(id);
            const chk = row.idCheck && row.id === id ? row.idCheck : validateIdOpc(id, sx, by);
            if (chk.kind === "CCCD12" && chk.flags.length === 0) validCccds.add(id);
            else validCmnds.add(id);
          } else if (/^\d{9}$/.test(id) && !/^(\d)\1{8}$/.test(id)) {
            rawIds.add(id);
            validCmnds.add(id);
          }
        }

        const bhyt = validBhytOf(row.bhyt);
        if (bhyt) validBhyts.add(bhyt);

        const dx = normalizeDate(row.dxDate);
        if (nk && by != null && sx && dx) {
          demoDxKeys.add(JSON.stringify([nk, by, sx, dx]));
        }

        const eps = Array.isArray(row.episodeHistory) && row.episodeHistory.length
          ? row.episodeHistory
          : (row.hasEpisode || row.patientType || row.arvDate || row.transferFromDate || row.endDate || row.endReason || row.lastVisitDate || row.firstArvDate)
            ? [row]
            : [];
        if (eps.length || row.hasEpisode) hasEpisode = true;
        for (const ep of eps) {
          const rnk = episodeRank(ep);
          if (!latestEp || rnk.localeCompare(latestEpRank) > 0) {
            latestEp = ep;
            latestEpRank = rnk;
          }
          const st = normalizeDate(ep.transferFromDate || ep.startDate || ep.arvDate);
          if (st) epStarts.push(st);
          const fa = normalizeDate(ep.firstArvDate);
          if (fa) firstArvDates.push(fa);
          const ed = normalizeDate(ep.endDate);
          if (ed) endDates.push(ed);
          const lv = normalizeDate(ep.lastVisitDate);
          if (lv) visitDates.push(lv);
        }
        const rowStart = normalizeDate(row.transferFromDate || row.arvDate);
        if (rowStart) epStarts.push(rowStart);
        const rowFirstArv = normalizeDate(row.firstArvDate);
        if (rowFirstArv) firstArvDates.push(rowFirstArv);
        const rowEnd = normalizeDate(row.endDate);
        if (rowEnd) endDates.push(rowEnd);
        const rowLv = normalizeDate(row.lastVisitDate);
        if (rowLv) visitDates.push(rowLv);
        for (const vd of row.visitDates || []) {
          const d = normalizeDate(vd);
          if (d) visitDates.push(d);
        }
        for (const v of row.visits || []) {
          const d = normalizeDate(v?.date);
          if (d) visitDates.push(d);
        }
      }

      const facility = facSet.size === 1 ? [...facSet][0] : "";
      const beginDate = isoMin(epStarts) || isoMin(firstArvDates) || isoMin(visitDates) || isoMin(endDates);
      const latestEndReason = latestEp ? clean(latestEp.endReason) : "";
      const isTransferOut = /chuyen di/.test(fold(latestEndReason));
      const latestEndDate = latestEp ? normalizeDate(latestEp.endDate) : "";
      const latestVisitDate = isoMax(visitDates);
      const endDate = isoMax([latestEndDate, ...endDates, latestVisitDate]) || beginDate;

      return {
        facility, facSet, srcSet, names, sexes, years,
        validCccds, validCmnds, validBhyts, demoDxKeys, rawIds,
        hasEpisode, beginDate, endDate, latestEndDate, latestVisitDate, latestEndReason, isTransferOut,
      };
    };

    const baseGroups = new Map();
    entries.forEach((entry, i) => {
      const r = root(i);
      if (!baseGroups.has(r)) baseGroups.set(r, []);
      baseGroups.get(r).push(entry);
    });

    const groupStints = new Map();
    for (const [r, list] of baseGroups) {
      groupStints.set(r, [describeOpcCluster(list)]);
    }
    const groupTransferKey = new Map();
    const blockedPairs = new Set();
    const rejectedCandidates = [];

    const pairId = (a, b) => (a < b ? a + "|" + b : b + "|" + a);
    const hasBlockedPair = roots => {
      for (let i = 0; i < roots.length; i++) {
        for (let j = i + 1; j < roots.length; j++) {
          if (blockedPairs.has(pairId(roots[i], roots[j]))) return true;
        }
      }
      return false;
    };
    const markBlocked = roots => {
      for (let i = 0; i < roots.length; i++) {
        for (let j = i + 1; j < roots.length; j++) {
          blockedPairs.add(pairId(roots[i], roots[j]));
        }
      }
    };

    const validStintPair = (oldS, newS) => {
      if (!oldS.hasEpisode && !newS.hasEpisode) return false;
      if (!oldS.hasEpisode && !oldS.beginDate && !oldS.endDate) return true;
      if (!oldS.beginDate || !oldS.endDate || !newS.beginDate || !newS.endDate) return false;
      const endVsStart = daysBetween(newS.beginDate, oldS.endDate);
      const startVsStart = daysBetween(newS.beginDate, oldS.beginDate);
      const endVsEnd = daysBetween(newS.endDate, oldS.endDate);
      return endVsStart <= TRANSFER_TOLERANCE_DAYS && startVsStart <= TRANSFER_TOLERANCE_DAYS && endVsEnd <= TRANSFER_TOLERANCE_DAYS;
    };

    const stintSortKey = s => [
      Number(s.hasEpisode),
      s.beginDate || "",
      s.endDate || "",
      s.isTransferOut ? "0" : "1",
    ].join("|");

    const validateTransferGroup = (roots, allStints) => {
      // Kiểm tra nếu !dedupWithinFile thì các cụm nguồn phải đến từ các file rời nhau.
      if (!dedupWithinFile) {
        const seenSrc = new Set();
        for (const r of roots) {
          for (const s of srcSets[r]) {
            if (seenSrc.has(s)) return { ok: false, reason: roots.length >= 3 ? "khớp nhiều hồ sơ" : "cùng cơ sở" };
            seenSrc.add(s);
          }
        }
      }

      // Kiểm tra mâu thuẫn họ tên, giới tính, năm sinh, CCCD12 hợp lệ và BHYT hợp lệ.
      const names = new Set();
      const sexes = new Set();
      const years = new Set();
      const cccds = new Set();
      const bhyts = new Set();
      for (const s of allStints) {
        for (const v of s.names) names.add(v);
        for (const v of s.sexes) sexes.add(v);
        for (const v of s.years) years.add(v);
        for (const v of s.validCccds) cccds.add(v);
        for (const v of s.validBhyts) bhyts.add(v);
      }
      const hasConflict = names.size > 1 || sexes.size > 1 || years.size > 1 || cccds.size > 1 || bhyts.size > 1;

      // Kiểm tra cơ sở: mỗi cụm phải có tên cơ sở và đôi một khác nhau.
      const facs = new Set();
      let missingFac = false;
      let duplicateFac = false;
      for (const s of allStints) {
        if (!s.facility) { missingFac = true; continue; }
        if (facs.has(s.facility)) duplicateFac = true;
        facs.add(s.facility);
      }

      // Nếu khớp từ 3 cụm trở lên: chỉ gộp khi là một chuỗi chuyển nhiều lần có thứ tự rõ ràng.
      if (allStints.length >= 3) {
        if (hasConflict) return { ok: false, reason: "mâu thuẫn thông tin" };
        if (duplicateFac || missingFac) return { ok: false, reason: "khớp nhiều hồ sơ" };
        const ordered = allStints.slice().sort((a, b) => stintSortKey(a).localeCompare(stintSortKey(b)));
        let validChain = true;
        for (let i = 0; i < ordered.length; i++) {
          const cur = ordered[i];
          if (!cur.hasEpisode || !cur.beginDate || !cur.endDate) { validChain = false; break; }
          if (i < ordered.length - 1) {
            const nxt = ordered[i + 1];
            if (!cur.isTransferOut) { validChain = false; break; }
            if (!(cur.beginDate < nxt.beginDate)) { validChain = false; break; }
            if (daysBetween(nxt.beginDate, cur.endDate) > TRANSFER_TOLERANCE_DAYS) { validChain = false; break; }
            if (cur.endDate > nxt.endDate) { validChain = false; break; }
          }
        }
        return validChain ? { ok: true } : { ok: false, reason: "khớp nhiều hồ sơ" };
      }

      // Đúng 2 cụm bệnh nhân.
      if (hasConflict) return { ok: false, reason: "mâu thuẫn thông tin" };
      if (duplicateFac) return { ok: false, reason: "cùng cơ sở" };
      if (missingFac) return { ok: false, reason: "thiếu thông tin cơ sở" };

      const [s0, s1] = allStints;
      if (!s0.hasEpisode && !s1.hasEpisode) return { ok: false, reason: "thiếu mốc thời gian" };
      if ((s0.hasEpisode && (!s0.beginDate || !s0.endDate)) || (s1.hasEpisode && (!s1.beginDate || !s1.endDate))) {
        return { ok: false, reason: "thiếu mốc thời gian" };
      }
      if (validStintPair(s0, s1) || validStintPair(s1, s0)) {
        return { ok: true };
      }
      return { ok: false, reason: "đợt điều trị chồng lấn" };
    };

    const transferPasses = [
      { id: "cccd", prop: "validCccds" },
      { id: "cmnd", prop: "validCmnds" },
      { id: "bhyt", prop: "validBhyts" },
      { id: "demoDx", prop: "demoDxKeys" },
    ];

    for (const pass of transferPasses) {
      const byVal = new Map();
      for (const [r, stints] of groupStints) {
        const live = root(r);
        if (live !== r) continue;
        const vals = new Set();
        for (const s of stints) for (const v of s[pass.prop]) vals.add(v);
        for (const v of vals) {
          if (!byVal.has(v)) byVal.set(v, new Set());
          byVal.get(v).add(live);
        }
      }
      for (const rootSet of byVal.values()) {
        const roots = [...new Set([...rootSet].map(root))].sort((a, b) => a - b);
        if (roots.length < 2) continue;
        if (!dedupWithinFile) {
          const allSrc = new Set();
          for (const r of roots) for (const s of srcSets[r]) allSrc.add(s);
          if (allSrc.size < 2) continue;
        }
        if (hasBlockedPair(roots)) continue;

        const allStints = roots.flatMap(r => groupStints.get(r) || []);
        const verdict = validateTransferGroup(roots, allStints);
        if (!verdict.ok) {
          markBlocked(roots);
          rejectedCandidates.push({ memberRoots: roots, reason: verdict.reason });
          continue;
        }
        const existingKey = roots.map(r => groupTransferKey.get(r)).find(Boolean) || pass.id;
        let anchor = roots[0];
        for (let k = 1; k < roots.length; k++) {
          const target = root(roots[k]);
          anchor = root(anchor);
          if (anchor === target) continue;
          const mergedStints = [...(groupStints.get(anchor) || []), ...(groupStints.get(target) || [])];
          parent[target] = anchor;
          for (const v of srcSets[target]) srcSets[anchor].add(v);
          for (const f of facSets[target]) facSets[anchor].add(f);
          groupStints.set(anchor, mergedStints);
          groupStints.delete(target);
          groupTransferKey.delete(target);
        }
        groupTransferKey.set(root(anchor), existingKey);
      }
    }

    const groups = new Map();
    entries.forEach((entry, i) => {
      const id = root(i);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(entry);
    });

    const dedupBy = (items, sigFn) => {
      const seen = new Map();
      const out = [];
      for (const item of items) {
        if (!item) continue;
        const sig = sigFn(item);
        if (!seen.has(sig)) {
          seen.set(sig, item);
          out.push(item);
        }
      }
      return out;
    };

    const patientSrcSets = [];
    const rootToPatientIdx = new Map();
    let mergedPatientsCount = 0;
    let withinFileDuplicateRows = 0;
    let crossFileDuplicateRows = 0;
    let transferMergedCount = 0;
    const transferMergedByKey = emptyTransferByKey();

    const compareRankedRows = (a, b) => {
      const [rankA, rowA] = a;
      const [rankB, rowB] = b;
      const outA = /chuyen di/.test(fold(rowA.endReason));
      const outB = /chuyen di/.test(fold(rowB.endReason));
      if (outA !== outB) {
        const actA = isoMax([normalizeDate(rowA.lastVisitDate), normalizeDate(rowA.endDate), normalizeDate(rowA.transferFromDate || rowA.arvDate)]);
        const actB = isoMax([normalizeDate(rowB.lastVisitDate), normalizeDate(rowB.endDate), normalizeDate(rowB.transferFromDate || rowB.arvDate)]);
        if (outA && !outB && actB && (!actA || actB >= actA)) return 1;
        if (outB && !outA && actA && (!actB || actA >= actB)) return -1;
      }
      return rankB.localeCompare(rankA);
    };

    const patients = [...groups.entries()].map(([compRoot, group], idx) => {
      rootToPatientIdx.set(compRoot, idx);
      const transferKey = groupTransferKey.get(compRoot) || "";
      if (transferKey) {
        transferMergedCount++;
        transferMergedByKey[transferKey] = (transferMergedByKey[transferKey] || 0) + 1;
      }
      const srcIdxSet = new Set(group.map(g => g.srcIdx));
      patientSrcSets.push(srcIdxSet);
      const bySrcCount = new Map();
      for (const g of group) bySrcCount.set(g.srcIdx, (bySrcCount.get(g.srcIdx) || 0) + 1);
      for (const c of bySrcCount.values()) if (c > 1) withinFileDuplicateRows += c - 1;
      if (srcIdxSet.size >= 2) {
        mergedPatientsCount++;
        crossFileDuplicateRows += srcIdxSet.size - 1;
      }

      const sourceFile = [...new Set(
        group
          .slice()
          .sort((a, b) => a.srcIdx - b.srcIdx)
          .flatMap(g => (Array.isArray(g.row.sourceFile) && g.row.sourceFile.length ? g.row.sourceFile : [g.fileName]))
          .filter(Boolean),
      )];

      const ranked = group.map(g => [episodeRank(g.row), g.row]).sort(compareRankedRows);
      const sameFileMerged = [...bySrcCount.values()].some(c => c > 1);
      const row = {
        ...ranked[0][1],
        idx,
        duplicateUuid: group.some(g => Boolean(g.row.duplicateUuid)) || (!transferKey && sameFileMerged),
        sourceFile,
      };

      // Ưu tiên giấy tờ hợp lệ nhất (CCCD 12 số hợp lệ > CMND 9 số > giá trị khác).
      const idPriority = p => {
        const val = normalizeId(p.id || p.cccd || p.cmnd);
        if (!val) return 0;
        const chk = validateIdOpc(val, p.sex || row.sex, p.birthYear || row.birthYear);
        if (chk.kind === "CCCD12" && chk.flags.length === 0) return 3;
        if (chk.kind === "CMND9") return 2;
        return 1;
      };
      let bestIdPri = idPriority(row);
      for (const [, other] of ranked.slice(1)) {
        const pri = idPriority(other);
        if (pri > bestIdPri) {
          row.id = normalizeId(other.id || other.cccd || other.cmnd);
          bestIdPri = pri;
        }
        for (const field of [
          "uuid", "caseCode", "name", "sex", "birthYear", "bhyt", "bhytExpiry", "dxDate", "dxFacility", "risk",
          "permProvince", "permCommune", "permAddress", "curProvince", "curCommune", "curAddress",
        ]) {
          if (!row[field] && other[field]) row[field] = other[field];
        }
      }
      row.idCheck = validateIdOpc(row.id, row.sex, row.birthYear);
      row.cccd = row.idCheck.kind === "CCCD12" ? row.id : "";
      row.cmnd = row.idCheck.kind === "CMND9" ? row.id : "";

      // Gộp và khử trùng lịch sử đợt điều trị, lần khám và TLVR.
      const rawEpisodes = group.flatMap(g => {
        if (Array.isArray(g.row.episodeHistory) && g.row.episodeHistory.length) return g.row.episodeHistory;
        return g.row.hasEpisode ? [{
          patientType: g.row.patientType || "",
          startDate: g.row.arvDate || g.row.firstArvDate || "",
          firstArvDate: g.row.firstArvDate || "",
          endDate: g.row.endDate || "",
          endReason: g.row.endReason || "",
          lastVisitDate: g.row.lastVisitDate || "",
          nextVisitDate: g.row.nextVisitDate || "",
          transferFromDate: g.row.transferFromDate || "",
          transferToFacility: g.row.transferToFacility || "",
          facility: g.row.facility || "",
          province: g.row.province || "",
          regimen: g.row.regimen || "",
          vl: g.row.vl || "",
          vlDate: g.row.vlDate || "",
          dxDate: g.row.dxDate || "",
        }] : [];
      });
      row.episodeHistory = dedupBy(rawEpisodes, e => [
        normalizeDate(e.startDate), normalizeDate(e.transferFromDate), normalizeDate(e.endDate),
        fold(e.endReason), normalizeDate(e.lastVisitDate), normalizeDate(e.nextVisitDate),
        key(e.facility), fold(e.patientType),
      ].join("|")).sort((a, b) => episodeRank(a).localeCompare(episodeRank(b)));

      const visitMap = new Map();
      for (const g of group) {
        for (const v of g.row.visits || []) {
          if (!v) continue;
          const sig = [normalizeDate(v.date), normalizeDate(v.startDate), normalizeDate(v.nextDate), fold(v.regimen)].join("|");
          const prev = visitMap.get(sig);
          if (!prev) visitMap.set(sig, { ...v });
          else if (v.screened) prev.screened = true;
        }
      }
      row.visits = [...visitMap.values()].sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
      row.visitDates = [...new Set([
        ...group.flatMap(g => g.row.visitDates || []),
        ...row.visits.map(v => v.date),
      ].filter(Boolean))].sort();

      // Cập nhật ngày khám/hẹn mới nhất cho đợt đang chọn từ danh sách lần khám đã gộp.
      const winBegin = episodeStart(row);
      const winVisits = row.visits.filter(v => v.date && (!winBegin || v.date >= winBegin) &&
        (!v.startDate || !row.arvDate || v.startDate === row.arvDate || v.startDate === winBegin));
      const latestWinVisit = winVisits.length ? winVisits[winVisits.length - 1] : null;
      if (latestWinVisit && latestWinVisit.date > (row.lastVisitDate || "")) {
        row.lastVisitDate = latestWinVisit.date;
        if (latestWinVisit.nextDate) row.nextVisitDate = latestWinVisit.nextDate;
        if (latestWinVisit.regimen) row.regimen = latestWinVisit.regimen;
      } else if (latestWinVisit && latestWinVisit.date === row.lastVisitDate && !row.nextVisitDate && latestWinVisit.nextDate) {
        row.nextVisitDate = latestWinVisit.nextDate;
      }

      row.firstArvDate = isoMin([
        ...group.map(g => g.row.firstArvDate),
        ...row.episodeHistory.map(e => e.firstArvDate || e.startDate),
      ]);
      const earliestEp = row.episodeHistory.find(e => e.startDate === row.firstArvDate);
      const newFirst = group.find(g => g.row.firstArvDate === row.firstArvDate && /^benh nhan moi$/.test(fold(g.row.firstPatientType || g.row.patientType)));
      row.firstPatientType = newFirst
        ? (newFirst.row.firstPatientType || newFirst.row.patientType)
        : earliestEp?.patientType || ranked[ranked.length - 1][1].firstPatientType || row.firstPatientType || row.patientType;

      row.viralLoads = dedupBy(group.flatMap(g => g.row.viralLoads || []), lab =>
        [normalizeDate(lab.date), clean(lab.result), clean(lab.detail)].join("|"));
      row.lastVL = row.viralLoads.reduce((last, lab) => !last || (lab.date || "") > (last.date || "") ? lab : last, undefined);
      row.tbScreened = group.some(g => Boolean(g.row.tbScreened));
      row.tbTreated = group.some(g => Boolean(g.row.tbTreated));
      if (group.some(g => Boolean(g.row.ltbiTreated))) row.ltbiTreated = true;
      if (group.some(g => Boolean(g.row.ltbiCompleted))) row.ltbiCompleted = true;
      return row;
    });

    // Bước 3 — Nghi trùng (KHÔNG tự động gộp, chỉ đếm và ghi lý do theo nhóm — không định danh).
    const suspectedGroups = [];
    const suspectedByReason = {};
    if (patients.length >= 2 && (dedupWithinFile || sourceList.length >= 2)) {
      const suspParent = patients.map((_, i) => i);
      const suspRoot = x => {
        while (suspParent[x] !== x) {
          suspParent[x] = suspParent[suspParent[x]];
          x = suspParent[x];
        }
        return x;
      };
      const suspReasons = new Map();
      const linkSuspected = (idxs, reason) => {
        if (idxs.length < 2) return;
        let anchor = suspRoot(idxs[0]);
        if (!suspReasons.has(anchor)) suspReasons.set(anchor, new Set());
        for (let k = 1; k < idxs.length; k++) {
          const rb = suspRoot(idxs[k]);
          anchor = suspRoot(anchor);
          if (anchor !== rb) {
            suspParent[rb] = anchor;
            for (const r of suspReasons.get(rb) || []) suspReasons.get(anchor).add(r);
          }
        }
        suspReasons.get(suspRoot(anchor)).add(reason);
      };

      // 3a. Các nhóm bị từ chối ở bước nối ca chuyển OPC (khớp nhiều hồ sơ, chồng lấn, cùng cơ sở, mâu thuẫn...).
      for (const { memberRoots, reason } of rejectedCandidates) {
        const pIdxs = [...new Set(memberRoots.map(r => rootToPatientIdx.get(root(r))).filter(x => x != null))];
        if (pIdxs.length < 2) continue;
        if (!dedupWithinFile) {
          const allSrc = new Set();
          for (const pi of pIdxs) for (const s of patientSrcSets[pi]) allSrc.add(s);
          if (allSrc.size < 2) continue;
        }
        linkSuspected(pIdxs, reason);
      }

      // 3b. Kiểm tra bổ sung: trùng số 9/12 chữ số (kể cả khi 1 bên CCCD hợp lệ, 1 bên sai cấu trúc do lệch giới/năm sinh)
      // và khớp mơ hồ theo họ tên + năm sinh + giới + địa chỉ.
      const rawIdBuckets = new Map();
      const addrBuckets = new Map();
      const pushBucket = (map, k, pIdx) => {
        if (!k) return;
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(pIdx);
      };
      patients.forEach((p, i) => {
        const id = normalizeId(p.id || p.cccd || p.cmnd);
        if ((/^\d{9}$/.test(id) && !/^(\d)\1{8}$/.test(id)) || (/^\d{12}$/.test(id) && !/^(\d)\1{11}$/.test(id))) {
          pushBucket(rawIdBuckets, id, i);
        }
        const nk = unknown(p.name) ? "" : key(p.name);
        const sx = countrySex(p.sex);
        const by = p.birthYear;
        if (nk && sx && by) {
          const base = [nk, by, sx];
          const pp = normalizeAddress(p.permProvince);
          const pc = normalizeAddress(p.permCommune);
          if (pp && pc) pushBucket(addrBuckets, "perm:" + JSON.stringify([...base, pp, pc]), i);
          const cp = normalizeAddress(p.curProvince);
          const cc = normalizeAddress(p.curCommune);
          if (cp && cc) pushBucket(addrBuckets, "cur:" + JSON.stringify([...base, cp, cc]), i);
        }
      });

      const validCccd = p => (p.idCheck?.kind === "CCCD12" && !p.idCheck.flags?.length ? p.cccd : "");
      for (const idxs of rawIdBuckets.values()) {
        if (idxs.length < 2) continue;
        if (!dedupWithinFile) {
          const allSrc = new Set();
          for (const pi of idxs) for (const s of patientSrcSets[pi]) allSrc.add(s);
          if (allSrc.size < 2) continue;
        }
        const allSameSusp = idxs.every(pi => suspRoot(pi) === suspRoot(idxs[0]));
        if (allSameSusp) continue;
        const names = new Set(idxs.map(pi => unknown(patients[pi].name) ? "" : key(patients[pi].name)).filter(Boolean));
        const sexes = new Set(idxs.map(pi => countrySex(patients[pi].sex)).filter(Boolean));
        const years = new Set(idxs.map(pi => patients[pi].birthYear).filter(Boolean));
        const facs = idxs.map(pi => key(patients[pi].facility)).filter(Boolean);
        let reason = "khớp nhiều hồ sơ";
        if (idxs.length === 2) {
          if (names.size > 1 || sexes.size > 1 || years.size > 1) reason = "mâu thuẫn thông tin";
          else if (facs.length === 2 && facs[0] === facs[1]) reason = "cùng cơ sở";
          else reason = "đợt điều trị chồng lấn";
        } else if (names.size > 1 || sexes.size > 1 || years.size > 1) {
          reason = "mâu thuẫn thông tin";
        }
        linkSuspected(idxs, reason);
      }

      for (const idxs of addrBuckets.values()) {
        if (idxs.length < 2) continue;
        for (let a = 0; a < idxs.length; a++) {
          for (let b = a + 1; b < idxs.length; b++) {
            const ia = idxs[a];
            const ib = idxs[b];
            if (suspRoot(ia) === suspRoot(ib)) continue;
            if (!dedupWithinFile && !disjointSets(patientSrcSets[ia], patientSrcSets[ib])) continue;
            const ca = validCccd(patients[ia]);
            const cb = validCccd(patients[ib]);
            if (ca && cb && ca !== cb) continue;
            const ba = validBhytOf(patients[ia].bhyt);
            const bb = validBhytOf(patients[ib].bhyt);
            if (ba && bb && ba !== bb) continue;
            linkSuspected([ia, ib], "khớp mơ hồ theo địa chỉ");
          }
        }
      }

      const comp = new Map();
      for (let i = 0; i < patients.length; i++) {
        const r = suspRoot(i);
        if (!comp.has(r)) comp.set(r, []);
        comp.get(r).push(i);
      }
      for (const [r, members] of comp) {
        if (members.length < 2) continue;
        const reasons = [...(suspReasons.get(r) || [])];
        const primaryReason = SUSPECTED_REASON_ORDER.find(label => reasons.includes(label)) || reasons[0] || "khớp nhiều hồ sơ";
        suspectedByReason[primaryReason] = (suspectedByReason[primaryReason] || 0) + 1;
        suspectedGroups.push({
          patientIdxs: members.sort((a, b) => a - b),
          reason: primaryReason,
          reasons,
        });
      }
    }

    const union = field => [...new Set(sourceList.flatMap(source => source.meta?.[field] || []))].sort();
    const fileDates = sourceList.map(source => normalizeDate(source.meta?.maxVisitDate)).filter(Boolean);
    const maxVisitDate = isoMax(fileDates);
    const minMaxVisitDate = isoMin(fileDates);
    const maxDateSpreadDays = minMaxVisitDate && maxVisitDate ? daysBetween(minMaxVisitDate, maxVisitDate) : 0;
    const dateSpreadWarning = fileDates.length >= 2 && maxDateSpreadDays > 30;

    Object.defineProperty(patients, "maxVisitDate", { value: maxVisitDate, configurable: true });
    for (const patient of patients) Object.defineProperty(patient, "maxVisitDate", { value: maxVisitDate, configurable: true });
    return {
      patients,
      meta: {
        facilities: union("facilities"),
        provinces: union("provinces"),
        sheetsFound: union("sheetsFound"),
        maxVisitDate,
        minMaxVisitDate,
        maxDateSpreadDays,
        dateSpreadWarning,
        fileCount: sourceList.length,
        files: fileNames,
        duplicateRows: entries.length - patients.length,
        withinFileDuplicateRows,
        mergedPatientsCount,
        crossFileDuplicateRows,
        transferMergedCount,
        transferMergedByKey,
        suspectedDuplicates: suspectedGroups.length,
        suspectedByReason,
        suspectedGroups,
      },
    };
  }

  const daysBetween = (from, to) => from && to
    ? (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / DAY : null;
  const defaultCutoff = patients => patients.maxVisitDate || isoMax(patients.flatMap(p => [normalizeDate(p.lastVisitDate), ...(p.visitDates || [])]));
  const resolveCutoff = (patients, cutoffDate) => {
    if (cutoffDate != null && cutoffDate !== "" && !normalizeDate(cutoffDate)) {
      throw new Error("Ngày chốt số liệu không hợp lệ.");
    }
    return normalizeDate(cutoffDate) || defaultCutoff(patients);
  };
  const transferredIn = patient => /^(benh nhan )?chuyen (tuyen|den)( |$)/.test(fold(patient.patientType));

  const episodeStart = patient => normalizeDate(patient.transferFromDate || patient.startDate || patient.arvDate || patient.firstArvDate);

  function episodeAtCutoff(patient, cutoff) {
    if (!cutoff) return patient;
    const start = episodeStart(patient);
    const currentVisit = normalizeDate(patient.lastVisitDate);
    if ((!start || start <= cutoff) && currentVisit <= cutoff) return patient;
    let episode = patient;
    if (start > cutoff) {
      const begin = episodeStart;
      const past = (patient.episodeHistory || []).filter(item => begin(item) && begin(item) <= cutoff);
      if (!past.length) return { hasEpisode: false, startsAfterCutoff: true };
      const recent = past.reduce((best, item) => episodeRank(item).localeCompare(episodeRank(best)) >= 0 ? item : best);
      episode = { ...patient, ...recent, arvDate: begin(recent), deathDate: "" };
    }
    const visit = (patient.visits || []).reduce((last, item) => {
      const inEpisode = item.date && item.date <= cutoff && (!episode.arvDate || item.date >= episode.arvDate) &&
        (!item.startDate || !episode.arvDate || item.startDate === episode.arvDate);
      return inEpisode && (!last || item.date > last.date) ? item : last;
    }, null);
    if (episode.lastVisitDate && episode.lastVisitDate <= cutoff && (!visit || episode.lastVisitDate > visit.date)) return episode;
    return { ...episode, lastVisitDate: visit?.date || "", nextVisitDate: visit?.nextDate || "" };
  }

  function hmedEndingAtCutoff(episode, cutoff, dataCutoff) {
    const end = normalizeDate(episode.deathDate || episode.endDate);
    const reason = fold(episode.endReason);
    if ((end && end > cutoff) || (!end && !reason)) return "";
    if (!end && dataCutoff && cutoff < dataCutoff) return ARV_UNKNOWN;
    if (normalizeDate(episode.deathDate) || /tu vong|da chet/.test(reason)) return DEAD;
    if (/chuyen di/.test(reason)) return OUT;
    if (/bo tri|mat dau/.test(reason)) return LOST;
    return STOPPED;
  }

  function hmedArvAtCutoff(patient, cutoff, dataCutoff) {
    const episode = episodeAtCutoff(patient, cutoff);
    const start = episodeStart(episode);
    if (episode.hasEpisode === false || !start || start > cutoff) return "inactive";
    const ending = hmedEndingAtCutoff(episode, cutoff, dataCutoff);
    return ending === ARV_UNKNOWN ? "unknown" : ending ? "inactive" : "active";
  }

  function classifyHmed(patient, cutoffDate, dataCutoffDate) {
    const dataCutoff = normalizeDate(dataCutoffDate) || patient.maxVisitDate || normalizeDate(patient.lastVisitDate);
    const cutoff = normalizeDate(cutoffDate) || dataCutoff;
    patient = episodeAtCutoff(patient, cutoff);
    const hasEpisode = patient.hasEpisode ?? Boolean(patient.endReason || patient.patientType || patient.arvDate || patient.lastVisitDate);
    if (!hasEpisode) return NO_EPISODE;
    const ending = hmedEndingAtCutoff(patient, cutoff, dataCutoff);
    if (ending) return ending;
    const appointment = normalizeDate(patient.nextVisitDate);
    const visit = normalizeDate(patient.lastVisitDate);
    if (!visit && !appointment) return MISSING_VISIT;
    if (daysBetween(appointment, cutoff) > 90 && (!visit || visit <= appointment)) return LOST;
    return transferredIn(patient) ? IN : ACTIVE;
  }

  function ageBand(year, date) {
    if (!year || !date) return UNKNOWN;
    const age = Number(date.slice(0, 4)) - year;
    if (age < 0) return UNKNOWN;
    return age < 18 ? "<18" : age < 30 ? "18–29" : age < 45 ? "30–44" : age < 60 ? "45–59" : age < 75 ? "60–74" : "75+";
  }

  const counts = (items, labels = []) => {
    const values = new Map(labels.map(label => [label, 0]));
    for (const item of items) values.set(item, (values.get(item) || 0) + 1);
    return Object.fromEntries(values);
  };

  function areaCounts(rows, prefix) {
    const grouped = new Map();
    for (const row of rows) {
      const province = normalizeAddress(row[prefix + "Province"]);
      const commune = normalizeAddress(row[prefix + "Commune"]);
      const id = JSON.stringify([province, commune]);
      const group = grouped.get(id) || { province: province || UNKNOWN, commune: commune || UNKNOWN, count: 0 };
      group.count++;
      grouped.set(id, group);
    }
    return [...grouped.values()];
  }

  function monthAnniversary(date, months) {
    const [year, month, day] = date.split("-").map(Number);
    const after = new Date(Date.UTC(year, month - 1 + months, 1));
    const y = after.getUTCFullYear();
    const m = after.getUTCMonth() + 1;
    return formatDate(y, m, Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate()));
  }

  function retention(patients, cutoff, months) {
    const result = { eligible: 0, retained: 0, discontinued: 0, unknown: 0, rate: null };
    for (const patient of patients) {
      if (!patient.firstArvDate || !cutoff || !/^benh nhan moi$/.test(fold(patient.firstPatientType || patient.patientType))) continue;
      const milestone = monthAnniversary(patient.firstArvDate, months);
      if (milestone > cutoff) continue;
      result.eligible++;
      const initial = (patient.episodeHistory || []).find(e => e.startDate === patient.firstArvDate);
      if (!initial) {
        result.unknown++;
        continue;
      }
      if (initial.endDate && initial.endDate <= milestone) {
        result.discontinued++;
        continue;
      }
      const followup = [initial.lastVisitDate, ...(patient.visitDates || [])].some(date => date >= milestone &&
        date <= cutoff && (!initial.endDate || date <= initial.endDate) &&
        !(patient.episodeHistory || []).some(e => e.startDate > initial.startDate && e.startDate <= date));
      if (followup || (initial.endDate > milestone && initial.endDate <= cutoff)) result.retained++;
      else result.unknown++;
    }
    const evaluated = result.retained + result.discontinued;
    if (evaluated) result.rate = result.retained / evaluated;
    return result;
  }

  function latestViralLoadAtCutoff(patient, cutoff) {
    if (!cutoff) return null;
    const summary = { date: patient.vlDate, result: patient.vl };
    let latest = null;
    for (const lab of [...(patient.viralLoads || []), patient.lastVL, summary]) {
      const date = normalizeDate(lab?.date);
      if (!date || date > cutoff || (latest && latest.date >= date)) continue;
      if (lab.result || lab.detail || lab.result === 0 || lab.detail === 0) latest = { ...lab, date };
    }
    return latest;
  }

  function vlMeasure(patient, cutoff) {
    const usableLab = latestViralLoadAtCutoff(patient, cutoff);
    const undetected = /^(khong phat hien|khong tim thay|undetectable)( |$)/.test(fold(usableLab?.result));
    const measurement = first(usableLab?.detail, usableLab?.result);
    const normalized = fold(measurement);
    const amount = /^(<|≤)?\s*(\d+(?:[.,]\d+)*)(?:\s*(?:copies|copy|ban sao)(?:\s*\/\s*ml)?)?$/.exec(normalized);
    const number = amount ? Number(amount[2].replace(/[.,](?=\d{3}(?:[.,]|$))/g, "").replace(",", ".")) : null;
    const hasTest = Boolean(usableLab);
    const suppressed = undetected || (number !== null && (number < 1000 || (number === 1000 && amount[1] === "<")));
    return { hasTest, undetected, suppressed, measurable: undetected || number !== null };
  }

  function analyzeHmed(patients, cutoffDate) {
    const cutoff = resolveCutoff(patients, cutoffDate);
    const dataCutoff = defaultCutoff(patients);
    patients = patients.filter(p => !episodeAtCutoff(p, cutoff).startsAfterCutoff);
    const statuses = counts(patients.map(p => classifyHmed(p, cutoff, dataCutoff)), STATES);
    const quarters = [];
    const years = [];
    const quality = {
      missingBirthYear: 0, missingPermanentAddress: 0, missingCurrentAddress: 0,
      appointmentBeforeVisit: 0, missingVisitOrAppointment: 0, unknownEndReason: 0,
      arvBeforeDiagnosis: 0, episodeEndBeforeStart: 0, missingId: 0, duplicateUuidRows: 0,
    };
    const viralLoad = { tested: 0, undetected: 0, below1000: 0, interpretable: 0 };
    const tuberculosis = { screened: 0, treated: 0 };
    const identity = { cmnd9: 0, cccd12: 0, cccdErrors: 0, invalidFormat: 0, flags: {} };
    const idFlags = [];
    for (const p of patients) {
      const start = p.firstArvDate || p.arvDate;
      const included = start && (!cutoff || start <= cutoff);
      years.push(included ? start.slice(0, 4) : UNKNOWN);
      if (included && /^benh nhan moi$/.test(fold(p.firstPatientType || p.patientType))) {
        quarters.push(start.slice(0, 4) + "-Q" + Math.ceil(Number(start.slice(5, 7)) / 3));
      }
      const vl = vlMeasure(p, cutoff);
      viralLoad.tested += Number(vl.hasTest);
      viralLoad.undetected += Number(vl.undetected);
      viralLoad.below1000 += Number(vl.suppressed);
      viralLoad.interpretable += Number(vl.measurable);
      tuberculosis.screened += Number(Boolean(p.tbScreened));
      tuberculosis.treated += Number(Boolean(p.tbTreated));
      const idCheck = p.idCheck || validateIdOpc(p.id || p.cccd || p.cmnd, p.sex, p.birthYear);
      identity.cmnd9 += Number(idCheck.kind === "CMND9");
      identity.cccd12 += Number(idCheck.kind === "CCCD12");
      identity.cccdErrors += Number(idCheck.kind === "CCCD12" && idCheck.flags.length > 0);
      identity.invalidFormat += Number(idCheck.kind === "INVALID");
      idFlags.push(...idCheck.flags);
      quality.missingBirthYear += Number(!p.birthYear);
      quality.missingPermanentAddress += Number(!normalizeAddress(p.permProvince) || !normalizeAddress(p.permCommune));
      quality.missingCurrentAddress += Number(!normalizeAddress(p.curProvince) || !normalizeAddress(p.curCommune));
      quality.appointmentBeforeVisit += Number(Boolean(p.lastVisitDate && p.nextVisitDate && p.nextVisitDate < p.lastVisitDate));
      quality.missingVisitOrAppointment += Number(Boolean(p.hasEpisode && (!p.lastVisitDate || !p.nextVisitDate)));
      quality.unknownEndReason += Number(Boolean(p.endReason && !/tu vong|da chet|chuyen di|bo tri|mat dau/.test(fold(p.endReason))));
      quality.arvBeforeDiagnosis += Number(Boolean(start && p.dxDate && start < p.dxDate));
      quality.episodeEndBeforeStart += Number(Boolean(p.arvDate && p.endDate && p.endDate < p.arvDate));
      quality.missingId += Number(idCheck.kind === "EMPTY");
      quality.duplicateUuidRows += Number(Boolean(p.duplicateUuid));
    }
    identity.flags = counts(idFlags, [CMND_FLAG, ...ID_FLAGS]);
    return {
      cutoffDate: cutoff, kpi: {
        total: patients.length, active: statuses[ACTIVE], transferredIn: statuses[IN],
        transferredOut: statuses[OUT], lost: statuses[LOST], missingVisit: statuses[MISSING_VISIT],
        deaths: statuses[DEAD], noEpisode: statuses[NO_EPISODE], arvUnknown: statuses[ARV_UNKNOWN], stopped: statuses[STOPPED],
      },
      statuses, sex: counts(patients.map(p => countrySex(p.sex) || UNKNOWN)),
      age: counts(patients.map(p => ageBand(p.birthYear, cutoff))),
      risk: counts(patients.flatMap(p => {
        const groups = riskGroups(p.risk);
        return groups.length ? groups : [UNKNOWN];
      }),
        RISK_ALIASES.map(([label]) => label)),
      permanent: areaCounts(patients, "perm"), current: areaCounts(patients, "cur"),
      arvYears: counts(years), newTreatmentByQuarter: counts(quarters),
      retention: { months6: retention(patients, cutoff, 6), months12: retention(patients, cutoff, 12) },
      viralLoad, tuberculosis, identity, quality,
    };
  }

  function keysFor(record) {
    const name = unknown(record.name) ? "" : key(record.name);
    const year = normalizeBirthYear(record.birthYear, record.birthDate);
    const sex = countrySex(record.sex);
    if (!name || !year || !sex) return [[], [], [], [], []];
    const base = [name, year, sex];
    const build = parts => parts.every(Boolean) ? [JSON.stringify([...base, ...parts])] : [];
    const ids = [...new Set([record.cccd, record.cmnd, record.id].map(normalizeId))].filter(id => {
      const check = validateIdOpc(id, sex, year);
      return check.kind === "CMND9" || (check.kind === "CCCD12" && !check.flags.length);
    });
    const bhyt = normalizeId(record.bhyt);
    return [
      ids.flatMap(id => build([id])), build([normalizeDate(record.dxDate)]),
      build([/^[A-Z0-9]+$/.test(bhyt) ? bhyt : ""]),
      build([normalizeAddress(record.permProvince), normalizeAddress(record.permCommune)]),
      build([normalizeAddress(record.curProvince), normalizeAddress(record.curCommune)]),
    ];
  }

  function linkRecords(hivRecords, hmedPatients, opts = {}) {
    const makeKeys = row => {
      const cached = opts.keyCache?.get(row);
      if (cached) return cached;
      const keys = keysFor(row);
      opts.keyCache?.set(row, keys);
      return keys;
    };
    const keysLeft = hivRecords.map(row => {
      const keys = makeKeys(mapHivRecord(row, opts));
      if (!opts.a6 || !keys[4].length) return keys;
      const [id, dx, bhyt, permanent, current] = keys;
      return [id, dx, bhyt, [...new Set([...permanent, ...current])], current];
    });
    const keysRight = hmedPatients.map(makeKeys);
    const unmatchedLeft = new Set(keysLeft.keys());
    const unmatchedRight = new Set(keysRight.keys());
    const pairs = [];
    const ambiguous = [];
    const index = (keys, available, tier) => {
      const map = new Map();
      for (const i of available) for (const candidate of keys[i][tier]) {
        if (!map.has(candidate)) map.set(candidate, []);
        map.get(candidate).push(i);
      }
      return map;
    };
    // Xét thành phần liên thông ở mỗi tầng để một hồ sơ có hai giấy tờ cũng chỉ khớp một lần.
    for (let t = 0; t < TIER_LABELS.length; t++) {
      const tier = t + 1;
      const tierLabel = TIER_LABELS[t];
      const leftKeys = index(keysLeft, unmatchedLeft, t);
      const rightKeys = index(keysRight, unmatchedRight, t);
      const seen = new Set();
      for (const candidate of leftKeys.keys()) {
        if (seen.has(candidate) || !rightKeys.has(candidate)) continue;
        const queue = [candidate];
        seen.add(candidate);
        const hivIdxs = [];
        const hmedIdxs = [];
        const enqueue = aliases => {
          for (const alias of aliases) {
            if (seen.has(alias) || !leftKeys.has(alias) || !rightKeys.has(alias)) continue;
            queue.push(alias);
            seen.add(alias);
          }
        };
        for (let cursor = 0; cursor < queue.length; cursor++) {
          const matchKey = queue[cursor];
          for (const i of leftKeys.get(matchKey)) if (unmatchedLeft.delete(i)) {
            hivIdxs.push(i);
            enqueue(keysLeft[i][t]);
          }
          for (const j of rightKeys.get(matchKey)) if (unmatchedRight.delete(j)) {
            hmedIdxs.push(j);
            enqueue(keysRight[j][t]);
          }
        }
        if (hivIdxs.length === 1 && hmedIdxs.length === 1) {
          pairs.push({ hivIdx: hivIdxs[0], hmedIdx: hmedIdxs[0], tier, tierLabel, matchType: tier === 1 ? "Trùng hoàn toàn" : "Nghi trùng" });
        } else {
          ambiguous.push({ hivIdxs: hivIdxs.sort((a, b) => a - b), hmedIdxs: hmedIdxs.sort((a, b) => a - b),
            tier, tierLabel, label: AMBIGUOUS });
        }
      }
    }
    return { pairs, ambiguous, unmatchedHiv: [...unmatchedLeft], unmatchedHmed: [...unmatchedRight] };
  }

  const FLAGS = {
    cmndConflict: "Mâu thuẫn số CMND giữa 2 hệ thống", cmndMissing: "Chưa đồng bộ số CMND",
    permanent: "Chưa khớp Địa chỉ Thường trú", current: "Chưa khớp Địa chỉ Hiện tại / Tạm trú",
    risk: "Chưa khớp Nhóm đối tượng", dxDate: "Lệch Ngày xét nghiệm khẳng định",
    hmedDeath: "Tử vong cộng đồng chưa báo cáo HIV INFO",
    lost: "Bỏ trị/mất dấu ở OPC, cần rà soát tử vong trong cộng đồng",
    hivDeath: "HIV INFO đã tử vong, HMED vẫn đang điều trị",
    earlyArv: "ARV trước XNKĐ",
  };
  function classifyLifeAtCutoff(record, cutoff) {
    const row = mapHivRecord(record);
    const T = normalizeDate(cutoff);
    if (!T || !row.dxDate || row.dxDate > T) return "out";
    if (row.deathDateInvalid || (row.deathDate ? row.deathDate < row.dxDate : /^(tuvong|datuvong|dachet|dead)$/.test(key(row.status)))) return "unknown";
    return row.deathDate && row.deathDate <= T ? "dead" : "alive";
  }

  const lifeLabelAtCutoff = (row, cutoff) => ({
    out: "Ngoài quần thể tại ngày chốt", alive: ALIVE, dead: DEAD, unknown: "Tử vong không rõ ngày",
  })[classifyLifeAtCutoff(row, cutoff)];

  const terminalArt = /^(?:da)?(botri|matdau|chuyendi|ngung|tamngung|dungdieutri|tuvong|dachet|dead|stopped|lost|transferredout)/;
  function classifyArvAtCutoff(record, cutoff, dataCutoff) {
    const row = mapHivRecord(record);
    const T = normalizeDate(cutoff);
    if (classifyLifeAtCutoff(row, T) !== "alive" || row.arvDate > T) return "inactive";
    const started = row.arvDate && row.arvDate >= row.dxDate;
    if (row.arvEndDate) return started && row.arvEndDate > T ? "active" : "inactive";
    if (terminalArt.test(key(row.treatStatus))) return T < normalizeDate(dataCutoff) ? "unknown" : "inactive";
    return started ? "active" : "inactive";
  }
  const recordedArt = row => /^(dang dieu tri|dang dung arv|chuyen den)( |$)/.test(fold(row.treatStatus));

  function crossCheck({ hiv: rawHiv, hmed, cutoffDate }) {
    const hiv = mapHivRecord(rawHiv);
    const leftCMND = /^\d{9}$/.test(hiv.cmnd) ? hiv.cmnd : "";
    const rightCMND = [hmed.cmnd, hmed.id].map(normalizeId).find(value => /^\d{9}$/.test(value)) || "";
    const compare = (left, right) => !left && !right ? "missingBoth" :
      !left || !right ? "missingOne" : left === right ? "equal" : "different";
    const cmnd = compare(leftCMND, rightCMND);
    const compareArea = prefix => {
      const fields = ["Province", "Commune"].map(suffix => prefix + suffix);
      const checks = fields.map(field => compare(normalizeAddress(hiv[field]), normalizeAddress(hmed[field])));
      return { province: checks[0], commune: checks[1], mismatch: checks.includes("different") };
    };
    const permanent = compareArea("perm");
    const current = compareArea("cur");
    const leftRisk = riskGroups(hiv.risk).join("|");
    const rightRisk = riskGroups(hmed.risk).join("|");
    const risk = compare(leftRisk, rightRisk);
    const opcDx = normalizeDate(hmed.dxDate);
    const dxDate = compare(hiv.dxDate, opcDx);
    const dxDateDeltaDays = daysBetween(hiv.dxDate, opcDx);
    const hivStatus = lifeLabelAtCutoff(hiv, normalizeDate(cutoffDate));
    const hmedStatus = classifyHmed(hmed, cutoffDate);
    const hmedArv = normalizeDate(hmed.firstArvDate || hmed.arvDate);
    const arvBeforeDx = Boolean((hiv.arvDate && hiv.dxDate && hiv.arvDate < hiv.dxDate) ||
      (hmedArv && (opcDx || hiv.dxDate) && hmedArv < (opcDx || hiv.dxDate)));
    const statusFlags = [
      hmedStatus === DEAD && (hivStatus === ALIVE ? FLAGS.hmedDeath :
        hivStatus !== DEAD && /^dang dieu tri/.test(fold(hiv.treatStatus)) ? "HIV INFO ghi đang điều trị, HMED tử vong" : ""),
      (hivStatus === ALIVE || /^dang dieu tri/.test(fold(hiv.treatStatus))) && hmedStatus === LOST && FLAGS.lost,
      hivStatus === DEAD && isManaged(hmedStatus) && FLAGS.hivDeath,
      recordedArt(hiv) && hmedStatus === OUT && "HIV INFO ghi đang điều trị, HMED đã chuyển đi",
      recordedArt(hiv) && hmedStatus === MISSING_VISIT && "HIV INFO ghi đang điều trị, HMED thiếu ngày khám",
      recordedArt(hiv) && hmedStatus === NO_EPISODE && "HIV INFO ghi đang điều trị, HMED chưa có đợt điều trị",
      arvBeforeDx && FLAGS.earlyArv,
    ].filter(Boolean);
    const flags = [
      cmnd === "different" && FLAGS.cmndConflict, cmnd === "missingOne" && FLAGS.cmndMissing,
      permanent.mismatch && FLAGS.permanent, current.mismatch && FLAGS.current,
      (risk === "different" || risk === "missingOne") && FLAGS.risk,
      (dxDate === "different" || dxDate === "missingOne") && FLAGS.dxDate,
      ...statusFlags,
    ].filter(Boolean);
    const hivTreatment = recordedArt(hiv) ? ACTIVE : /^(chua dieu tri|khong dieu tri)( |$)/.test(fold(hiv.treatStatus)) ?
      "Chưa điều trị" : "";
    return { cmnd, permanent, current, risk, dxDate, dxDateDeltaDays, hivStatus, hivStatusSource: hiv.status, hivTreatment, hmedStatus, flags, statusFlags };
  }

  function buildCombined(hivRecords, hmedPatients, linkResult, cutoffDate, { localProvince } = {}) {
    const cutoff = resolveCutoff(hmedPatients, cutoffDate);
    const provinces = [...new Set(hmedPatients.map(p => normalizeAddress(p.province)).filter(Boolean))];
    const local = normalizeAddress(localProvince) || (provinces.length === 1 ? provinces[0] : "");
    const hiv = hivRecords.map(row => mapHivRecord(row));
    const rows = [];
    const add = (hivIdx, hmedIdx, nhom, tier = null) => {
      const left = hiv[hivIdx];
      const right = hmedPatients[hmedIdx];
      if (left && classifyLifeAtCutoff(left, cutoff) === "out") return;
      const hivStatus = left ? lifeLabelAtCutoff(left, cutoff) : "";
      const hmedStatus = right ? classifyHmed(right, cutoff) : "";
      const province = normalizeAddress(right?.permProvince);
      const jurisdiction = nhom === HMED_ONLY ? province && local ? province === local ? "Trong tỉnh" : "Ngoại tỉnh" : UNKNOWN : "";
      const sex = left?.sex || right?.sex || UNKNOWN;
      const birthYear = left?.birthYear || right?.birthYear;
      const location = prefix => {
        const readArea = row => [normalizeAddress(row?.[prefix + "Province"]), normalizeAddress(row?.[prefix + "Commune"])];
        const primary = readArea(left);
        const other = readArea(right);
        if (primary[0] && primary[1]) return primary;
        if (other[0] && other[1]) return other;
        if (primary[0] && primary[0] === other[0]) return [primary[0], primary[1] || other[1]];
        return primary.some(Boolean) ? primary : other;
      };
      const [permProvince, permCommune] = location("perm");
      const [curProvince, curCommune] = location("cur");
      const ageGroup = ageBand(birthYear, hivStatus === DEAD ? left.deathDate || cutoff :
        hmedStatus === DEAD ? normalizeDate(right.endDate) || cutoff : cutoff);
      rows.push({
        id: rows.length + 1, hivIdx, hmedIdx, nhom, tier,
        subGroup: nhom === HIV_ONLY ? hivStatus : nhom === HMED_ONLY ? hmedStatus : "",
        hivStatus, hmedStatus, transferredIn: hmedStatus === IN, jurisdiction,
        sex, ageGroup,
        permProvince, permCommune, curProvince, curCommune,
        arvDate: right?.firstArvDate || right?.arvDate || "", facility: right?.facility || "",
        regimen: right?.regimen || "", viralLoad: right?.lastVL?.detail || right?.lastVL?.result || right?.vl || "",
        lastVisitDate: right?.lastVisitDate || "", nextVisitDate: right?.nextVisitDate || "",
      });
    };
    for (const pair of linkResult.pairs) add(pair.hivIdx, pair.hmedIdx, BOTH, pair.tier);
    for (const i of linkResult.unmatchedHiv) add(i, null, HIV_ONLY);
    for (const j of linkResult.unmatchedHmed) add(null, j, HMED_ONLY);
    for (const group of linkResult.ambiguous) {
      for (const i of group.hivIdxs) add(i, null, AMBIGUOUS, group.tier);
      for (const j of group.hmedIdxs) add(null, j, AMBIGUOUS, group.tier);
    }
    return rows;
  }

  function summarizeCombined(rows) {
    const grouped = new Map();
    let alive = 0;
    let connected = 0;
    for (const row of rows) {
      const dimensions = {
        nhom: row.nhom, subGroup: row.subGroup, jurisdiction: row.jurisdiction, sex: row.sex, ageGroup: row.ageGroup,
        province: row.curProvince || row.permProvince || UNKNOWN,
        commune: row.curProvince ? row.curCommune || UNKNOWN : row.permCommune || UNKNOWN,
      };
      const id = JSON.stringify(dimensions);
      if (!grouped.has(id)) grouped.set(id, { ...dimensions, count: 0 });
      grouped.get(id).count++;
      if (row.hivStatus === ALIVE) {
        alive++;
        if (row.nhom === BOTH && isManaged(row.hmedStatus)) connected++;
      }
    }
    return { counts: [...grouped.values()], treatmentConnection: { connected, alive, rate: alive ? connected / alive : null } };
  }

  const A6_COLUMNS = {
    name: ["Họ và tên", "Họ tên", "Họ và tên người tử vong", "Họ tên người tử vong", "Họ tên người chết"],
    birthYear: ["Năm sinh", "Năm sinh người tử vong"],
    birthDate: ["Ngày sinh", "Ngày tháng năm sinh", "Ngày tháng năm sinh người tử vong", "Ngày sinh/Năm sinh", "Ngày tháng năm sinh/Năm sinh"],
    sex: ["Giới", "Giới tính", "Nam/Nữ"],
    cccd: ["Số CCCD", "CCCD", "Số căn cước", "Số căn cước công dân", "Số định danh cá nhân"],
    cmnd: ["CMND", "Số CMND", "CMND/CCCD", "CCCD/CMND", "Số CMND/CCCD"],
    bhyt: ["Số thẻ BHYT", "Thẻ BHYT", "BHYT"],
    dxDate: ["Ngày XNKĐ", "Ngày XN khẳng định đầu tiên", "Ngày khẳng định HIV"],
    permProvince: ["Tỉnh/TP thường trú", "Tỉnh thường trú"], permCommune: ["Xã thường trú", "Phường/Xã thường trú", "Xã/Phường thường trú"],
    curProvince: ["Tỉnh", "Tỉnh/TP", "Tỉnh/thành phố", "Tỉnh hiện tại", "Tỉnh tạm trú"],
    curCommune: ["Xã", "Xã/Phường", "Phường/Xã", "Xã/phường/đặc khu", "Xã hiện tại", "Xã tạm trú"],
    permAddress: ["Địa chỉ thường trú", "Địa chỉ thường trú chi tiết"],
    curAddress: ["Địa chỉ (xã/tỉnh)", "Địa chỉ", "Địa chỉ cư trú", "Nơi cư trú", "Địa chỉ người tử vong", "Địa chỉ tạm trú", "Địa chỉ hiện tại"],
    deathDate: ["Ngày tháng tử vong", "Ngày tháng năm tử vong", "Ngày tử vong", "Ngày chết", "Ngày tháng năm chết", "Ngày mất"],
    deathPlace: ["Nơi tử vong", "Nơi chết", "Địa điểm tử vong"],
    deathCause: ["Nguyên nhân chính gây tử vong", "Nguyên nhân tử vong", "Nguyên nhân chính", "Nguyên nhân chết"],
    icd: ["Mã VN (ICD)", "Mã VN", "Mã ICD", "ICD", "Mã ICD-10", "ICD-10"],
    paper: ["Được cấp giấy báo tử", "Có giấy báo tử"],
    enteredByUnit: ["Đơn vị nhập", "Đơn vị nhập liệu"],
    document: ["ĐDCN/ Giấy tờ tùy thân", "ĐDCN/Giấy tờ tùy thân", "Định danh cá nhân/Giấy tờ tùy thân"],
  };

  function addressParts(value) {
    const segments = String(value ?? "").split(/[,;\n]/).map(clean);
    const province = segments.find(segment => /^(tinh|thanh pho|tp)(?:[\s.]+|$)/.test(fold(segment)));
    const commune = segments.find(segment => /^(xa|phuong|thi tran|tt|p)(?:[\s.]+|$)/.test(fold(segment)));
    return { province: province || "", commune: commune || "" };
  }

  function parseA6(workbook, { xlsx } = {}) {
    const date1904 = !!workbook.Workbook?.WBProps?.date1904;
    const rows = [];
    let found = false;
    for (const sheet of workbook.SheetNames) {
      const data = table(workbook, sheet, [A6_COLUMNS.name, A6_COLUMNS.deathDate], xlsx);
      if (!data) continue;
      found = true;
      for (const source of data.rows) {
        if (source.length >= 21 && source.slice(0, 21).every((value, i) => String(value).trim() === String(i + 1))) continue;
        const row = Object.fromEntries(Object.entries(A6_COLUMNS).map(([field, aliases]) => [field, data.get(source, ...aliases)]));
        if (!valueOrBlank(row.name) || /^(tong cong|cong|ky ten|nguoi lap bieu)$/.test(fold(row.name))) continue;
        const permanent = addressParts(row.permAddress);
        const current = addressParts(row.curAddress);
        const compact = clean(data.get(source, "Địa chỉ (xã/tỉnh)")).split(/[,/]/).map(clean);
        if (!current.province && !current.commune && compact.length === 2 && compact.every(Boolean)) {
          [current.commune, current.province] = compact;
        }
        const gender = countrySex(row.sex) || (yes(data.get(source, "Nam")) !== yes(data.get(source, "Nữ"))
          ? yes(data.get(source, "Nam")) ? "Nam" : "Nữ" : "");
        const unit = clean(row.enteredByUnit).split("/").map(clean).filter(Boolean);
        if (key(unit[0]) === "vietnam") unit.shift();
        let documentId = normalizeId(row.document);
        if (typeof row.document === "number" && /^(\d{8}|\d{11})$/.test(documentId)) documentId = "0" + documentId;
        const vnGroup = /^(\d+)\s*\./.exec(clean(row.icd))?.[1] || "";
        rows.push({
          idx: rows.length, sheet, name: clean(row.name), sex: gender, vnGroup, paper: yes(row.paper),
          birthDate: normalizeDate(row.birthDate, date1904),
          birthYear: normalizeBirthYear(row.birthYear, row.birthDate, date1904),
          cccd: normalizeId(row.cccd) || (/^\d{12}$/.test(documentId) ? documentId : ""),
          cmnd: normalizeId(row.cmnd) || (/^\d{9}$/.test(documentId) ? documentId : ""), bhyt: normalizeId(row.bhyt),
          dxDate: normalizeDate(row.dxDate, date1904),
          permProvince: clean(row.permProvince) || permanent.province, permCommune: clean(row.permCommune) || permanent.commune,
          curProvince: clean(row.curProvince) || current.province || unit[0] || "",
          curCommune: clean(row.curCommune) || current.commune || unit[1] || "",
          permAddress: clean(row.permAddress), curAddress: clean(row.curAddress),
          deathDate: normalizeDate(row.deathDate, date1904), deathPlace: clean(row.deathPlace),
          deathCause: clean(row.deathCause), icd: clean(row.icd),
        });
      }
    }
    if (!found) throw new Error("Không tìm thấy tiêu đề Họ tên và Ngày tử vong của Sổ A6 trong 30 dòng đầu.");
    return rows;
  }

  function mergeA6(sources) {
    const rows = [];
    const byKey = new Map();
    for (const row of sources.flat()) {
      const parts = [key(row.name), row.birthDate, row.deathDate];
      const id = parts.every(Boolean) ? JSON.stringify(parts) : "";
      const existing = id && byKey.get(id);
      if (existing) {
        for (const [field, value] of Object.entries(row)) if (!existing[field] && field !== "idx") existing[field] = value;
      } else {
        const record = { ...row, idx: rows.length };
        rows.push(record);
        if (id) byKey.set(id, record);
      }
    }
    return rows;
  }

  const DEATH_CAUSES = [
    "Không rõ", "AIDS", "Hay sốt về buổi chiều tối", "Sốc do sử dụng ma túy quá liều", "Tiêu chảy kéo dài",
    "Ho kéo dài > 1 tháng", "Viêm phổi", "Lao", "Khác (Ghi rõ)", "Zona", "Hạch toàn thân",
    "Sút cân > 10%", "Bệnh khác", "Tự tử", "Tai nạn",
  ];
  // Chỉ suy ra nhóm từ mã có ý nghĩa đủ cụ thể. Mã tử vong ngoại sinh cần phân biệt chủ ý và tai nạn.
  const ICD_RULES = [
    [/^B2[0-4]$/, 1], [/^A1[5-9]$/, 7], [/^J1[2-8]$/, 6], [/^B02$/, 9],
    [/^X[67]\d$|^X8[0-4]$|^Y87\.0$/, 13],
    [/^V\d\d$|^W\d\d$|^X[0-3]\d$|^X4[5-9]$|^X5\d$|^Y85$|^Y86$/, 14],
    [/^R59\.1$/, 10],
    [/^R9[5-9]$|^Y1\d$|^Y2\d$|^Y3[0-4]$/, 0],
    [/^(?:[A-HI-NP-Q]\d{2}|O\d{2})$/, 12],
  ];
  const CAUSE_TEXT = [
    [/khong ro|khong xac dinh|chua ro/, 0],
    [/tu tu|tu sat|tu gay hai/, 13],
    [/(qua lieu|soc).*(ma tuy|heroin|opioid)|(ma tuy|heroin|opioid).*qua lieu/, 3],
    [/\baids\b|benh (?:do|lien quan) hiv/, 1], [/^(?:benh )?lao\b|mac lao|tu vong do lao/, 7],
    [/viem phoi/, 6], [/\bzona\b|herpes zoster/, 9],
    [/sot.*chieu toi/, 2], [/tieu chay keo dai/, 4], [/ho keo dai.*1 thang/, 5],
    [/hach toan than/, 10], [/sut can.*10\s*%/, 11], [/tai nan/, 14],
    [/benh (ly )?khac/, 12], [/^khac\b/, 8],
  ];

  function mapDeathCause(icd, cause) {
    const raw = clean(icd);
    const group = /^(\d+)\s*\.\s*([^()]*)/.exec(raw);
    const codes = [];
    const rank = code => (code.charCodeAt(0) - 65) * 100 + Number(code.slice(1, 3));
    for (const [, from, to] of raw.toUpperCase().matchAll(/\b([A-Z]\d{2}(?:\.[A-Z0-9]{1,4})?)(?:\s*[-–—]\s*([A-Z]\d{2}(?:\.[A-Z0-9]{1,4})?))?\b/g)) {
      codes.push(from);
      if (!to) continue;
      for (let position = rank(from) + 1; position < rank(to); position++) {
        codes.push(String.fromCharCode(65 + Math.floor(position / 100)) + String(position % 100).padStart(2, "0"));
      }
      codes.push(to);
    }
    const byCategory = code => ICD_RULES.find(([pattern]) => pattern.test(code) || pattern.test(code.slice(0, 3)))?.[1];
    const categories = new Set(codes.map(byCategory));
    const byCode = categories.size === 1 ? [...categories][0] : undefined;
    const describe = value => CAUSE_TEXT.find(([pattern]) => pattern.test(fold(value)))?.[1];
    const byText = describe(cause);
    // Các nhóm VN đã nhận dạng trong mẫu đặc tả: mạch não, suy thận, suy yếu do tuổi già.
    const knownVnGroup = group && /^(40|51|79)$/.test(group[1]) && /mach mau nao|suy than|tuoi gia/.test(fold(group[2]));
    const byVn = group ? describe(group[2]) ?? (knownVnGroup ? 12 : undefined) : undefined;
    const specific = byText ?? byVn;
    const useText = specific != null && (byCode == null || byCode === 12 ||
      (specific === 3 && (byCode === 14 || byCode === 0)));
    const id = (useText ? specific : byCode) ?? 0;
    const source = useText ? byText != null ? "Nguyên nhân A6" : "Nhóm Mã VN" : byCode != null ? "ICD" : "";
    return { id, label: DEATH_CAUSES[id], source, needsReview: id === 0 || id === 12 || categories.size > 1 ||
      (byCode != null && specific != null && byCode !== specific) };
  }
  const SCENARIOS = new Map([
    [[DEAD, DEAD, true].join("|"), "TH1"], [[ALIVE, DEAD, true].join("|"), "TH2"],
    [[ALIVE, ACTIVE, true].join("|"), "TH3"], [[DEAD, ACTIVE, false].join("|"), "TH4"],
    [[DEAD, DEAD, false].join("|"), "TH5"], [[ALIVE, DEAD, false].join("|"), "TH6"],
  ]);
  const SCENARIO_ACTIONS = {
    TH1: "Đối chiếu ngày tử vong giữa ba nguồn",
    TH2: "Rà soát cập nhật tử vong trên HIV INFO",
    TH3: "Xác minh và cập nhật HIV INFO, đồng thời rà soát kết thúc điều trị trên OPC",
    TH4: "Xác minh tử vong và người nhận thuốc tại OPC",
    TH5: "Xác minh với trạm y tế xã/phường và bổ sung Sổ A6 nếu thuộc địa bàn",
    TH6: "Kiểm tra bệnh án OPC, xác minh với trạm y tế và rà soát cập nhật HIV INFO",
  };

  function reconcileDeaths(hivRecords, hmedPatients, a6Rows, linkHivHmed, cutoff, { keyCache = new WeakMap() } = {}) {
    const cutoffDate = resolveCutoff(hmedPatients, cutoff);
    const hiv = hivRecords.map(row => mapHivRecord(row));
    const linked = linkHivHmed || linkRecords(hiv, hmedPatients, { keyCache });
    const entities = [];
    const byHiv = new Map();
    const byHmed = new Map();
    const add = (hivIdx, hmedIdx) => {
      const entry = { hivIdx, hmedIdx, a6Idx: null, review: false };
      entities.push(entry);
      if (hivIdx != null) byHiv.set(hivIdx, entry);
      if (hmedIdx != null) byHmed.set(hmedIdx, entry);
    };
    const tierByHiv = new Map(linked.pairs.map(pair => [pair.hivIdx, pair.tier]));
    for (const pair of linked.pairs) add(pair.hivIdx, pair.hmedIdx);
    for (const i of hiv.keys()) if (!byHiv.has(i)) add(i, null);
    for (const j of hmedPatients.keys()) if (!byHmed.has(j)) add(null, j);
    const hivHmedAmbiguous = new Set();
    for (const group of linked.ambiguous) {
      group.hivIdxs.forEach(i => hivHmedAmbiguous.add(byHiv.get(i)));
      group.hmedIdxs.forEach(j => hivHmedAmbiguous.add(byHmed.get(j)));
    }
    // Ghép A6 độc lập vào hai nguồn, rồi đối chiếu với cặp HIV INFO–HMED đã xác lập.
    const eligibleA6 = a6Rows.map(row => cutoffDate && row.deathDate > cutoffDate ? {} : row);
    const a6Link = records => eligibleA6.length ? linkRecords(eligibleA6, records, { a6: true, keyCache }) : { pairs: [], ambiguous: [] };
    const a6ToHiv = a6Link(hiv);
    const a6ToHmed = a6Link(hmedPatients);
    const candidates = a6Rows.map(() => ({ entries: new Set(), multiple: false, hivTier: null, hmedTier: null }));
    for (const [source, lookup, field] of [[a6ToHiv, byHiv, "hivTier"], [a6ToHmed, byHmed, "hmedTier"]]) {
      for (const pair of source.pairs) {
        const candidate = candidates[pair.hivIdx];
        candidate.entries.add(lookup.get(pair.hmedIdx));
        candidate[field] = pair.tier;
      }
      for (const group of source.ambiguous) {
        for (const a6Idx of group.hivIdxs) candidates[a6Idx].multiple = true;
        for (const other of group.hmedIdxs) lookup.get(other).review = true;
      }
    }
    const references = new Map();
    for (const candidate of candidates) for (const entry of candidate.entries) {
      references.set(entry, (references.get(entry) || 0) + 1);
    }
    let unmatchedA6 = 0;
    let ambiguousA6 = 0;
    let afterCutoffA6 = 0;
    candidates.forEach((candidate, a6Idx) => {
      if (eligibleA6[a6Idx] !== a6Rows[a6Idx]) {
        afterCutoffA6++;
        return;
      }
      const entries = [...candidate.entries];
      const bridge = entries.length === 2 && entries.every(entry => entry.hivIdx == null || entry.hmedIdx == null) &&
        entries.some(entry => entry.hivIdx != null) && entries.some(entry => entry.hmedIdx != null);
      const conflict = candidate.multiple || (entries.length > 1 && !bridge) ||
        entries.some(entry => references.get(entry) > 1 || hivHmedAmbiguous.has(entry) || entry.review);
      if (conflict) {
        for (const entry of entries) entry.review = true;
        ambiguousA6++;
        unmatchedA6++;
      } else if (entries.length) {
        const target = entries[0];
        if (bridge) {
          target.hivIdx = target.hivIdx ?? entries[1].hivIdx;
          target.hmedIdx = target.hmedIdx ?? entries[1].hmedIdx;
          entries[1].absorbed = true;
        }
        Object.assign(target, { a6Idx, a6HivTier: candidate.hivTier, a6HmedTier: candidate.hmedTier });
      } else {
        unmatchedA6++;
      }
    });
    const cases = [];
    const scenarios = { TH1: 0, TH2: 0, TH3: 0, TH4: 0, TH5: 0, TH6: 0 };
    for (const { hivIdx, hmedIdx, a6Idx, a6HivTier = null, a6HmedTier = null, review } of entities.filter(entry => !entry.absorbed)) {
      const left = hiv[hivIdx];
      const right = hmedPatients[hmedIdx];
      const a6 = a6Rows[a6Idx];
      const hivStatus = left ? lifeLabelAtCutoff(left, cutoffDate) : "";
      const hmedStatus = right ? classifyHmed(right, cutoffDate) : "";
      const hmedDeath = hmedStatus === DEAD;
      const hivDeath = hivStatus === DEAD;
      const hivUndated = left && classifyLifeAtCutoff(left, cutoffDate) === "unknown";
      const a6Death = Boolean(a6);
      const lostReview = hivStatus === ALIVE && hmedStatus === LOST;
      if (!hivDeath && !hivUndated && !hmedDeath && !a6Death && !lostReview) continue;
      const scenario = review ? "" : SCENARIOS.get([hivStatus, isManaged(hmedStatus) ? ACTIVE : hmedStatus, a6Death].join("|")) || "";
      if (scenario) scenarios[scenario]++;
      const hivDate = hivDeath ? left.deathDate : "";
      const history = hmedDeath ? episodeAtCutoff(right, cutoffDate) : null;
      const hmedDate = history ? normalizeDate(history.deathDate || history.endDate) : "";
      const a6Date = a6Death ? normalizeDate(a6.deathDate) : "";
      const compareDays = {
        hivToA6: daysBetween(hivDate, a6Date),
        hmedToA6: daysBetween(hmedDate, a6Date),
        hivToHmed: daysBetween(hivDate, hmedDate),
      };
      const dateMismatch = Object.values(compareDays).some(diff => diff != null && diff !== 0);
      const missingDate = Boolean(hivUndated) || (hmedDeath && !hmedDate) || (a6Death && !a6Date);
      const communityDeath = hivStatus === ALIVE && (a6Death || hmedDeath);
      const communityConfirmationPending = hivStatus === ALIVE && hmedDeath && !a6Death;
      const missingCause = left && /^(|0(?:\.0+)?|khong ro|chua ro|khong xac dinh|khong co|chua co|ma 7\b.*)$/.test(fold(left.deathCause));
      const proposedCause = a6 && !review ? mapDeathCause(a6.icd, a6.deathCause) : null;
      const targetStatus = review ? "" : a6Death || hmedDeath || hivDeath ? DEAD : hivStatus;
      const standardDeathDate = review ? "" : a6Date || hmedDate || hivDate;
      const confirmedForCascade = Boolean(left && !review && (
        (a6Date && (a6HivTier === 1 || tierByHiv.get(hivIdx) === 1 && a6HmedTier === 1)) ||
        (hmedDate && tierByHiv.get(hivIdx) === 1)));
      const deathDateSource = !standardDeathDate ? "" : a6Date ? "A6" : hmedDate ? "HMED" : "HIV INFO";
      const flags = [
        review && AMBIGUOUS, dateMismatch && "Lệch ngày tử vong", missingDate && "Thiếu ngày tử vong",
        communityDeath && FLAGS.hmedDeath, lostReview && FLAGS.lost,
        hivDeath && isManaged(hmedStatus) && FLAGS.hivDeath,
        communityConfirmationPending && "Chờ xác nhận với Sổ A6",
        proposedCause?.needsReview && "Cần xác minh ánh xạ nguyên nhân tử vong",
      ].filter(Boolean);
      cases.push({
        hivIdx, hmedIdx, a6Idx, a6HivTier, a6HmedTier, scenario, hivStatus, hmedStatus, a6Status: a6Death ? DEAD : "",
        hivDate, hmedDate, a6Date, compareDays, dateMismatch, missingDate, communityDeath,
        communityConfirmationPending, targetStatus, standardDeathDate, deathDateSource, proposedCause, missingCause: Boolean(missingCause),
        confirmedForCascade, flags,
        deathEvidence: hivDeath || hmedDeath || a6Death, needsReview: scenario !== "TH1" || flags.length > 0,
        action: review ? "Xác minh ghép nối trước khi đề xuất cập nhật" :
          SCENARIO_ACTIONS[scenario] || (communityDeath ? "Xác minh tử vong để cập nhật hồ sơ HIV INFO" :
            lostReview ? "Rà soát tình trạng sống còn tại cộng đồng" : "Đối chiếu nguồn tử vong còn thiếu"),
      });
    }
    return {
      cutoffDate, cases, scenarios, unmatchedA6, ambiguousA6, afterCutoffA6,
      kpi: {
        hivDeaths: hiv.filter(row => lifeLabelAtCutoff(row, cutoffDate) === DEAD).length,
        hmedDeaths: hmedPatients.filter(p => classifyHmed(p, cutoffDate) === DEAD).length,
        a6Deaths: cases.filter(row => row.a6Idx != null).length, matchedThree: scenarios.TH1,
        discrepancies: cases.filter(row => row.deathEvidence && row.needsReview).length,
        lostToReview: cases.filter(row => !row.deathEvidence).length,
      },
    };
  }

  function cascadePopulation({ hivRecords, hmedPatients, linkResult, deaths, cutoffDate = "", dataCutoff = "" }) {
    const cutoff = resolveCutoff(hmedPatients, cutoffDate);
    const link = linkResult || linkRecords(hivRecords, hmedPatients);
    const opcByHiv = new Map(link.pairs.map(pair => [pair.hivIdx, pair.hmedIdx]));
    const pendingLink = new Set(link.ambiguous.flatMap(group => group.hivIdxs));
    for (const row of deaths?.cases || []) {
      // Đối soát A6/HMED không loại người khỏi mẫu số còn sống 95-95-95 (chỉ loại tử vong theo HIV INFO).
      // Khi A6 xác lập cầu nối T1, vẫn gắn đúng hồ sơ HMED tương ứng cho cùng người.
      if (row.hivIdx != null && row.a6Idx != null && row.hmedIdx != null && row.confirmedForCascade) {
        opcByHiv.set(row.hivIdx, row.hmedIdx);
      }
    }
    const hmedDataCutoff = defaultCutoff(hmedPatients);
    const lower = cutoff ? monthAnniversary(cutoff, -12) : "";
    const eligibleDate = date => !!date && !!cutoff && date >= lower && date <= cutoff;
    const percent = (number, op, limit) => number !== null && (number < limit || number === limit && op === "<");
    return hivRecords.map((record, hivIdx) => {
      const hiv = mapHivRecord(record);
      const hmed = hmedPatients[opcByHiv.get(hivIdx)];
      // Mẫu số người nhiễm HIV còn sống: chỉ loại tử vong theo HIV INFO (không dùng tử vong HMED hay Sổ A6).
      const alive = classifyLifeAtCutoff(hiv, cutoff) === "alive";
      const reconciled = alive;
      const arv = !alive ? "inactive" : hmed ? hmedArvAtCutoff(hmed, cutoff, hmedDataCutoff) :
        pendingLink.has(hivIdx) ? "unknown" : classifyArvAtCutoff(hiv, cutoff, dataCutoff || cutoff);
      const treatedBy = arv === "active" ? hmed ? "HMED" : "HIV INFO" : "";
      let lab;
      let source = "";
      if (treatedBy) {
        const select = (candidate, from) => {
          const date = normalizeDate(candidate?.date);
          if (!eligibleDate(date)) return;
          if (!lab || date > lab.date) {
            lab = { ...candidate, date };
            source = from;
          }
        };
        if (hmed) {
          select(latestViralLoadAtCutoff(hmed, cutoff), "HMED");
        }
        select({ date: hiv.vlDate, result: hiv.vl }, "HIV INFO");
      }
      const undetected = [lab?.result, lab?.detail].some(value =>
        /^(khong phat hien|khong tim thay|undetectable)( |$)/.test(fold(value)));
      const value = fold(first(lab?.detail, lab?.result)).replace(/^<=/, "≤");
      const match = /^(<|≤)?\s*(\d+(?:[.,]\d+)*)(?:\s*(?:copies|copy|ban sao)(?:\s*\/\s*ml)?)?$/.exec(value);
      const number = match ? Number(match[2].replace(/[.,](?=\d{3}(?:[.,]|$))/g, "").replace(",", ".")) : null;
      return {
        cutoff, missingDx: !hiv.dxDate, alive, reconciled, treatedBy, arvUnknown: arv === "unknown",
        tested: !!lab, measurable: undetected || number !== null, source, undetected,
        suppressed: undetected || percent(number, match?.[1], 1000),
        below200: undetected || percent(number, match?.[1], 200),
        sex: hiv.sex || UNKNOWN, ageGroup: ageBand(hiv.birthYear, cutoff),
        permProvince: hiv.permProvince, permCommune: hiv.permCommune, curProvince: hiv.curProvince, curCommune: hiv.curCommune,
      };
    });
  }

  function quarterEnd(period) {
    const match = /^(\d{4})[- ]?Q?([1-4])$/i.exec(period || "");
    if (!match) return "";
    const month = Number(match[2]) * 3;
    return formatDate(Number(match[1]), month, new Date(Date.UTC(Number(match[1]), month, 0)).getUTCDate());
  }

  function cascade959595(options) {
    const { filters = {}, estimate, hmedPatients = [], treatmentSource } = options;
    const tt05 = treatmentSource?.kind === "tt05";
    const cutoff = tt05 ? normalizeDate(treatmentSource.endDate) || quarterEnd(treatmentSource.period) : resolveCutoff(hmedPatients, options.cutoffDate);
    const population = tt05 && options.hivRecords ? options.hivRecords.map(record => {
      const hiv = mapHivRecord(record);
      const alive = classifyLifeAtCutoff(hiv, cutoff) === "alive";
      return { ...hiv, cutoff, alive, reconciled: alive, missingDx: !hiv.dxDate,
        ageGroup: ageBand(hiv.birthYear, cutoff) };
    }) : options.population || cascadePopulation({ ...options, hivRecords: options.hivRecords || [], hmedPatients, cutoffDate: cutoff });
    const area = filters.residence === "permanent" ? "perm" : "cur";
    const result = {
      cutoffDate: cutoff, missingDx: 0, arvUnknown: 0, aliveHivInfo: 0, aliveReconciled: 0, treatedHmed: 0, treatedHivInfo: 0,
      viralTested: 0, testedHmed: 0, testedHivInfo: 0, interpretable: 0, suppressed: 0, below200: 0, undetected: 0,
    };
    for (const row of population) {
      if (filters.province && normalizeAddress(row[area + "Province"]) !== normalizeAddress(filters.province) ||
          filters.commune && normalizeAddress(row[area + "Commune"]) !== normalizeAddress(filters.commune) ||
          filters.sex && filters.sex !== row.sex || filters.ageGroup && filters.ageGroup !== row.ageGroup) continue;
      if (tt05 && row.cutoff !== cutoff) continue;
      result.missingDx += Number(Boolean(row.missingDx));
      result.arvUnknown += Number(Boolean(row.arvUnknown));
      result.aliveHivInfo += Number(Boolean(row.alive));
      result.aliveReconciled += Number(Boolean(row.reconciled));
      result.treatedHmed += Number(row.treatedBy === "HMED");
      result.treatedHivInfo += Number(row.treatedBy === "HIV INFO");
      result.viralTested += Number(Boolean(row.tested));
      result.testedHmed += Number(row.source === "HMED");
      result.testedHivInfo += Number(row.source === "HIV INFO");
      result.interpretable += Number(Boolean(row.measurable));
      result.suppressed += Number(Boolean(row.suppressed));
      result.below200 += Number(Boolean(row.below200));
      result.undetected += Number(Boolean(row.undetected));
    }
    const denominator = Number.isSafeInteger(Number(estimate)) && Number(estimate) > 0 ? Number(estimate) : null;
    const rate = (n, d) => (n != null && d ? n / d : null);
    if (treatmentSource && treatmentSource.kind === "tt05") {
      const toCount = v => (v != null && v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);
      const treated = toCount(treatmentSource.treated);
      const viralTested = toCount(treatmentSource.viralTested);
      const suppressed = toCount(treatmentSource.suppressed);
      return {
        ...result,
        treatedHmed: null,
        treatedHivInfo: null,
        testedHmed: null,
        testedHivInfo: null,
        interpretable: null,
        below200: null,
        undetected: null,
        treated,
        viralTested,
        suppressed,
        estimate: denominator,
        first95: rate(result.aliveHivInfo, denominator),
        second95: rate(treated, result.aliveHivInfo),
        third95: rate(suppressed, treated),
        coverage: rate(viralTested, treated),
        treatmentSource: {
          kind: "tt05",
          period: treatmentSource.period || "",
          periodLabel: treatmentSource.periodLabel || "",
          endDate: cutoff,
          provinces: Array.isArray(treatmentSource.provinces) ? [...treatmentSource.provinces] : [],
          missingProvinces: Array.isArray(treatmentSource.missingProvinces) ? [...treatmentSource.missingProvinces] : [],
          units: Array.isArray(treatmentSource.units) ? [...treatmentSource.units] : [],
        },
      };
    }
    const treated = result.treatedHmed + result.treatedHivInfo;
    return {
      ...result, treated, estimate: denominator, first95: rate(result.aliveHivInfo, denominator),
      second95: rate(treated, result.aliveHivInfo), third95: rate(result.suppressed, treated), coverage: rate(result.viralTested, treated),
    };
  }
  function buildExportWorkbooks({
    hivRecords, hmedPatients, a6Rows = [], linkResult, deaths, combined, cutoffDate, sources = {}, localProvince, xlsx, exportKind,
  }) {
    const api = sheetApi(xlsx);
    const cutoff = resolveCutoff(hmedPatients, cutoffDate);
    const linked = linkResult || linkRecords(hivRecords, hmedPatients);
    const deathResult = deaths || reconcileDeaths(hivRecords, hmedPatients, a6Rows, linked, cutoff);
    const joint = combined || buildCombined(hivRecords, hmedPatients, linked, cutoff, { localProvince });
    const hiv = hivRecords.map(row => mapHivRecord(row));
    const paired = !exportKind || exportKind === "reconciliation" || exportKind === "warnings" ? linked.pairs.map(pair => ({
      ...pair, check: crossCheck({ hiv: hiv[pair.hivIdx], hmed: hmedPatients[pair.hmedIdx], cutoffDate: cutoff }),
    })) : [];
    // Chỉ hàm xuất ghép họ tên, mã hồ sơ và chi tiết địa chỉ vào các danh sách báo cáo.
    const columns = ["Mã BN HIV INFO", "Mã bệnh án OPC", "Họ tên", "Năm sinh", "Giới tính"];
    const identity = (left, right) => [
      left?.patientCode || "", right?.caseCode || "", left?.name || right?.name || "",
      left?.birthYear || right?.birthYear || "", left?.sex || right?.sex || "",
    ];
    const address = (record, prefix) => record ?
      ["Address", "Commune", "Province"].map(level => record[prefix + level]).filter(Boolean).join(", ") : "";
    const toExcelDateCell = val => {
      if (typeof val !== "string") return val;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val.trim());
      if (!m) return val;
      const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
      if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return val;
      const dt = new Date(y, mo - 1, d);
      if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return val;
      return { t: "d", v: dt, z: "dd/mm/yyyy" };
    };
    const addSheet = (book, name, headers, rows) => {
      const converted = rows.map(r => (Array.isArray(r) ? r.map(toExcelDateCell) : r));
      const sheet = api.utils.aoa_to_sheet([headers, ...converted], { dateNF: "dd/mm/yyyy" });
      for (const k of Object.keys(sheet)) {
        if (k[0] === "!") continue;
        if (sheet[k] && sheet[k].t === "d" && (!sheet[k].z || /m\/d\/yy/i.test(sheet[k].z))) {
          sheet[k].z = "dd/mm/yyyy";
        }
      }
      if (rows.length) sheet["!autofilter"] = { ref: sheet["!ref"] };
      sheet["!cols"] = headers.map(header => ({ wch: Math.min(55, Math.max(16, header.length + 3)) }));
      api.utils.book_append_sheet(book, sheet, name);
    };
    const notes = book => addSheet(book, "Ghi chu", ["Nội dung", "Giá trị"], [
      ["Bảo mật", "Tài liệu chứa thông tin định danh – bảo mật"], ["Ngày chốt", cutoff],
      ["Nguồn HIV INFO", [].concat(sources.hiv || []).join(", ")],
      ["Nguồn HMED", [].concat(sources.hmed || []).join(", ")],
      ["Nguồn Sổ A6", [].concat(sources.a6 || []).join(", ")],
      ["Nguồn số đang điều trị", sources.treatment || "Bản ghi sau ghép HIV INFO – HMED"],
      ["Có ở cả hai", "Một cặp HIV INFO và HMED đã ghép theo năm tầng"],
      ["Nghi trùng", "Khớp duy nhất theo ngày XNKĐ, BHYT, thường trú hoặc tạm trú/hiện tại. Cần rà soát hồ sơ."],
      ["Chỉ HIV INFO", "Hồ sơ HIV INFO chưa có cặp HMED, phân theo trạng thái sống còn"],
      ["Chỉ HMED", "Hồ sơ HMED chưa có cặp HIV INFO, phân theo trạng thái điều trị và tỉnh thường trú"],
      [AMBIGUOUS, "Nhiều ứng viên ở cùng tầng hoặc các nguồn tử vong mâu thuẫn về đối tượng ghép"],
      [IN, "Nhóm riêng, tính trong danh sách quản lý hiện tại cùng Đang điều trị"],
      [MISSING_VISIT, "Có đợt điều trị và không có tình trạng ra khỏi chương trình nhưng thiếu cả ngày khám gần nhất và ngày hẹn tái khám; không tính đang điều trị và không tính mất dấu"],
      ["Ngày tử vong", "A6, sau đó HMED, sau đó HIV INFO. Mọi đề xuất đều cần rà soát."],
    ]);
    const book = kind => !exportKind || exportKind === kind ? api.utils.book_new() : null;
    const reconciliation = book("reconciliation");
    const warnings = book("warnings");
    const combinedBook = book("combined");
    const deathsBook = book("deaths");
    if (combinedBook) notes(combinedBook);
    if (deathsBook) notes(deathsBook);
    const pairByHmed = new Map(linked.pairs.map(pair => [pair.hmedIdx, pair]));
    if (reconciliation) {
      const total = linked.pairs.length;
      const summaryCounts = counts(paired.map(row => row.check.hmedStatus), STATES);
      const allCounts = counts(hmedPatients.map(p => classifyHmed(p, cutoff)), STATES);
      addSheet(reconciliation, "Tong_hop_trang_thai", ["Trạng thái HMED", "Toàn bộ OPC", "Đã ghép", "Tỷ lệ (%) trên cặp đã ghép"],
        Object.entries(summaryCounts).map(([label, n]) => [label, allCounts[label], n, total ? 100 * n / total : null]));

      const active = hmedPatients.flatMap((p, i) => {
        if (!isManaged(classifyHmed(p, cutoff))) return [];
        const pair = pairByHmed.get(i);
        const bhyt = p.bhyt ? p.bhytExpiry && cutoff && p.bhytExpiry < cutoff ? "Hết hạn" :
          p.bhytExpiry && cutoff ? "Còn hạn" : "Có thẻ, chưa xác định hạn" : "Chưa ghi nhận thẻ";
        return [[...identity(hiv[pair?.hivIdx], p), p.facility, p.firstArvDate || p.arvDate, p.regimen, bhyt, p.bhytExpiry]];
      });
      addSheet(reconciliation, "Danh_sach_quan_ly_hien_tai",
        [...columns, "Cơ sở OPC", "Ngày bắt đầu ARV", "Phác đồ hiện tại", "Tình trạng BHYT", "Ngày hết hạn BHYT"], active);
    }
    const deathIdentity = row => identity(hiv[row.hivIdx], hmedPatients[row.hmedIdx]);

    const deathHeaders = [...columns, "Tình huống", "HIV INFO", "HMED", "Sổ A6", "Ngày tử vong HIV INFO",
      "Ngày tử vong HMED", "Ngày tử vong A6", "A6 trừ HIV INFO (ngày)", "A6 trừ HMED (ngày)", "HMED trừ HIV INFO (ngày)",
      "Trạng thái đề xuất", "Ngày tử vong đề xuất", "Nguồn ngày đề xuất", "Nơi tử vong A6", "Nguyên nhân chính A6", "Mã VN (ICD)",
      "Nhóm HIV INFO đề xuất", "Mã nhóm HIV INFO", "Hướng xử lý", "Cảnh báo"];
    const deathRows = deathResult.cases.filter(row => (hiv[row.hivIdx] || hmedPatients[row.hmedIdx]) && row.deathEvidence);
    const deathValues = row => [
      ...deathIdentity(row), row.scenario, row.hivStatus, row.hmedStatus, row.a6Status, row.hivDate, row.hmedDate, row.a6Date,
      row.compareDays.hivToA6, row.compareDays.hmedToA6, row.compareDays.hivToHmed, row.targetStatus,
      row.standardDeathDate, row.deathDateSource, a6Rows[row.a6Idx]?.deathPlace, a6Rows[row.a6Idx]?.deathCause, a6Rows[row.a6Idx]?.icd,
      row.proposedCause?.label, row.proposedCause?.id, row.action, row.flags.join("; "),
    ];
    if (deathsBook) addSheet(deathsBook, "Doi_soat_tu_vong_A6", deathHeaders,
      deathRows.filter(row => row.a6Idx != null).map(deathValues));
    if (reconciliation) {
      addSheet(reconciliation, "Doi_soat_tu_vong_3_file", deathHeaders, deathRows.map(deathValues));
      const alerts = deathRows.filter(row => a6Rows[row.a6Idx] && row.hivStatus === ALIVE)
        .map(row => ({ row, record: a6Rows[row.a6Idx], hiv: hiv[row.hivIdx] }))
        .sort((a, b) => (a.record.curProvince || a.hiv.curProvince).localeCompare(b.record.curProvince || b.hiv.curProvince, "vi") ||
          (a.record.curCommune || a.hiv.curCommune).localeCompare(b.record.curCommune || b.hiv.curCommune, "vi"));
      addSheet(reconciliation, "Canh_bao_A6_chua_cap_nhat_DT", [...columns, "Tỉnh", "Xã/phường", "Ngày tử vong", "Nơi tử vong",
        "Nguyên nhân chính A6", "Mã VN (ICD)", "Nhóm HIV INFO đề xuất", "Đầu mối xã/phường", "Đầu mối CDC", "Cảnh báo"],
      alerts.map(({ row, record, hiv: left }) => {
        const province = record.curProvince || left.curProvince;
        const commune = record.curCommune || left.curCommune;
        return [...deathIdentity(row), province, commune, row.a6Date, record.deathPlace, record.deathCause, record.icd,
          row.proposedCause?.label || "", commune ? "Trạm Y tế " + commune : "", province ? "CDC " + province : "", row.flags.join("; ")];
      }));
      addSheet(reconciliation, "Lech_trang_thai_OPC_DT", [...columns, "Trạng thái người nhiễm", "Điều trị HIV INFO",
        "Điều trị HMED", "XNKĐ HIV INFO", "XNKĐ HMED", "Ngày ARV HIV INFO", "Ngày ARV HMED", "Cảnh báo"],
      paired.filter(row => row.check.statusFlags.length).map(row => {
        const left = hiv[row.hivIdx];
        const right = hmedPatients[row.hmedIdx];
        return [...identity(left, right), row.check.hivStatus, left.treatStatus, row.check.hmedStatus, left.dxDate, right.dxDate,
          left.arvDate, right.firstArvDate || right.arvDate, row.check.statusFlags.join("; ")];
      }));
      addSheet(reconciliation, "Chua_ghep_duoc", [...columns, "Nhóm", "Nguồn hồ sơ", "HIV INFO", "HMED", "Tầng"],
        joint.filter(row => row.nhom !== BOTH).map(row => [
          ...identity(hiv[row.hivIdx], hmedPatients[row.hmedIdx]), row.nhom, row.hivIdx != null ? "HIV INFO" : "HMED",
          row.hivStatus, row.hmedStatus, row.tier,
        ]));
    }
    if (warnings) {
      addSheet(warnings, "Canh_bao_Doi_CCCD", [...columns, "Cơ sở", "CMND", "Cảnh báo"],
        hmedPatients.flatMap((p, index) => {
          const id = normalizeId(p.id || p.cmnd);
          if (!/^\d{9}$/.test(id)) return [];
          return [[...identity(hiv[pairByHmed.get(index)?.hivIdx], p), p.facility, id, CMND_FLAG]];
        }));
      for (const [prefix, flag, sheet] of [
        ["perm", FLAGS.permanent, "Lech_Dia_chi_Thuong_tru"],
        ["cur", FLAGS.current, "Lech_Dia_chi_Hien_tai"],
      ]) {
        addSheet(warnings, sheet, [...columns, "Địa chỉ HIV INFO", "Địa chỉ HMED", "Cảnh báo"],
          paired.filter(row => row.check.flags.includes(flag)).map(row => {
            const left = hiv[row.hivIdx];
            const right = hmedPatients[row.hmedIdx];
            return [...identity(left, right), address(left, prefix), address(right, prefix), flag];
          }));
      }
      addSheet(warnings, "Lech_Doi_tuong", [...columns, "Nhóm HIV INFO", "Nhóm HMED", "Cảnh báo"],
        paired.filter(row => row.check.flags.includes(FLAGS.risk)).map(row => {
          const left = hiv[row.hivIdx];
          const right = hmedPatients[row.hmedIdx];
          return [...identity(left, right), riskGroups(left.risk).join("; "), riskGroups(right.risk).join("; "), FLAGS.risk];
        }));
      addSheet(warnings, "Lech_Ngay_XNKD", [...columns, "Ngày XNKĐ HIV INFO", "Ngày XNKĐ HMED", "HMED trừ HIV INFO (ngày)", "Cảnh báo"],
        paired.filter(row => row.check.flags.includes(FLAGS.dxDate)).map(row => {
          const left = hiv[row.hivIdx];
          const right = hmedPatients[row.hmedIdx];
          return [...identity(left, right), left.dxDate, normalizeDate(right.dxDate), row.check.dxDateDeltaDays, FLAGS.dxDate];
        }));
    }
    if (combinedBook) addSheet(combinedBook, "Bo_du_lieu_chung", [...columns, "STT", "Nhóm", "Phân nhóm", "Tầng ghép", "HIV INFO",
      "Trạng thái HMED", "Chuyển đến", "Địa bàn", "Nhóm tuổi", "Tỉnh thường trú", "Xã thường trú", "Tỉnh hiện tại",
      "Xã hiện tại", "Ngày bắt đầu ARV", "Cơ sở", "Phác đồ", "TLVR gần nhất", "Ngày khám gần nhất", "Ngày hẹn gần nhất"],
    joint.map(row => [
      ...identity(hiv[row.hivIdx], hmedPatients[row.hmedIdx]), row.id, row.nhom, row.subGroup, row.tier,
      row.hivStatus, row.hmedStatus, row.transferredIn ? "Có" : "", row.jurisdiction, row.ageGroup,
      row.permProvince, row.permCommune, row.curProvince, row.curCommune, row.arvDate, row.facility, row.regimen,
      row.viralLoad, row.lastVisitDate, row.nextVisitDate,
    ]));
    const books = { reconciliation, warnings, combined: combinedBook, deaths: deathsBook };
    return exportKind ? books[exportKind] : books;
  }

  return {
    normalize, validateIdOpc, parseHmed, classifyHmed, analyzeHmed, mapHivRecord, linkRecords, crossCheck,
    classifyLifeAtCutoff, classifyArvAtCutoff, episodeAtCutoff, latestViralLoadAtCutoff, hmedDataCutoff: defaultCutoff,
    buildCombined, summarizeCombined, parseA6, reconcileDeaths, mapDeathCause, buildExportWorkbooks,
    mergeA6, mergeHmed, formatHmedSummary, sha256Hex, cascadePopulation, cascade959595, riskGroups, STATES: Object.freeze(STATES),
    FLAGS: Object.freeze(FLAGS), CMND_FLAG, TIER_LABELS: Object.freeze(TIER_LABELS), SCENARIO_ACTIONS: Object.freeze(SCENARIO_ACTIONS),
  };
}
const HEADLink = createLinkageEngine();
if (typeof module !== "undefined") module.exports = HEADLink;
else window.HEADLink = HEADLink;
