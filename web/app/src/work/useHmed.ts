// Phân tích HMED: một truy vấn (bộ lọc, ngày chốt, tỉnh của bản đồ) cho màn Phân tích HMED; đổi tập tệp HMED thì bắt đầu lại.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Bridge } from "../bridge";
import { emptyHmedQuery, type HmedQuery, type HmedResult } from "./hmed";

/** <paramref name="files"/>: khóa của tập tệp HMED đang dùng (rỗng khi chưa có tệp). */
export function useHmed(bridge: Bridge, files: string, enabled: boolean) {
  const [query, setQuery] = useState<HmedQuery>(emptyHmedQuery);
  const [result, setResult] = useState<HmedResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    setQuery(emptyHmedQuery());
    setResult(null);
    setError(null);
  }, [files]);

  useEffect(() => {
    if (!enabled || files === "") return;
    const mine = ++seq.current;
    setBusy(true);
    // Chờ một nhịp ngắn: chọn liên tiếp nhiều mục lọc chỉ chạy một lần.
    const timer = window.setTimeout(() => {
      if (mine !== seq.current) return;
      bridge
        .call<HmedResult>("hmed.run", query, { wait: "unbounded" })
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
    }, 150);
    return () => window.clearTimeout(timer);
  }, [bridge, files, enabled, query]);

  const update = useCallback((change: Partial<HmedQuery>) => setQuery((q) => ({ ...q, ...change })), []);
  return { query, update, result, busy, error };
}
