"use strict";

// Oracle của Array.prototype.sort (V8, TimSort) cho Head.Domain.Js.JsArray (bước H6). HEAD 1.0 có hàm so sánh không nhất
// quán (ví dụ "Không rõ" luôn đứng sau kể cả khi so với chính "Không rõ", compareRankedRows xét riêng ca chuyển đi); khi đó
// thứ tự kết quả phụ thuộc từng bước của TimSort (đoạn tối thiểu, gộp đoạn, galloping). Probe sinh mảng ngẫu nhiên nhiều cỡ
// (2 đến 2.000 phần tử) và nhiều dạng (ngẫu nhiên, nhiều giá trị trùng, gồm các đoạn tăng hoặc giảm sẵn), sắp bằng V8 của Node
// với bốn hàm so sánh mà C# chép lại đúng như dưới đây, rồi ghi thứ tự id kết quả.
//
//   node oracle/sort-probes.cjs [--seed 20261214] [--out <thư mục>]
const fs = require("node:fs");
const path = require("node:path");

const ORACLE_FORMAT = 1;
const UNKNOWN = -1;

function parseArgs(argv) {
  const args = { seed: 20261214, out: path.join(__dirname, "out") };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--seed") args.seed = Number(argv[++i]);
    else if (argv[i] === "--out") args.out = path.resolve(argv[++i]);
  }
  return args;
}

// mulberry32, như các bộ sinh khác của oracle.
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

// Bốn hàm so sánh; C# (JsArrayParityTests) chép đúng từng hàm.
const COMPARATORS = {
  // Nhất quán: theo khóa.
  key: (a, b) => a.k - b.k,
  // Như các danh sách của HEAD 1.0: "Không rõ" (-1) luôn trả 1 khi đứng trước, kể cả so với chính nó.
  unknownLast: (a, b) => (a.k === UNKNOWN ? 1 : b.k === UNKNOWN ? -1 : a.k - b.k),
  // Không đối xứng: chỉ xét phần tử bên trái.
  leftOnly: (a, b) => (a.k % 3) - 1,
  // Không nhất quán theo cặp id, xác định.
  pair: (a, b) => ((a.id * 7919 + b.id * 104729) % 3) - 1,
};

function makeArray(next, n, shape) {
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  const keys = [];
  if (shape === "random") for (let i = 0; i < n; i++) keys.push(int(0, 1000));
  else if (shape === "duplicates") for (let i = 0; i < n; i++) keys.push(int(0, 4));
  else if (shape === "unknowns") for (let i = 0; i < n; i++) keys.push(next() < 0.3 ? UNKNOWN : int(0, 50));
  else {
    // Các đoạn tăng hoặc giảm sẵn, độ dài khác nhau (để gộp có galloping).
    while (keys.length < n) {
      const len = Math.min(n - keys.length, int(1, Math.max(2, Math.floor(n / 3))));
      const startKey = int(0, 500);
      const up = next() < 0.6;
      for (let i = 0; i < len; i++) keys.push(next() < 0.1 ? UNKNOWN : startKey + (up ? i : -i) * int(0, 3));
    }
  }
  return keys.map((k, id) => ({ id, k }));
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const next = rng(args.seed);
  const sizes = [2, 3, 5, 31, 32, 63, 64, 65, 100, 127, 128, 129, 200, 255, 256, 257, 500, 777, 1000, 1500, 2000];
  const shapes = ["random", "duplicates", "unknowns", "runs"];
  const cases = [];
  for (const n of sizes) {
    for (const shape of shapes) {
      for (const [name, compare] of Object.entries(COMPARATORS)) {
        const items = makeArray(next, n, shape);
        const sorted = items.slice().sort(compare);
        cases.push({ comparator: name, shape, keys: items.map((x) => x.k), order: sorted.map((x) => x.id) });
      }
    }
  }
  fs.mkdirSync(args.out, { recursive: true });
  const file = path.join(args.out, "sort.oracle.json");
  fs.writeFileSync(file, JSON.stringify({ format: ORACLE_FORMAT, node: process.version, cases }));
  console.log(`Đã ghi ${file}: ${cases.length} lượt sắp (V8 ${process.versions.v8}).`);
}

main();
