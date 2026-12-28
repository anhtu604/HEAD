import catalog from "../../../../src/Head.Engine/Data/tt05-rules.json?raw";
import type { Rule } from "../work/tt05";
import type { Thresholds } from "../work/thresholds";

import sourceCatalog from "../../../../src/Head.Engine/Data/tt05-sources.json?raw";

type Template = Rule & { explain: Rule; sheet?: string; limit?: number; min?: number; title: string; note: string };
const internal: Template[] = JSON.parse(catalog).rules;
const external: Template[] = JSON.parse(sourceCatalog);
export const mockRules: Rule[] = [...internal, ...external].map(r => {
  const threshold = r.threshold ?? r.limit ?? null;
  const minDen = r.minDen ?? r.min ?? 0;
  const section = external.includes(r) ? "Đối chiếu nguồn" : r.sheet ?? (r.code.startsWith("K-") ? "So với quý trước" : "Cấu trúc và tệp");
  const fill = (s: string) => s.replaceAll("{threshold}", Number(((threshold ?? 0) * 100).toFixed(4)) + "%")
    .replaceAll("{minimum}", String(minDen));
  return { ...r.explain, code: r.code, level: r.level, visible: true, section, threshold, minDen,
    checks: fill(r.explain.checks), mayBeValid: fill(r.explain.mayBeValid),
    short: fill(r.explain.short ?? r.explain.name).replace("{change}", "thay đổi"), must: fill(r.explain.must ?? ""), step: r.explain.step ?? "", unless: fill(r.explain.unless ?? ""),
    condition: fill(r.condition ?? r.title), advice: fill(r.advice ?? r.note) };
});

/** Sáu ngưỡng được chỉnh, như tt05.thresholds của C#. */
export function mockThresholds(own: Record<string, number> = {}, problems: string[] = []): Thresholds {
  return { problems, rows: ([["B4-08", "below"], ["B4-09", "above"], ["B3-06", "above"], ["B2-08", "above"], ["B8-04", "below"], ["K-01", "change"]] as const).map(([code, compare]) => {
    const r = mockRules.find(x => x.code === code)!, defaultPercent = Number(((r.threshold ?? 0) * 100).toFixed(4)), percent = own[code] ?? defaultPercent;
    return { code, name: r.name, compare, percent, defaultPercent, minimum: r.minDen, changed: percent !== defaultPercent };
  }) };
}

export function mockSourceReport() {
  const sample = [[20,18],[20,20],[1,1],[1,2],[20,20],[19,18],[20,20],[20,20]];
  const rows = JSON.parse(sourceCatalog).map((rule: {code:string;level:string;limit?:number;min?:number},i:number)=>{
    const [tt=0,count=0]=sample[i]!;
    const rate=Math.abs(tt-count)/Math.max(tt,count);
    return {...rule, tt,count,difference:tt-count,rate, limit:rule.limit??null,min:rule.min??0,unknown:i>=6?3:0,
      status:!rate?"Khớp":rule.level==="T"?"Tham khảo":rate>rule.limit! && Math.max(tt,count)>=rule.min!?"Cần rà soát":"Lệch trong ngưỡng",
      province:"Tỉnh An Hòa", facility:null,period:"Quý 2 - Năm 2026",matched:i<6?2:0,covered:i<6?2:0,total:i<6?2:0,reason:""};
  });
  return {rows, national:false,canCases:true,canExportCases:true,hasHiv:true,hasHmed:true,exportDate:"2026-06-20",lastDiagnosis:"2026-06-18",
    coverage:Object.fromEntries(rows.map((r:{code:string})=>[r.code,{ran:1,skipped:0,reasons:{}}]))};
}
