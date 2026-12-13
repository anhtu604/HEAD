// Đối chiếu địa giới nhúng trong HEAD (src/Head.Engine/Data/geo.json, chép từ HEAD 1.0) với bộ shapefile gốc của địa
// giới 2 cấp: mã, tên, tỉnh của từng xã, số vòng, và mọi đỉnh của geo.json phải là đỉnh của shapefile sau khi làm tròn
// theo hệ số q của geo.json (geo.json là bản rút gọn số đỉnh của shapefile). Không dùng gói ngoài.
//
//   node tools/geo/check-geo.cjs <thư mục shapefile xã> [geo.json]
//
// Thư mục shapefile chứa đúng một bộ .shp/.shx/.dbf/.prj (.cpg). Mã thoát 1 khi có chỗ không khớp.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { readShapefile } = require("./shapefile.cjs");

/** Giải mã geo.json như hàm Be của HEAD 1.0: dòng JSON {q, p}, sau đó tọa độ varint zigzag, độ chênh theo vòng. */
function decodeGeo(file) {
  const data = fs.readFileSync(file);
  const newline = data.indexOf(10);
  const head = JSON.parse(data.subarray(0, newline).toString("utf8"));
  let pos = newline + 1;
  const next = () => {
    let c = 0;
    let h = 1;
    let d;
    do {
      d = data[pos++];
      c += (d & 127) * h;
      h *= 128;
    } while (d & 128);
    return c % 2 ? -(c + 1) / 2 : c / 2;
  };
  const communes = [];
  for (const [provinceCode, provinceName, list] of head.p) {
    for (const [code, name, short, polygons] of list) {
      const rings = [];
      for (const polygon of polygons) {
        for (const n of polygon) {
          const ring = [];
          let x = 0;
          let y = 0;
          for (let i = 0; i < n; i++) {
            x += next();
            y += next();
            ring.push(x, y); // số nguyên theo đơn vị 1/q độ
          }
          rings.push(ring);
        }
      }
      communes.push({ provinceCode: String(provinceCode), provinceName, code: String(code), name, short, rings });
    }
  }
  return { q: head.q, communes };
}

function shapefileBase(dir) {
  const shp = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".shp"));
  if (shp.length !== 1) throw new Error(`Thư mục ${dir} phải có đúng một tệp .shp (có ${shp.length})`);
  return path.join(dir, shp[0].slice(0, -4));
}

function main() {
  const dir = process.argv[2];
  if (!dir) {
    console.error("Cách dùng: node tools/geo/check-geo.cjs <thư mục shapefile xã> [geo.json]");
    process.exit(2);
  }
  const geoFile = process.argv[3] ?? path.join(__dirname, "../../src/Head.Engine/Data/geo.json");
  const geo = decodeGeo(geoFile);
  const features = readShapefile(shapefileBase(dir));
  const pad = (s, n) => String(s).padStart(n, "0");
  const byCode = new Map(features.map((f) => [pad(f.attrs.ma_xa, 5), f]));
  const problems = [];
  let vertices = 0;
  let sourceVertices = 0;
  let rings = 0;
  for (const c of geo.communes) {
    const key = pad(c.code, 5);
    const f = byCode.get(key);
    if (!f) {
      problems.push(`${key} ${c.name}: không có trong shapefile`);
      continue;
    }
    byCode.delete(key);
    const name = `${f.attrs.loai} ${f.attrs.ten_xa}`;
    if (name !== c.name || f.attrs.ten_xa !== c.short) problems.push(`${key}: tên "${c.name}" / "${c.short}", shapefile "${name}"`);
    if (pad(f.attrs.ma_tinh, 2) !== pad(c.provinceCode, 2) || f.attrs.ten_tinh !== c.provinceName) {
      problems.push(`${key}: tỉnh ${c.provinceCode} ${c.provinceName}, shapefile ${f.attrs.ma_tinh} ${f.attrs.ten_tinh}`);
    }
    if (f.rings.length !== c.rings.length) problems.push(`${key}: ${c.rings.length} vòng, shapefile ${f.rings.length}`);
    const points = new Set();
    for (const r of f.rings) {
      sourceVertices += r.length / 2;
      for (let i = 0; i < r.length; i += 2) points.add(Math.round(r[i] * geo.q) + "," + Math.round(r[i + 1] * geo.q));
    }
    let outside = 0;
    for (const r of c.rings) {
      rings++;
      for (let i = 0; i < r.length; i += 2) {
        vertices++;
        if (!points.has(r[i] + "," + r[i + 1])) outside++;
      }
    }
    if (outside) problems.push(`${key} ${c.name}: ${outside} đỉnh không thuộc shapefile`);
  }
  for (const [key, f] of byCode) problems.push(`${key} ${f.attrs.loai} ${f.attrs.ten_xa}: chỉ có trong shapefile`);

  const kinds = {};
  for (const f of features) kinds[f.attrs.loai] = (kinds[f.attrs.loai] ?? 0) + 1;
  const provinces = new Set(features.map((f) => f.attrs.ma_tinh)).size;
  console.log(`Shapefile: ${provinces} tỉnh, ${features.length} đơn vị cấp xã (${Object.entries(kinds).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(", ")}), ${sourceVertices} đỉnh`);
  console.log(`geo.json: ${geo.communes.length} đơn vị, ${rings} vòng, ${vertices} đỉnh (${((100 * vertices) / sourceVertices).toFixed(1)}% số đỉnh), q = ${geo.q}`);
  if (problems.length) {
    console.log(`${problems.length} chỗ không khớp:`);
    for (const p of problems.slice(0, 50)) console.log("  " + p);
    process.exit(1);
  }
  console.log("Khớp: mã, tên, tỉnh, số vòng của mọi xã; mọi đỉnh của geo.json là đỉnh của shapefile.");
}

main();
