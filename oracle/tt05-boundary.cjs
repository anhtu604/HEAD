"use strict";
const { buildWorkbook, writeWorkbook } = require("./make-synth-tt05.cjs");
const { LAYOUT, checkFile, readWorkbook, crossCheck } = require("./lib/tt05-check.cjs");
const assert = require("node:assert/strict");
const path = require("node:path");
const dir = path.join(__dirname,"out","tt05","boundary");
function make(name,q,rows) {
  const file=path.join(dir,name+".xlsx");
  const wb=buildWorkbook([{label:"Quý "+q+" - Năm 2025", rows:rows.map(([unit,n])=>({
    name:unit, values:Object.fromEntries(LAYOUT.sheets.map(s=>[s.name,
      Object.assign(Array(s.cols+1).fill(null),s.name==="Bảng 4"?{9:n,65:n}:{})]))
  }))}]);
  writeWorkbook(wb,file);
  return readWorkbook(file);
}
const city="Cần Thơ";
const old=make("old",1,[[city,1],["Sóc Trăng",2],["Hậu Giang",3]]);
const a=make("a",1,[[city,6]]), b=make("b",2,[[city,7]]);
const blank=make("blank",2,[[city,null]]);
const invalid=make("invalid",2,[[city,4],["Điểm giả",1],["6",3],["Hà Nội",3],["Điểm giả B",2]]);
const has=(now,before,code)=>checkFile(now,"tw",[before]).some(f=>f.rule===code);
assert.equal(crossCheck(a,old).length,0);
for (const [before,expected] of [[old,false],[a,true]]) {
  assert.equal(has(b,before,"B4-03"),expected);
  assert.equal(has(blank,before,"S-07"),expected);
}
const errors=checkFile(invalid,"tw");
assert.ok(errors.some(f=>f.rule==="S-10"));
assert.ok(!errors.some(f=>f.rule==="S-04"));
assert.deepEqual(errors.filter(f=>f.rule==="S-08").map(f=>f.unit),["Hà Nội"]);
