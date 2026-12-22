import catalog from "../../../../src/Head.Engine/Data/tt05-rules.json?raw";
import type { Rule } from "../work/tt05";

type Template = Rule & { threshold?: number; minDen?: number };
export const mockRules = (JSON.parse(catalog).rules as Template[]).map(r => {
  const fill = (s: string) => s.replaceAll("{threshold}", Number(((r.threshold ?? 0) * 100).toFixed(4)) + "%")
    .replaceAll("{minimum}", String(r.minDen));
  return { ...r, condition: fill(r.condition), advice: fill(r.advice) };
});
