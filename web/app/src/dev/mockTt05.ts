import catalog from "../../../../src/Head.Engine/Data/tt05-rules.json?raw";
import type { Rule } from "../work/tt05";

type Template = Rule & { threshold?: number; minDen?: number };
export const mockRules = (JSON.parse(catalog).rules as Template[]).map(r => {
  const fill = (s: string) => s.replaceAll("{threshold}", Number(((r.threshold ?? 0) * 100).toFixed(4)) + "%")
    .replaceAll("{minimum}", String(r.minDen));
  return { ...r, condition: fill(r.condition), advice: fill(r.advice) };
});

import sourceCatalog from "../../../../src/Head.Engine/Data/tt05-sources.json?raw";
export function mockSourceReport() {
  const sample = [[20,18],[20,20],[1,1],[1,2],[20,20],[19,18],[20,20],[20,20]];
  const rows = JSON.parse(sourceCatalog).map((rule: {code:string;level:string;limit?:number;min?:number},i:number)=>{
    const [tt=0,count=0]=sample[i]!;
    const rate=Math.abs(tt-count)/Math.max(tt,count);
    return {...rule, tt,count,difference:tt-count,rate, limit:rule.limit??null,min:rule.min??0,unknown:0,
      status:!rate?"Khớp":rule.level==="T"?"Tham khảo":rate>rule.limit! && Math.max(tt,count)>=rule.min!?"Cần rà soát":"Lệch trong ngưỡng",
      province:"Tỉnh An Hòa", facility:null,period:"Quý 2 - Năm 2026",matched:i<6?2:0,covered:i<6?2:0,total:i<6?2:0,reason:""};
  });
  return {rows, national:false,canCases:true,canExportCases:true,hasHiv:true,hasHmed:true,exportDate:"2026-06-20",lastDiagnosis:"2026-06-18",
    coverage:Object.fromEntries(rows.map((r:{code:string})=>[r.code,{ran:1,skipped:0,reasons:{}}]))};
}
