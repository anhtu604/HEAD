"use strict";
// Đối chứng riêng cho quý I/2026. Không đọc cấu hình hoặc mã tính của HEAD.
const { makeLinkage } = require("./make-synth-linkage.cjs");
const { buildWorkbook, writeWorkbook } = require("./make-synth-tt05.cjs");
const { LAYOUT } = require("./lib/tt05-check.cjs");
const { XLSX } = require("./lib/read-table.cjs");
const path = require("node:path"), fs = require("node:fs"), assert = require("node:assert/strict");
const dir = path.join(__dirname,"out","tt05-sources");
const seed = 20261214, base = makeLinkage(seed);
const place="Cần Thơ", facility="Điểm thử A", start="2025-12-15", end="2026-03-14";
const inside = date => date>=start && date<=end;
const dates=["2025-12-14",start,end,"2026-03-15"];
const model=[], hiv=[], people=[], episodes=[], visits=[], tests=[];
const sheets=base.hmed[0].wb;
const data = (book,key) => XLSX.utils.sheet_to_json(book.Sheets[key],{header:1,defval:""});
const [headers,...synthetic]=data(base.hiv.wb,"DATA");
headers.push("Tỉnh XN khẳng định");
for(let i=0;i<26;i++) {
  const uuid="SYN-"+(1000+i), code="TEST-"+(1000+i);
  const dx=i<4?dates[i]:i<22?start:i===22?end:dates[0];
  const name=synthetic[i][1]+" Thử "+i;
  const death=i===21?end:"";
  const other=i===24, site=other?"Điểm thử B":facility;
  const arv=i===0?"2025-09-01":i===22?"2025-05-01":i===25?"2025-10-01":dx;
  const kind=i===22?"Chuyển đến":i===23?"Điều trị lại":"Bệnh nhân mới";
  const finish=death||(i===0?"2025-12-14":i===23?start:"");
  const reason=death?"Tử vong":finish?"Chuyển đi":i===25?"Mất dấu":"";
  const visit=finish||(other?"2026-03-13":i===3?dates[3]:end);
  const first=kind==="Bệnh nhân mới"?arv:start;
  const lab=i===0||i===3?dx:i===1||i===2?dx:i<=21?end:"";
  const result=i===21?"1000":"999";
  people.push([uuid,code,name,"Nam",1980+i,"","","","", "",dx,site,place]);
  episodes.push([uuid,kind,first,arv,finish,reason,visit,"2026-04-14",i===22?start:"","",site,place]);
  visits.push([uuid,visit,first,"2026-04-14"]);
  if(i===1) {
    episodes.push([uuid,"Chuyển đến",dates[3],arv,"","","2026-03-20","2026-05-01",dates[3],"","Điểm thử C",place]);
    visits.push([uuid,"2026-03-20",dates[3],"2026-05-01"]);
  }
  if(lab) tests.push([uuid,"TLVR",lab,lab,lab,lab,result,result]);
  if(i===2) tests.push([uuid,"TLVR",start,start,start,start,"2000","2000"]);
  const province=i===22?"":i===2?"Sóc Trăng":place;
  const row=headers.map(()=> "");
  for(const [col,value] of Object.entries({0:code,1:name,2:"Nam",3:1980+i,7:place,13:dx,18:death?"Tử vong":"Còn sống",19:death,21:arv,29:"Ca chính",30:site,31:death})) row[col]=value;
  row[headers.length-1]=province;
  hiv.push(row);
  model.push({code,dx,death,province,arv,kind,first,finish,reason,site,lab,result});
}
hiv.push(hiv[1].slice()); // HIV INFO trùng trước khi gộp.
function save(name,rows) {
  const book=XLSX.utils.book_new();
  for(const [key,values] of rows) XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(values),key);
  writeWorkbook(book,path.join(dir,name+".xlsx"));
}
save("hiv",[["DATA",[headers,...hiv]]]);
save("hmed",[people,episodes,visits,tests,[]].map((rows,i)=>{
  const key=sheets.SheetNames[i];
  return [key,[...data(sheets,key).slice(0,i===0?2:1),...rows]];
}));

// Mỗi số tham chiếu được đếm từ sự kiện giả tại thời điểm xảy ra.
const atSite=model.filter(p=>p.site===facility);
const ids = rows => rows.map(p=>p.code).sort();
const diagnosed=ids(model.filter(p=>inside(p.dx)&&p.province));
const counts={
  "X-01":ids(atSite.filter(p=>p.first<=end&&!p.reason)),
  "X-02":ids(atSite.filter(p=>inside(p.arv)&&p.kind==="Bệnh nhân mới")),
  "X-03a":ids(atSite.filter(p=>inside(p.finish)&&p.reason==="Tử vong")),
  "X-03b":ids(atSite.filter(p=>inside(p.death)&&p.arv<=p.death&&(!p.finish||p.finish>=p.death))),
  "X-04a":ids(atSite.filter(p=>inside(p.lab))),
  "X-04b":ids(atSite.filter(p=>inside(p.lab)&&Number(p.result)<1000)),
  "C-03":diagnosed,"X-05":diagnosed
};
const columns={"X-01":65,"X-02":23,"X-03a":58,"X-03b":58,"X-04a":72,"X-04b":79,"C-03":23,"X-05":180};
const limits={"X-01":5,"X-02":10,"X-04a":10,"X-04b":10};
const clean={65:20,23:20,58:1,72:10,86:10,79:10,93:9,180:20};
function value(v,code) {
  const n=v[columns[code]];
  return n==null?null:n+(code==="X-04a"?v[86]:code==="X-04b"?v[93]:0);
}
for(const [code,list] of Object.entries(counts)) assert.equal(list.length,value(clean,code),code);
function unit(name,v) {
  return {name,values:Object.fromEntries(LAYOUT.sheets.map(s=>{
    const cells=Array(s.cols+1).fill(null);
    for(const [col,n] of Object.entries(v)) if(s.name===(col==="180"?"Bảng 2":"Bảng 4")) cells[col]=n;
    return [s.name,cells];
  }))};
}
const manifest=[];
function fixture(file, changes={}, extra=[]) {
  const v={...clean,...changes};
  const rows=[unit(place,v),unit(facility,v),...extra];
  writeWorkbook(buildWorkbook([{label:"Quý 1 - Năm 2026",rows}]),path.join(dir,file+".xlsx"));
  const results=Object.entries(counts).map(([code,items])=>{
    const raw=value(v,code);
    // Điểm B có ca HIV INFO, nhưng HMED của B chưa phủ kỳ.
    const tt=code==="X-03b" && extra.length ? raw+extra[0].values["Bảng 4"][58] : raw, n=items.length, big=Math.max(tt,n), d=Math.abs(tt-n);
    const status=tt===null?"Không so được":!d?"Khớp":!limits[code]?"Tham khảo":
      big>=20&&100*d>limits[code]*big?"Cần rà soát":"Lệch trong ngưỡng";
    return {code,tt,status,ids:tt===null?[]:items};
  });
  manifest.push({file,results});
}
fixture("match");
for(const [code,c] of Object.entries(columns)) fixture(code,{[c]:c===58?clean[c]+1:clean[c]-3});
fixture("edge",{65:19,23:18,72:8,79:7});
fixture("beyond",{65:18,23:17,72:7});
fixture("missing",{65:null,23:0},[unit("Điểm thử B",clean),unit("Điểm chưa ghép",clean)]);
assert.ok(manifest[0].results.every(r=>r.status==="Khớp"));
for (const f of manifest.slice(1,9)) {
  const changed=f.results.find(r=>r.code===f.file);
  assert.ok(changed.tt>=0 && changed.status!=="Khớp");
}
for(const code of ["X-01","X-02","X-04a"]) {
  const status=file=>manifest.find(f=>f.file===file).results.find(r=>r.code===code).status;
  assert.equal(status("edge"),"Lệch trong ngưỡng");
  assert.equal(status("beyond"),"Cần rà soát");
}
fs.writeFileSync(path.join(dir,"manifest.json"),JSON.stringify({seed,manifest},null,2)+"\n");
console.log("TT05 nguồn · "+manifest.length+" báo cáo giả");
