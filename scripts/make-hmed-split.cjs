"use strict";

const fs = require("node:fs");
const path = require("node:path");
const XLSX = require("../src/vendor/xlsx.js");
const HEADLink = require("../src/modules/linkage/engine.js");

const root = path.resolve(__dirname, "..");
const srcPath = path.join(root, "testdata", "synth", "HMED_synth.xlsx");
const outDir = path.join(root, "testdata", "hmed_split");

const clean = (v) => String(v ?? "").replace(/[\uFEFF\u200B-\u200D]/g, "").trim();
const fold = (v) =>
  clean(v)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
const colKey = (v) => fold(v).replace(/[^a-z0-9]/g, "");

function readSheetAoa(wb, name) {
  return XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: "" });
}

function findCol(headerRow, ...aliases) {
  const keys = headerRow.map(colKey);
  for (const alias of aliases) {
    const idx = keys.indexOf(colKey(alias));
    if (idx >= 0) return idx;
  }
  return -1;
}

function buildWorkbookFromRows(templateWb, headings, sheetRows) {
  const out = XLSX.utils.book_new();
  for (const sheetName of templateWb.SheetNames) {
    const aoa = [...headings[sheetName], ...(sheetRows[sheetName] || [])];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const srcWs = templateWb.Sheets[sheetName];
    if (srcWs["!merges"]) {
      ws["!merges"] = srcWs["!merges"].filter((r) => r.e.r < headings[sheetName].length);
    }
    XLSX.utils.book_append_sheet(out, ws, sheetName);
  }
  return out;
}

function writeBook(book, fileName) {
  fs.mkdirSync(outDir, { recursive: true });
  const target = path.join(outDir, fileName);
  fs.writeFileSync(target, XLSX.write(book, { type: "buffer", bookType: "xlsx", compression: true }));
  return target;
}

function setCols(row, headerRow, updates) {
  const copy = row.slice();
  for (const [label, value] of Object.entries(updates)) {
    const idx = findCol(headerRow, label);
    if (idx >= 0) copy[idx] = value;
  }
  return copy;
}

function generate() {
  if (!fs.existsSync(srcPath)) {
    throw new Error("Thiếu file nguồn " + srcPath + ". Hãy chạy node scripts/make-synth-linkage.cjs trước.");
  }
  const templateWb = XLSX.read(fs.readFileSync(srcPath), { type: "buffer" });
  const [peopleSheet, epSheet, visitSheet, labSheet, tbSheet] = templateWb.SheetNames;

  const headings = {};
  const dataRows = {};
  for (const s of templateWb.SheetNames) {
    const aoa = readSheetAoa(templateWb, s);
    const headLen = s === peopleSheet ? 3 : 2;
    headings[s] = aoa.slice(0, headLen);
    dataRows[s] = aoa.slice(headLen).filter((r) => r.some((v) => v !== ""));
  }

  const pHead = headings[peopleSheet][1];
  const eHead = headings[epSheet][1];
  const vHead = headings[visitSheet][1];
  const lHead = headings[labSheet][1];
  const tHead = headings[tbSheet][1];

  const pUuidCol = findCol(pHead, "Mã UUID của bệnh nhân", "Mã UUID", "UUID");
  const eUuidCol = findCol(eHead, "Mã UUID của bệnh nhân", "Mã UUID", "UUID");
  const vUuidCol = findCol(vHead, "Mã UUID của bệnh nhân", "Mã UUID", "UUID");
  const lUuidCol = findCol(lHead, "Mã UUID của bệnh nhân", "Mã UUID", "UUID");
  const tUuidCol = findCol(tHead, "Mã UUID của bệnh nhân", "Mã UUID", "UUID");

  const indexRows = (rows, uuidCol) => {
    const map = new Map();
    for (const r of rows) {
      const u = clean(r[uuidCol]).toLowerCase();
      if (!u) continue;
      if (!map.has(u)) map.set(u, []);
      map.get(u).push(r);
    }
    return map;
  };

  const epByUuid = indexRows(dataRows[epSheet], eUuidCol);
  const visitByUuid = indexRows(dataRows[visitSheet], vUuidCol);
  const labByUuid = indexRows(dataRows[labSheet], lUuidCol);
  const tbByUuid = indexRows(dataRows[tbSheet], tUuidCol);

  const peopleRows = dataRows[peopleSheet];
  const totalPeople = peopleRows.length;

  function makeSubsetBook(rowList, transform) {
    const buckets = {
      [peopleSheet]: [],
      [epSheet]: [],
      [visitSheet]: [],
      [labSheet]: [],
      [tbSheet]: [],
    };
    const seenUuids = new Set();
    rowList.forEach((rawRow, idx) => {
      const u = clean(rawRow[pUuidCol]).toLowerCase();
      let pRow = rawRow.slice();
      pRow[0] = idx + 1;
      let eRows = (epByUuid.get(u) || []).map((r) => r.slice());
      let vRows = (visitByUuid.get(u) || []).map((r) => r.slice());
      let lRows = (labByUuid.get(u) || []).map((r) => r.slice());
      let tRows = (tbByUuid.get(u) || []).map((r) => r.slice());

      if (transform) {
        const res = transform({ pRow, eRows, vRows, lRows, tRows, uuid: u, idx });
        pRow = res.pRow;
        eRows = res.eRows;
        vRows = res.vRows;
        lRows = res.lRows;
        tRows = res.tRows;
      }

      buckets[peopleSheet].push(pRow);
      if (!seenUuids.has(u)) {
        seenUuids.add(u);
        buckets[epSheet].push(...eRows);
        buckets[visitSheet].push(...vRows);
        buckets[labSheet].push(...lRows);
        buckets[tbSheet].push(...tRows);
      }
    });
    return buildWorkbookFromRows(templateWb, headings, buckets);
  }

  // (a) 3 disjoint files partitioning all 937 patients (keeping ambiguous pairs 900-905 together in part 3)
  const cut1 = Math.floor(totalPeople / 3); // 312
  const cut2 = Math.floor((totalPeople * 2) / 3); // 624
  const partA1 = peopleRows.slice(0, cut1);
  const partA2 = peopleRows.slice(cut1, cut2);
  const partA3 = peopleRows.slice(cut2);

  writeBook(makeSubsetBook(partA1), "a_part1.xlsx");
  writeBook(makeSubsetBook(partA2), "a_part2.xlsx");
  writeBook(makeSubsetBook(partA3), "a_part3.xlsx");

  // (b) 2 files with exactly 20 patients duplicated identically across both files
  const half = Math.floor(totalPeople / 2); // 468
  const partB1 = peopleRows.slice(0, half);
  const dupB20 = peopleRows.slice(10, 30); // 20 patients
  const partB2 = [...peopleRows.slice(half), ...dupB20];

  writeBook(makeSubsetBook(partB1), "b_part1.xlsx");
  writeBook(makeSubsetBook(partB2), "b_part2.xlsx");

  // (c) 2 files (2 old provinces merging into 1 new province) with 10 patients transferring OPC
  // Pick 100 patients for old province 1 (Bình Dương / OPC Thủ Dầu Một) and 100 for old province 2 (TP. Hồ Chí Minh / OPC Quận 1).
  // Pick 10 Tier-1 patients with valid 12-digit CCCD from pool 1 to transfer to pool 2:
  //   - Because HMED creates a new UUID when transferring OPC, all 10 get a new UUID & new caseCode at OPC 2 while keeping valid CCCD.
  const parsedOrig = HEADLink.parseHmed(templateWb, { xlsx: XLSX });
  const cPool1Indices = [];
  const cPool2Indices = [];
  const transferIndices = [];

  for (let i = 10; i < 400 && (cPool1Indices.length < 100 || cPool2Indices.length < 100); i++) {
    const pt = parsedOrig.patients[i];
    if (!pt || !pt.hasEpisode) continue;
    if (
      transferIndices.length < 10 &&
      pt.idCheck?.kind === "CCCD12" &&
      pt.idCheck.flags.length === 0 &&
      pt.name &&
      pt.sex &&
      pt.birthYear
    ) {
      transferIndices.push(i);
      cPool1Indices.push(i);
      continue;
    }
    if (cPool1Indices.length < 100) cPool1Indices.push(i);
    else if (cPool2Indices.length < 100) cPool2Indices.push(i);
  }

  const transferSet = new Set(transferIndices);
  const transferOrder = new Map(transferIndices.map((idx, pos) => [idx, pos]));

  const c1Rows = cPool1Indices.map((i) => ({ raw: peopleRows[i], origIdx: i }));
  const c2Rows = [
    ...cPool2Indices.map((i) => ({ raw: peopleRows[i], origIdx: i, isTransferIn: false })),
    ...transferIndices.map((i) => ({ raw: peopleRows[i], origIdx: i, isTransferIn: true })),
  ];

  const c1Buckets = { [peopleSheet]: [], [epSheet]: [], [visitSheet]: [], [labSheet]: [], [tbSheet]: [] };
  c1Rows.forEach(({ raw, origIdx }, idx) => {
    const u = clean(raw[pUuidCol]).toLowerCase();
    const isTr = transferSet.has(origIdx);
    const pUpd = {
      "Cơ sở": "OPC Thủ Dầu Một",
      "Tên cơ sở": "OPC Thủ Dầu Một",
      "Tỉnh": "Bình Dương",
      "Tên tỉnh": "Bình Dương",
    };
    if (isTr) {
      Object.assign(pUpd, {
        "Loại bệnh nhân": "Bệnh nhân mới",
        "Ngày bắt đầu ĐT thuốc kháng HIV": "2022-01-03",
        "Ngày bắt đầu điều trị": "2022-01-03",
        "Ngày kết thúc điều trị": "2024-03-10",
        "Lý do kết thúc điều trị": "Chuyển đi",
        "Cơ sở chuyển đi": "OPC Quận 1",
        "Ngày chuyển đến cơ sở hiện tại": "",
        "Ngày khám gần nhất": "2024-03-01",
        "Ngày hẹn khám gần nhất": "2024-04-01",
      });
    }
    const pRow = setCols(raw, pHead, pUpd);
    pRow[0] = idx + 1;
    c1Buckets[peopleSheet].push(pRow);

    if (isTr) {
      const baseEp = (epByUuid.get(u) || [])[0] || new Array(eHead.length).fill("");
      c1Buckets[epSheet].push(
        setCols(baseEp, eHead, {
          "Mã UUID của bệnh nhân": raw[pUuidCol],
          "Loại bệnh nhân": "Bệnh nhân mới",
          "Ngày bắt đầu ĐT thuốc kháng HIV": "2022-01-03",
          "Ngày bắt đầu điều trị": "2022-01-03",
          "Ngày kết thúc điều trị": "2024-03-10",
          "Lý do kết thúc điều trị": "Chuyển đi",
          "Cơ sở chuyển đi": "OPC Quận 1",
          "Ngày chuyển đến cơ sở hiện tại": "",
          "Ngày khám cuối cùng": "2024-03-01",
          "Ngày hẹn khám cuối cùng": "2024-04-01",
          "Cơ sở": "OPC Thủ Dầu Một",
          "Tỉnh": "Bình Dương",
        }),
      );
      const baseVisit = (visitByUuid.get(u) || [])[0] || new Array(vHead.length).fill("");
      c1Buckets[visitSheet].push(
        setCols(baseVisit, vHead, {
          "Mã UUID của bệnh nhân": raw[pUuidCol],
          "Ngày bắt đầu điều trị": "2022-01-03",
          "Ngày khám": "2024-01-05",
          "Ngày hẹn khám": "2024-03-01",
          "Phác đồ điều trị mới": "TDF/3TC/DTG",
        }),
        setCols(baseVisit, vHead, {
          "Mã UUID của bệnh nhân": raw[pUuidCol],
          "Ngày bắt đầu điều trị": "2022-01-03",
          "Ngày khám": "2024-03-01",
          "Ngày hẹn khám": "2024-04-01",
          "Phác đồ điều trị mới": "TDF/3TC/DTG",
        }),
      );
    } else {
      for (const r of epByUuid.get(u) || []) {
        c1Buckets[epSheet].push(setCols(r, eHead, { "Cơ sở": "OPC Thủ Dầu Một", "Tỉnh": "Bình Dương" }));
      }
      for (const r of visitByUuid.get(u) || []) c1Buckets[visitSheet].push(r.slice());
    }
    for (const r of labByUuid.get(u) || []) c1Buckets[labSheet].push(r.slice());
    for (const r of tbByUuid.get(u) || []) c1Buckets[tbSheet].push(r.slice());
  });

  const c2Buckets = { [peopleSheet]: [], [epSheet]: [], [visitSheet]: [], [labSheet]: [], [tbSheet]: [] };
  const transferInfo = [];
  c2Rows.forEach(({ raw, origIdx, isTransferIn }, idx) => {
    const u = clean(raw[pUuidCol]).toLowerCase();
    const trPos = transferOrder.get(origIdx);
    const newUuid = isTransferIn ? `SYNTH-TR-UUID-${String(trPos + 1).padStart(2, "0")}` : raw[pUuidCol];
    const newCaseCode = isTransferIn ? `HCM-TR-${String(trPos + 1).padStart(3, "0")}` : raw[findCol(pHead, "Mã bệnh án", "Mã OPC")];

    const pUpd = {
      "Cơ sở": "OPC Quận 1",
      "Tên cơ sở": "OPC Quận 1",
      "Tỉnh": "TP. Hồ Chí Minh",
      "Tên tỉnh": "TP. Hồ Chí Minh",
    };
    if (isTransferIn) {
      Object.assign(pUpd, {
        "Mã UUID của bệnh nhân": newUuid,
        "Mã bệnh án": newCaseCode,
        "Loại bệnh nhân": "Bệnh nhân chuyển tuyến",
        "Ngày bắt đầu ĐT thuốc kháng HIV": "2022-01-03",
        "Ngày bắt đầu điều trị": "2024-03-20",
        "Ngày chuyển đến cơ sở hiện tại": "2024-03-20",
        "Ngày kết thúc điều trị": "",
        "Lý do kết thúc điều trị": "",
        "Cơ sở chuyển đi": "",
        "Ngày khám gần nhất": "2024-05-01",
        "Ngày hẹn khám gần nhất": "2024-07-15",
      });
      transferInfo.push({
        origUuid: u,
        destUuid: clean(newUuid).toLowerCase(),
        matchMode: "cccd",
        cccd: parsedOrig.patients[origIdx].cccd,
      });
    }
    const pRow = setCols(raw, pHead, pUpd);
    pRow[0] = idx + 1;
    c2Buckets[peopleSheet].push(pRow);

    if (isTransferIn) {
      const baseEp = (epByUuid.get(u) || [])[0] || new Array(eHead.length).fill("");
      c2Buckets[epSheet].push(
        setCols(baseEp, eHead, {
          "Mã UUID của bệnh nhân": newUuid,
          "Loại bệnh nhân": "Bệnh nhân chuyển tuyến",
          "Ngày bắt đầu ĐT thuốc kháng HIV": "2022-01-03",
          "Ngày bắt đầu điều trị": "2024-03-20",
          "Ngày chuyển đến cơ sở hiện tại": "2024-03-20",
          "Ngày kết thúc điều trị": "",
          "Lý do kết thúc điều trị": "",
          "Cơ sở chuyển đi": "",
          "Ngày khám cuối cùng": "2024-05-01",
          "Ngày hẹn khám cuối cùng": "2024-07-15",
          "Cơ sở": "OPC Quận 1",
          "Tỉnh": "TP. Hồ Chí Minh",
        }),
      );
      const baseVisit = (visitByUuid.get(u) || [])[0] || new Array(vHead.length).fill("");
      c2Buckets[visitSheet].push(
        setCols(baseVisit, vHead, {
          "Mã UUID của bệnh nhân": newUuid,
          "Ngày bắt đầu điều trị": "2024-03-20",
          "Ngày khám": "2024-03-20",
          "Ngày hẹn khám": "2024-05-01",
          "Phác đồ điều trị mới": "TDF/3TC/DTG",
        }),
        setCols(baseVisit, vHead, {
          "Mã UUID của bệnh nhân": newUuid,
          "Ngày bắt đầu điều trị": "2024-03-20",
          "Ngày khám": "2024-05-01",
          "Ngày hẹn khám": "2024-07-15",
          "Phác đồ điều trị mới": "TDF/3TC/DTG",
        }),
      );
    } else {
      for (const r of epByUuid.get(u) || []) {
        c2Buckets[epSheet].push(setCols(r, eHead, { "Cơ sở": "OPC Quận 1", "Tỉnh": "TP. Hồ Chí Minh" }));
      }
      for (const r of visitByUuid.get(u) || []) c2Buckets[visitSheet].push(r.slice());
      for (const r of labByUuid.get(u) || []) c2Buckets[labSheet].push(r.slice());
      for (const r of tbByUuid.get(u) || []) c2Buckets[tbSheet].push(r.slice());
    }
  });

  writeBook(buildWorkbookFromRows(templateWb, headings, c1Buckets), "c_tinh_cu1.xlsx");
  writeBook(buildWorkbookFromRows(templateWb, headings, c2Buckets), "c_tinh_cu2.xlsx");

  // (d) 2 files (d_file1.xlsx, d_file2.xlsx) testing OPC transfer linking with NEW UUIDs:
  //   - Within-file (in d_file1.xlsx) and cross-file (d_file1.xlsx -> d_file2.xlsx)
  //   - >= 3 cases per key: CCCD (5, incl. 1 three-hop chain), CMND (4: 2x 9-digit + 2x 12-digit),
  //     BHYT (4), HT+NS+Giới+XNKĐ (4) => 17 linked OPC transfers total
  //   - 5 decoy groups (11 rows, 0 merged): 3-cluster ambiguous, >30d overlap, same facility, sex conflict, birthYear conflict
  const d1Buckets = { [peopleSheet]: [], [epSheet]: [], [visitSheet]: [], [labSheet]: [], [tbSheet]: [] };
  const d2Buckets = { [peopleSheet]: [], [epSheet]: [], [visitSheet]: [], [labSheet]: [], [tbSheet]: [] };

  const blankPerson = new Array(pHead.length).fill("");
  const blankEp = new Array(eHead.length).fill("");
  const blankVisit = new Array(vHead.length).fill("");

  function appendSyntheticPatient(targetBuckets, spec) {
    const seq = targetBuckets[peopleSheet].length + 1;
    const pRow = setCols(blankPerson, pHead, {
      "STT": seq,
      "Mã bệnh án": spec.caseCode,
      "Họ tên": spec.name,
      "Ngày sinh": spec.birthYear ? `15/06/${spec.birthYear}` : "",
      "Năm sinh": spec.birthYear || "",
      "Giới tính": spec.sex || "",
      "CMND/CCCD": spec.id || "",
      "Số thẻ BHYT": spec.bhyt || "",
      "Ngày hết hạn BHYT": spec.bhyt ? "31/12/2025" : "",
      "Cơ sở": spec.facility,
      "Tỉnh": spec.province || "TP. Hồ Chí Minh",
      "Mã UUID của bệnh nhân": spec.uuid,
      "Loại bệnh nhân": spec.patientType || "Bệnh nhân mới",
      "Ngày khẳng định HIV": spec.dxDate || "",
      "Ngày bắt đầu ĐT thuốc kháng HIV": spec.firstArvDate || spec.startDate || "",
      "Phác đồ ban đầu": "TDF/3TC/DTG",
      "Cơ sở chuyển đi": spec.transferToFacility || "",
      "Ngày chuyển đến cơ sở hiện tại": spec.transferFromDate || "",
      "Ngày khám gần nhất": spec.lastVisitDate || "",
      "Ngày hẹn khám gần nhất": spec.nextVisitDate || "",
      "Ngày bắt đầu điều trị": spec.startDate || "",
      "Ngày kết thúc điều trị": spec.endDate || "",
      "Lý do kết thúc điều trị": spec.endReason || "",
    });
    targetBuckets[peopleSheet].push(pRow);

    const eRow = setCols(blankEp, eHead, {
      "STT": targetBuckets[epSheet].length + 1,
      "Mã bệnh án": spec.caseCode,
      "Giới tính": spec.sex || "",
      "Loại bệnh nhân": spec.patientType || "Bệnh nhân mới",
      "Ngày khẳng định HIV": spec.dxDate || "",
      "Ngày bắt đầu ĐT thuốc kháng HIV": spec.firstArvDate || spec.startDate || "",
      "Phác đồ ban đầu": "TDF/3TC/DTG",
      "Cơ sở chuyển đi": spec.transferToFacility || "",
      "Ngày chuyển đến cơ sở hiện tại": spec.transferFromDate || "",
      "Ngày khám cuối cùng": spec.lastVisitDate || "",
      "Ngày hẹn khám cuối cùng": spec.nextVisitDate || "",
      "Ngày bắt đầu điều trị": spec.startDate || "",
      "Ngày kết thúc điều trị": spec.endDate || "",
      "Lý do kết thúc điều trị": spec.endReason || "",
      "Cơ sở": spec.facility,
      "Tỉnh": spec.province || "TP. Hồ Chí Minh",
      "Mã UUID của bệnh nhân": spec.uuid,
    });
    targetBuckets[epSheet].push(eRow);

    for (const v of spec.visits || []) {
      const vRow = setCols(blankVisit, vHead, {
        "STT": targetBuckets[visitSheet].length + 1,
        "Mã bệnh án": spec.caseCode,
        "Ngày bắt đầu điều trị": spec.startDate || "",
        "Ngày khám": v.date,
        "Ngày hẹn khám": v.nextDate || "",
        "Phác đồ điều trị mới": "TDF/3TC/DTG",
        "Tên cơ sở": spec.facility,
        "Tên tỉnh": spec.province || "TP. Hồ Chí Minh",
        "Mã UUID của bệnh nhân": spec.uuid,
      });
      targetBuckets[visitSheet].push(vRow);
    }
  }

  // 20 background patients in d_file1 (OPC Bình Thạnh) + 20 in d_file2 (OPC Gò Vấp)
  const dBgCount1 = 20;
  const dBgCount2 = 20;
  for (let i = 0; i < dBgCount1; i++) {
    const yr = 1975 + (i % 25);
    const sx = i % 2 === 0 ? "Nam" : "Nữ";
    const sexDigit = sx === "Nam" ? "0" : "1";
    const cccd = `079${sexDigit}${String(yr).slice(2)}800${String(i + 1).padStart(3, "0")}`;
    appendSyntheticPatient(d1Buckets, {
      uuid: `D-BG1-UUID-${String(i + 1).padStart(3, "0")}`,
      caseCode: `BT-BG-${String(i + 1).padStart(3, "0")}`,
      name: `Bệnh Nhân Nền Một ${String(i + 1).padStart(2, "0")}`,
      sex: sx,
      birthYear: yr,
      id: cccd,
      facility: "OPC Bình Thạnh",
      patientType: "Bệnh nhân mới",
      firstArvDate: "2022-05-01",
      startDate: "2022-05-01",
      lastVisitDate: "2024-05-01",
      nextVisitDate: "2024-07-15",
      visits: [{ date: "2024-05-01", nextDate: "2024-07-15" }],
    });
  }
  for (let i = 0; i < dBgCount2; i++) {
    const yr = 1976 + (i % 24);
    const sx = i % 2 === 0 ? "Nữ" : "Nam";
    const sexDigit = sx === "Nam" ? "0" : "1";
    const cccd = `079${sexDigit}${String(yr).slice(2)}810${String(i + 1).padStart(3, "0")}`;
    appendSyntheticPatient(d2Buckets, {
      uuid: `D-BG2-UUID-${String(i + 1).padStart(3, "0")}`,
      caseCode: `GV-BG-${String(i + 1).padStart(3, "0")}`,
      name: `Bệnh Nhân Nền Hai ${String(i + 1).padStart(2, "0")}`,
      sex: sx,
      birthYear: yr,
      id: cccd,
      facility: "OPC Gò Vấp",
      patientType: "Bệnh nhân mới",
      firstArvDate: "2022-06-01",
      startDate: "2022-06-01",
      lastVisitDate: "2024-05-01",
      nextVisitDate: "2024-07-15",
      visits: [{ date: "2024-05-01", nextDate: "2024-07-15" }],
    });
  }

  const dTransfers = [];
  function addTwoHopTransfer(cfg) {
    const srcBucket = cfg.srcFile === 1 ? d1Buckets : d2Buckets;
    const dstBucket = cfg.dstFile === 1 ? d1Buckets : d2Buckets;
    const oldUuid = `D-${cfg.code}-OLD`;
    const newUuid = `D-${cfg.code}-NEW`;
    appendSyntheticPatient(srcBucket, {
      uuid: oldUuid,
      caseCode: `OLD-${cfg.code}`,
      name: cfg.oldName || cfg.name,
      sex: cfg.sex,
      birthYear: cfg.birthYear,
      id: cfg.oldId ?? cfg.id ?? "",
      bhyt: cfg.oldBhyt ?? cfg.bhyt ?? "",
      dxDate: cfg.dxDate || "",
      facility: cfg.oldFacility,
      patientType: "Bệnh nhân mới",
      firstArvDate: cfg.firstArvDate,
      startDate: cfg.firstArvDate,
      endDate: cfg.oldEndDate,
      endReason: cfg.oldEndReason ?? "Chuyển đi",
      transferToFacility: cfg.newFacility,
      lastVisitDate: cfg.oldLastVisit,
      nextVisitDate: cfg.oldNextVisit || "2024-04-01",
      visits: [
        { date: "2024-01-05", nextDate: cfg.oldLastVisit },
        { date: cfg.oldLastVisit, nextDate: cfg.oldNextVisit || "2024-04-01" },
      ],
    });
    appendSyntheticPatient(dstBucket, {
      uuid: newUuid,
      caseCode: `NEW-${cfg.code}`,
      name: cfg.newName || cfg.name,
      sex: cfg.sex,
      birthYear: cfg.birthYear,
      id: cfg.newId ?? cfg.id ?? "",
      bhyt: cfg.newBhyt ?? cfg.bhyt ?? "",
      dxDate: cfg.dxDate || "",
      facility: cfg.newFacility,
      patientType: "Bệnh nhân chuyển tuyến",
      firstArvDate: cfg.dstFirstArvDate || cfg.newStartDate,
      startDate: cfg.newStartDate,
      transferFromDate: cfg.newStartDate,
      endDate: "",
      endReason: "",
      lastVisitDate: cfg.newLastVisit || "2024-05-01",
      nextVisitDate: cfg.newNextVisit || "2024-07-15",
      visits: [
        { date: cfg.newStartDate, nextDate: cfg.newLastVisit || "2024-05-01" },
        { date: cfg.newLastVisit || "2024-05-01", nextDate: cfg.newNextVisit || "2024-07-15" },
      ],
    });
    dTransfers.push({
      code: cfg.code,
      key: cfg.key,
      scope: cfg.srcFile === cfg.dstFile ? "within-file" : "cross-file",
      oldUuid: oldUuid.toLowerCase(),
      newUuid: newUuid.toLowerCase(),
      expectedFacility: cfg.newFacility,
      expectedFirstArvDate: cfg.firstArvDate,
      expectedFiles: cfg.srcFile === cfg.dstFile ? ["d_file1.xlsx"] : ["d_file1.xlsx", "d_file2.xlsx"],
    });
  }

  // Key 1: CCCD (4 two-hop + 1 three-hop chain = 5 cases)
  addTwoHopTransfer({
    code: "CCCD-W1", key: "cccd", srcFile: 1, dstFile: 1,
    name: "Nguyễn Văn Căn Cước Một", sex: "Nam", birthYear: 1988, id: "079088901001",
    oldFacility: "OPC Thủ Đức", newFacility: "OPC Bình Thạnh",
    firstArvDate: "2021-02-10", oldEndDate: "2024-02-10", oldLastVisit: "2024-02-05", newStartDate: "2024-02-20",
  });
  addTwoHopTransfer({
    code: "CCCD-W2", key: "cccd", srcFile: 1, dstFile: 1,
    name: "Trần Thị Căn Cước Hai", sex: "Nữ", birthYear: 1991, id: "079191901002",
    oldFacility: "OPC Quận 3", newFacility: "OPC Bình Thạnh",
    // Tests 9-day overlap (<= 30 days tolerance)
    firstArvDate: "2021-06-01", oldEndDate: "2024-03-05", oldLastVisit: "2024-03-01", newStartDate: "2024-02-25",
  });
  addTwoHopTransfer({
    code: "CCCD-X1", key: "cccd", srcFile: 1, dstFile: 2,
    name: "Lê Văn Căn Cước Ba", sex: "Nam", birthYear: 1984, id: "079084901003",
    oldFacility: "OPC Thủ Đức", newFacility: "OPC Gò Vấp",
    firstArvDate: "2020-11-15", oldEndDate: "2024-03-10", oldLastVisit: "2024-03-01", newStartDate: "2024-03-20",
  });
  addTwoHopTransfer({
    code: "CCCD-X2", key: "cccd", srcFile: 1, dstFile: 2,
    name: "Phạm Thị Căn Cước Bốn", sex: "Nữ", birthYear: 1995, id: "079195901004",
    oldFacility: "OPC Quận 3", newFacility: "OPC Gò Vấp",
    // Same-day transfer
    firstArvDate: "2022-03-01", oldEndDate: "2024-04-01", oldLastVisit: "2024-04-01", newStartDate: "2024-04-01",
  });

  // 3-hop chain (OPC Thủ Đức -> OPC Bình Thạnh in d_file1 -> OPC Gò Vấp in d_file2)
  appendSyntheticPatient(d1Buckets, {
    uuid: "D-CCCD-CHAIN-1", caseCode: "CH1-001",
    name: "Hoàng Văn Chuỗi Chuyển", sex: "Nam", birthYear: 1986, id: "079086901005",
    facility: "OPC Thủ Đức", patientType: "Bệnh nhân mới",
    firstArvDate: "2020-01-10", startDate: "2020-01-10",
    endDate: "2023-03-10", endReason: "Chuyển đi", transferToFacility: "OPC Bình Thạnh",
    lastVisitDate: "2023-03-01", nextVisitDate: "2023-04-01",
    visits: [{ date: "2023-03-01", nextDate: "2023-04-01" }],
  });
  appendSyntheticPatient(d1Buckets, {
    uuid: "D-CCCD-CHAIN-2", caseCode: "CH2-001",
    name: "Hoàng Văn Chuỗi Chuyển", sex: "Nam", birthYear: 1986, id: "079086901005",
    facility: "OPC Bình Thạnh", patientType: "Bệnh nhân chuyển tuyến",
    firstArvDate: "2023-03-20", startDate: "2023-03-20", transferFromDate: "2023-03-20",
    endDate: "2024-01-10", endReason: "Chuyển đi", transferToFacility: "OPC Gò Vấp",
    lastVisitDate: "2024-01-05", nextVisitDate: "2024-02-05",
    visits: [{ date: "2024-01-05", nextDate: "2024-02-05" }],
  });
  appendSyntheticPatient(d2Buckets, {
    uuid: "D-CCCD-CHAIN-3", caseCode: "CH3-001",
    name: "HOANG VAN CHUOI CHUYEN", sex: "Nam", birthYear: 1986, id: "079086901005",
    facility: "OPC Gò Vấp", patientType: "Bệnh nhân chuyển tuyến",
    firstArvDate: "2024-01-20", startDate: "2024-01-20", transferFromDate: "2024-01-20",
    lastVisitDate: "2024-05-01", nextVisitDate: "2024-07-15",
    visits: [{ date: "2024-05-01", nextDate: "2024-07-15" }],
  });
  dTransfers.push({
    code: "CCCD-CHAIN",
    key: "cccd",
    scope: "cross-file",
    oldUuid: "d-cccd-chain-1",
    newUuid: "d-cccd-chain-3",
    expectedFacility: "OPC Gò Vấp",
    expectedFirstArvDate: "2020-01-10",
    expectedFiles: ["d_file1.xlsx", "d_file2.xlsx"],
  });

  // Key 2: CMND 9 số hoặc 12 số hợp lệ (4 cases: 2 within-file + 2 cross-file)
  addTwoHopTransfer({
    code: "CMND-W1", key: "cmnd", srcFile: 1, dstFile: 1,
    name: "Đỗ Văn Chứng Minh Một", sex: "Nam", birthYear: 1982, id: "215400101", // CMND 9 số
    oldFacility: "OPC Thủ Đức", newFacility: "OPC Bình Thạnh",
    firstArvDate: "2021-04-01", oldEndDate: "2024-02-15", oldLastVisit: "2024-02-10", newStartDate: "2024-02-25",
  });
  addTwoHopTransfer({
    code: "CMND-W2", key: "cmnd", srcFile: 1, dstFile: 1,
    name: "Bùi Thị Chứng Minh Hai", sex: "Nữ", birthYear: 1987, id: "241900100102", // CMND 12 số cũ (không phải mã tỉnh CCCD)
    oldFacility: "OPC Quận 3", newFacility: "OPC Bình Thạnh",
    firstArvDate: "2021-05-12", oldEndDate: "2024-03-01", oldLastVisit: "2024-02-20", newStartDate: "2024-03-10",
  });
  addTwoHopTransfer({
    code: "CMND-X1", key: "cmnd", srcFile: 1, dstFile: 2,
    name: "Vũ Văn Chứng Minh Ba", sex: "Nam", birthYear: 1980, id: "215400103", // CMND 9 số
    oldFacility: "OPC Thủ Đức", newFacility: "OPC Gò Vấp",
    firstArvDate: "2020-08-20", oldEndDate: "2024-03-12", oldLastVisit: "2024-03-05", newStartDate: "2024-03-22",
  });
  addTwoHopTransfer({
    code: "CMND-X2", key: "cmnd", srcFile: 1, dstFile: 2,
    name: "Đặng Thị Chứng Minh Bốn", sex: "Nữ", birthYear: 1990, id: "241900100104", // CMND 12 số cũ
    oldFacility: "OPC Quận 3", newFacility: "OPC Gò Vấp",
    firstArvDate: "2022-01-15", oldEndDate: "2024-03-18", oldLastVisit: "2024-03-10", newStartDate: "2024-03-28",
  });

  // Key 3: Số thẻ BHYT chuẩn hóa (4 cases: 2 within-file + 2 cross-file)
  addTwoHopTransfer({
    code: "BHYT-W1", key: "bhyt", srcFile: 1, dstFile: 1,
    name: "Ngô Văn Bảo Hiểm Một", sex: "Nam", birthYear: 1989, oldBhyt: "GD4-79-200010001", newBhyt: "gd479200010001",
    oldFacility: "OPC Thủ Đức", newFacility: "OPC Bình Thạnh",
    firstArvDate: "2021-07-01", oldEndDate: "2024-02-12", oldLastVisit: "2024-02-05", newStartDate: "2024-02-22",
  });
  addTwoHopTransfer({
    code: "BHYT-W2", key: "bhyt", srcFile: 1, dstFile: 1,
    name: "Dương Thị Bảo Hiểm Hai", sex: "Nữ", birthYear: 1993, oldBhyt: "DN479200010002", newBhyt: "DN4 79 200010002",
    oldFacility: "OPC Quận 3", newFacility: "OPC Bình Thạnh",
    firstArvDate: "2022-02-01", oldEndDate: "2024-02-28", oldLastVisit: "2024-02-20", newStartDate: "2024-03-08",
  });
  addTwoHopTransfer({
    code: "BHYT-X1", key: "bhyt", srcFile: 1, dstFile: 2,
    name: "Lý Văn Bảo Hiểm Ba", sex: "Nam", birthYear: 1985, oldBhyt: "HS479200010003", newBhyt: "hs4-79-200010003",
    oldFacility: "OPC Thủ Đức", newFacility: "OPC Gò Vấp",
    firstArvDate: "2021-09-10", oldEndDate: "2024-03-08", oldLastVisit: "2024-03-01", newStartDate: "2024-03-18",
  });
  addTwoHopTransfer({
    code: "BHYT-X2", key: "bhyt", srcFile: 1, dstFile: 2,
    name: "Mai Thị Bảo Hiểm Bốn", sex: "Nữ", birthYear: 1994, oldBhyt: "CN479200010004", newBhyt: "CN479200010004",
    oldFacility: "OPC Quận 3", newFacility: "OPC Gò Vấp",
    firstArvDate: "2022-04-05", oldEndDate: "2024-03-15", oldLastVisit: "2024-03-10", newStartDate: "2024-03-25",
  });

  // Key 4: Họ tên chuẩn hóa + Năm sinh + Giới + Ngày XNKĐ (4 cases: 2 within-file + 2 cross-file)
  addTwoHopTransfer({
    code: "DEMO-W1", key: "demoDx", srcFile: 1, dstFile: 1,
    oldName: "Trịnh Văn Khẳng Định Một", newName: "TRINH VAN KHANG DINH MOT",
    sex: "Nam", birthYear: 1983, dxDate: "2020-05-11",
    oldFacility: "OPC Thủ Đức", newFacility: "OPC Bình Thạnh",
    firstArvDate: "2020-06-01", oldEndDate: "2024-02-05", oldLastVisit: "2024-02-01", newStartDate: "2024-02-18",
  });
  addTwoHopTransfer({
    code: "DEMO-W2", key: "demoDx", srcFile: 1, dstFile: 1,
    oldName: "Hồ Thị Khẳng Định Hai", newName: "ho thi khang dinh hai",
    sex: "Nữ", birthYear: 1992, dxDate: "2021-08-22",
    oldFacility: "OPC Quận 3", newFacility: "OPC Bình Thạnh",
    // Old cluster has no explicit endReason (forgot to close chart), last visit <= new start
    firstArvDate: "2021-09-01", oldEndDate: "", oldEndReason: "", oldLastVisit: "2024-02-10", newStartDate: "2024-03-05",
  });
  addTwoHopTransfer({
    code: "DEMO-X1", key: "demoDx", srcFile: 1, dstFile: 2,
    oldName: "Tô Văn Khẳng Định Ba", newName: "TO VAN KHANG DINH BA",
    sex: "Nam", birthYear: 1979, dxDate: "2019-11-03",
    oldFacility: "OPC Thủ Đức", newFacility: "OPC Gò Vấp",
    firstArvDate: "2019-12-01", oldEndDate: "2024-03-04", oldLastVisit: "2024-03-01", newStartDate: "2024-03-15",
  });
  addTwoHopTransfer({
    code: "DEMO-X2", key: "demoDx", srcFile: 1, dstFile: 2,
    oldName: "Đinh Thị Khẳng Định Bốn", newName: "dinh thi khang dinh bon",
    sex: "Nữ", birthYear: 1996, dxDate: "2022-03-19",
    oldFacility: "OPC Quận 3", newFacility: "OPC Gò Vấp",
    firstArvDate: "2022-04-01", oldEndDate: "2024-03-14", oldLastVisit: "2024-03-08", newStartDate: "2024-03-24",
  });

  // 5 Decoys (MUST NOT MERGE, MUST count in suspectedDuplicates with exact reasons)
  const dDecoys = [];

  // Decoy 1: Khóa khớp 3 cụm (3 active/non-chain clusters sharing valid CCCD across 3 OPCs) -> "khớp nhiều hồ sơ"
  appendSyntheticPatient(d1Buckets, {
    uuid: "D-DECOY-3C-1", caseCode: "DEC-3C-1",
    name: "Phan Văn Mồi Ba Cụm", sex: "Nam", birthYear: 1988, id: "079088990001",
    facility: "OPC Thủ Đức", patientType: "Bệnh nhân mới",
    firstArvDate: "2022-01-10", startDate: "2022-01-10", lastVisitDate: "2024-05-01", nextVisitDate: "2024-07-15",
    visits: [{ date: "2024-05-01", nextDate: "2024-07-15" }],
  });
  appendSyntheticPatient(d1Buckets, {
    uuid: "D-DECOY-3C-2", caseCode: "DEC-3C-2",
    name: "Phan Văn Mồi Ba Cụm", sex: "Nam", birthYear: 1988, id: "079088990001",
    facility: "OPC Bình Thạnh", patientType: "Bệnh nhân mới",
    firstArvDate: "2023-01-10", startDate: "2023-01-10", lastVisitDate: "2024-05-01", nextVisitDate: "2024-07-15",
    visits: [{ date: "2024-05-01", nextDate: "2024-07-15" }],
  });
  appendSyntheticPatient(d2Buckets, {
    uuid: "D-DECOY-3C-3", caseCode: "DEC-3C-3",
    name: "Phan Văn Mồi Ba Cụm", sex: "Nam", birthYear: 1988, id: "079088990001",
    facility: "OPC Gò Vấp", patientType: "Bệnh nhân chuyển tuyến",
    firstArvDate: "2024-01-10", startDate: "2024-01-10", transferFromDate: "2024-01-10", lastVisitDate: "2024-05-01", nextVisitDate: "2024-07-15",
    visits: [{ date: "2024-05-01", nextDate: "2024-07-15" }],
  });
  dDecoys.push({ kind: "three-clusters", reason: "khớp nhiều hồ sơ", uuids: ["d-decoy-3c-1", "d-decoy-3c-2", "d-decoy-3c-3"] });

  // Decoy 2: Đợt điều trị chồng lấn > 30 ngày -> "đợt điều trị chồng lấn"
  appendSyntheticPatient(d1Buckets, {
    uuid: "D-DECOY-OVL-1", caseCode: "DEC-OVL-1",
    name: "Võ Văn Mồi Chồng Lấn", sex: "Nam", birthYear: 1987, id: "079087990002",
    facility: "OPC Thủ Đức", patientType: "Bệnh nhân mới",
    firstArvDate: "2022-01-10", startDate: "2022-01-10", lastVisitDate: "2024-05-01", nextVisitDate: "2024-07-15",
    visits: [{ date: "2024-05-01", nextDate: "2024-07-15" }],
  });
  appendSyntheticPatient(d2Buckets, {
    uuid: "D-DECOY-OVL-2", caseCode: "DEC-OVL-2",
    name: "Võ Văn Mồi Chồng Lấn", sex: "Nam", birthYear: 1987, id: "079087990002",
    facility: "OPC Gò Vấp", patientType: "Bệnh nhân chuyển tuyến",
    firstArvDate: "2023-06-01", startDate: "2023-06-01", transferFromDate: "2023-06-01", lastVisitDate: "2024-05-01", nextVisitDate: "2024-07-15",
    visits: [{ date: "2024-05-01", nextDate: "2024-07-15" }],
  });
  dDecoys.push({ kind: "overlap-gt-30d", reason: "đợt điều trị chồng lấn", uuids: ["d-decoy-ovl-1", "d-decoy-ovl-2"] });

  // Decoy 3: Cùng cơ sở, khác UUID và khác mã bệnh án -> "cùng cơ sở"
  appendSyntheticPatient(d1Buckets, {
    uuid: "D-DECOY-FAC-1", caseCode: "DEC-FAC-1",
    name: "Huỳnh Thị Mồi Cùng Cơ Sở", sex: "Nữ", birthYear: 1991, id: "079191990003",
    facility: "OPC Bình Thạnh", patientType: "Bệnh nhân mới",
    firstArvDate: "2022-01-10", startDate: "2022-01-10", endDate: "2024-03-01", endReason: "Chuyển đi",
    lastVisitDate: "2024-02-20", nextVisitDate: "2024-03-20",
    visits: [{ date: "2024-02-20", nextDate: "2024-03-20" }],
  });
  appendSyntheticPatient(d1Buckets, {
    uuid: "D-DECOY-FAC-2", caseCode: "DEC-FAC-2",
    name: "Huỳnh Thị Mồi Cùng Cơ Sở", sex: "Nữ", birthYear: 1991, id: "079191990003",
    facility: "OPC Bình Thạnh", patientType: "Bệnh nhân chuyển tuyến",
    firstArvDate: "2024-03-10", startDate: "2024-03-10", transferFromDate: "2024-03-10",
    lastVisitDate: "2024-05-01", nextVisitDate: "2024-07-15",
    visits: [{ date: "2024-05-01", nextDate: "2024-07-15" }],
  });
  dDecoys.push({ kind: "same-facility", reason: "cùng cơ sở", uuids: ["d-decoy-fac-1", "d-decoy-fac-2"] });

  // Decoy 4: Mâu thuẫn giới tính -> "mâu thuẫn thông tin"
  appendSyntheticPatient(d1Buckets, {
    uuid: "D-DECOY-SEX-1", caseCode: "DEC-SEX-1",
    name: "Lâm Mồi Lệch Giới", sex: "Nam", birthYear: 1985, id: "215490004",
    facility: "OPC Thủ Đức", patientType: "Bệnh nhân mới",
    firstArvDate: "2022-01-10", startDate: "2022-01-10", endDate: "2024-03-01", endReason: "Chuyển đi",
    lastVisitDate: "2024-02-25", nextVisitDate: "2024-03-25",
    visits: [{ date: "2024-02-25", nextDate: "2024-03-25" }],
  });
  appendSyntheticPatient(d2Buckets, {
    uuid: "D-DECOY-SEX-2", caseCode: "DEC-SEX-2",
    name: "Lâm Mồi Lệch Giới", sex: "Nữ", birthYear: 1985, id: "215490004",
    facility: "OPC Gò Vấp", patientType: "Bệnh nhân chuyển tuyến",
    firstArvDate: "2024-03-15", startDate: "2024-03-15", transferFromDate: "2024-03-15",
    lastVisitDate: "2024-05-01", nextVisitDate: "2024-07-15",
    visits: [{ date: "2024-05-01", nextDate: "2024-07-15" }],
  });
  dDecoys.push({ kind: "sex-conflict", reason: "mâu thuẫn thông tin", uuids: ["d-decoy-sex-1", "d-decoy-sex-2"] });

  // Decoy 5: Mâu thuẫn năm sinh -> "mâu thuẫn thông tin"
  appendSyntheticPatient(d1Buckets, {
    uuid: "D-DECOY-YR-1", caseCode: "DEC-YR-1",
    name: "Trương Thị Mồi Lệch Năm Sinh", sex: "Nữ", birthYear: 1985, bhyt: "GD479200090005",
    facility: "OPC Thủ Đức", patientType: "Bệnh nhân mới",
    firstArvDate: "2022-01-10", startDate: "2022-01-10", endDate: "2024-03-01", endReason: "Chuyển đi",
    lastVisitDate: "2024-02-25", nextVisitDate: "2024-03-25",
    visits: [{ date: "2024-02-25", nextDate: "2024-03-25" }],
  });
  appendSyntheticPatient(d2Buckets, {
    uuid: "D-DECOY-YR-2", caseCode: "DEC-YR-2",
    name: "Trương Thị Mồi Lệch Năm Sinh", sex: "Nữ", birthYear: 1990, bhyt: "GD479200090005",
    facility: "OPC Gò Vấp", patientType: "Bệnh nhân chuyển tuyến",
    firstArvDate: "2024-03-15", startDate: "2024-03-15", transferFromDate: "2024-03-15",
    lastVisitDate: "2024-05-01", nextVisitDate: "2024-07-15",
    visits: [{ date: "2024-05-01", nextDate: "2024-07-15" }],
  });
  dDecoys.push({ kind: "birthYear-conflict", reason: "mâu thuẫn thông tin", uuids: ["d-decoy-yr-1", "d-decoy-yr-2"] });

  writeBook(buildWorkbookFromRows(templateWb, headings, d1Buckets), "d_file1.xlsx");
  writeBook(buildWorkbookFromRows(templateWb, headings, d2Buckets), "d_file2.xlsx");

  const dCounts = [d1Buckets[peopleSheet].length, d2Buckets[peopleSheet].length];
  const dDecoyRowCount = dDecoys.reduce((acc, item) => acc + item.uuids.length, 0);

  const expected = {
    sourceFile: "testdata/synth/HMED_synth.xlsx",
    sourceTotal: totalPeople,
    setA: {
      files: ["a_part1.xlsx", "a_part2.xlsx", "a_part3.xlsx"],
      counts: [partA1.length, partA2.length, partA3.length],
      mergedTotal: totalPeople,
      mergedCrossFile: 0,
      suspectedDuplicates: 0,
      suspectedWithinFileSameFacility: 3,
    },
    setB: {
      files: ["b_part1.xlsx", "b_part2.xlsx"],
      counts: [partB1.length, partB2.length],
      mergedTotal: totalPeople,
      mergedCrossFile: dupB20.length,
      duplicateUuids: dupB20.map((r) => clean(r[pUuidCol]).toLowerCase()),
    },
    setC: {
      files: ["c_tinh_cu1.xlsx", "c_tinh_cu2.xlsx"],
      counts: [c1Rows.length, c2Rows.length],
      mergedTotal: cPool1Indices.length + cPool2Indices.length,
      mergedCrossFile: transferIndices.length,
      transferMergedCount: transferIndices.length,
      transferMergedByKey: { cccd: transferIndices.length, cmnd: 0, bhyt: 0, demoDx: 0 },
      transfers: transferInfo,
    },
    setD: {
      files: ["d_file1.xlsx", "d_file2.xlsx"],
      counts: dCounts,
      mergedTotal: dBgCount1 + dBgCount2 + dTransfers.length + dDecoyRowCount,
      mergedCrossFile: dTransfers.filter((t) => t.scope === "cross-file").length,
      transferMergedCount: dTransfers.length,
      transferMergedByKey: {
        cccd: dTransfers.filter((t) => t.key === "cccd").length,
        cmnd: dTransfers.filter((t) => t.key === "cmnd").length,
        bhyt: dTransfers.filter((t) => t.key === "bhyt").length,
        demoDx: dTransfers.filter((t) => t.key === "demoDx").length,
      },
      withinFileOnlyFile1: {
        rawCount: dCounts[0],
        // 8 within-file two-hop transfers + hop 1->2 of D-CCCD-CHAIN = 9 transfers merged within d_file1 alone
        mergedTotal: dCounts[0] - 9,
        transferMergedCount: 9,
        transferMergedByKey: { cccd: 3, cmnd: 2, bhyt: 2, demoDx: 2 },
        suspectedDuplicates: 2, // Decoy 1 (2 overlapping active clusters in d_file1) + Decoy 3 (same facility)
      },
      suspectedDuplicates: dDecoys.length,
      suspectedByReason: {
        "khớp nhiều hồ sơ": 1,
        "đợt điều trị chồng lấn": 1,
        "cùng cơ sở": 1,
        "mâu thuẫn thông tin": 2,
      },
      transfers: dTransfers,
      decoys: dDecoys,
    },
  };
  fs.writeFileSync(path.join(outDir, "expected.json"), JSON.stringify(expected, null, 2) + "\n");
  return expected;
}

if (require.main === module) {
  const res = generate();
  console.log("Generated testdata/hmed_split:", {
    setA: res.setA,
    setB: { ...res.setB, duplicateUuids: res.setB.duplicateUuids.length },
    setC: { ...res.setC, transfers: res.setC.transfers.length },
    setD: { ...res.setD, transfers: res.setD.transfers.length, decoys: res.setD.decoys.length },
  });
}

module.exports = { generate };
