// Đọc shapefile đa giác (.shp + .dbf, mã hóa theo .cpg) không dùng gói ngoài: đủ cho bộ địa giới hành chính của
// tools/geo/build-geo.cjs. Chỉ nhận kiểu 5 (Polygon), 15 (PolygonZ), 25 (PolygonM); bỏ tọa độ Z, M.
"use strict";

const fs = require("node:fs");

/** Đọc .dbf: danh sách bản ghi { cột: chuỗi } (bản ghi đã xóa bị bỏ, số giữ dạng chuỗi đã cắt khoảng trắng). */
function readDbf(file, encoding = "utf-8") {
  const data = fs.readFileSync(file);
  const count = data.readUInt32LE(4);
  const headerLength = data.readUInt16LE(8);
  const recordLength = data.readUInt16LE(10);
  const fields = [];
  for (let pos = 32; data[pos] !== 0x0d; pos += 32) {
    const raw = data.subarray(pos, pos + 11);
    const end = raw.indexOf(0);
    fields.push({ name: raw.subarray(0, end < 0 ? 11 : end).toString("ascii"), type: String.fromCharCode(data[pos + 11]), length: data[pos + 16] });
  }
  const decoder = new TextDecoder(encoding);
  const rows = [];
  for (let i = 0; i < count; i++) {
    const off = headerLength + i * recordLength;
    if (data[off] === 0x2a) {
      rows.push(null); // bản ghi đã xóa: giữ chỗ để khớp thứ tự với .shp
      continue;
    }
    const row = {};
    let p = off + 1;
    for (const f of fields) {
      row[f.name] = decoder.decode(data.subarray(p, p + f.length)).trim();
      p += f.length;
    }
    rows.push(row);
  }
  return rows;
}

/**
 * Đọc .shp: mỗi bản ghi là danh sách vòng, mỗi vòng là Float64Array [x0, y0, x1, y1, …] (vòng khép kín: điểm cuối trùng
 * điểm đầu, như trong tệp). Bản ghi rỗng (kiểu 0) là danh sách rỗng.
 */
function readShp(file) {
  const data = fs.readFileSync(file);
  const shapes = [];
  let pos = 100;
  while (pos + 8 <= data.length) {
    const length = data.readInt32BE(pos + 4) * 2;
    const content = pos + 8;
    const type = data.readInt32LE(content);
    const rings = [];
    if (type === 5 || type === 15 || type === 25) {
      const numParts = data.readInt32LE(content + 36);
      const numPoints = data.readInt32LE(content + 40);
      const partsAt = content + 44;
      const pointsAt = partsAt + numParts * 4;
      for (let k = 0; k < numParts; k++) {
        const start = data.readInt32LE(partsAt + k * 4);
        const end = k + 1 < numParts ? data.readInt32LE(partsAt + (k + 1) * 4) : numPoints;
        const ring = new Float64Array((end - start) * 2);
        for (let i = start; i < end; i++) {
          ring[(i - start) * 2] = data.readDoubleLE(pointsAt + i * 16);
          ring[(i - start) * 2 + 1] = data.readDoubleLE(pointsAt + i * 16 + 8);
        }
        rings.push(ring);
      }
    } else if (type !== 0) {
      throw new Error(`Kiểu hình ${type} không phải đa giác`);
    }
    shapes.push(rings);
    pos = content + length;
  }
  return shapes;
}

/** Đọc bộ shapefile theo tên gốc (không đuôi): [{ attrs, rings }] theo thứ tự trong tệp. */
function readShapefile(base) {
  const cpg = fs.existsSync(base + ".cpg") ? fs.readFileSync(base + ".cpg", "utf8").trim() : "";
  const encoding = /^utf-?8$/i.test(cpg) ? "utf-8" : cpg || "utf-8";
  const rows = readDbf(base + ".dbf", encoding);
  const shapes = readShp(base + ".shp");
  if (rows.length !== shapes.length) throw new Error(`.dbf có ${rows.length} bản ghi, .shp có ${shapes.length}`);
  return shapes.map((rings, i) => ({ attrs: rows[i], rings })).filter((f) => f.attrs);
}

module.exports = { readDbf, readShp, readShapefile };
