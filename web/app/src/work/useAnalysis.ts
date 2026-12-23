// Phân tích bộ HIV INFO đang dùng: một truy vấn (bộ lọc, kỳ báo cáo, ngày chốt) dùng chung cho Tình hình dịch và Chất lượng.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Bridge } from "../bridge";
import { emptyQuery, type AnalysisQuery, type AnalysisResult } from "./analysis";

export function useAnalysis(bridge: Bridge, datasetId: number | null, columnRevision?: string) {
  const [query, setQuery] = useState<AnalysisQuery>(emptyQuery);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Tăng để chạy lại với cùng truy vấn (sau khi lưu cài đặt ảnh hưởng số liệu, ví dụ số khu vực, cả nước).
  const [nonce, setNonce] = useState(0);
  const seq = useRef(0);

  // Đổi tệp thì bắt đầu lại từ kỳ và ngày chốt mặc định của tệp mới.
  useEffect(() => {
    setQuery(emptyQuery());
    setResult(null);
  }, [datasetId, columnRevision]);

  useEffect(() => {
    if (datasetId === null) { seq.current++; setBusy(false); setError(null); return; }
    const mine = ++seq.current;
    setBusy(true);
    // Chờ một nhịp ngắn: bấm liên tiếp nhiều mục lọc chỉ chạy một lần phân tích.
    const timer = window.setTimeout(() => {
      if (mine === seq.current) run(mine);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [bridge, datasetId, columnRevision, query, nonce]);

  function run(mine: number) {
    bridge
      .call<AnalysisResult>("analysis.run", query, { wait: "unbounded" })
      .then((r) => {
        if (mine !== seq.current) return;
        setResult(r);
        setError(null);
      })
      .catch((e: unknown) => {
        if (mine !== seq.current) return;
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (mine === seq.current) setBusy(false);
      });
  }

  const update = useCallback((change: Partial<AnalysisQuery>) => setQuery((q) => ({ ...q, ...change })), []);
  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  return { query, update, refresh, result, busy, error };
}
