// Tuyến đã chọn và danh sách bộ dữ liệu của phiên đang mở; nạp tệp qua hộp thoại của hệ điều hành.
import { useCallback, useEffect, useState } from "react";
import { BridgeRequestError, type Bridge } from "../bridge";
import { importErrorText, type DataList, type DatasetKind, type ImportReply, type TierSelection } from "./work";

export function useWorkspace(bridge: Bridge) {
  const [tier, setTier] = useState<TierSelection | null | undefined>(undefined);
  const [data, setData] = useState<DataList | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [t, d] = await Promise.all([bridge.call<TierSelection | null>("tier.get"), bridge.call<DataList>("data.list")]);
      setTier(t);
      setData(d);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [bridge]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const active = data?.datasets.find((d) => d.kind === "hivinfo" && d.active) ?? null;
  return { loaded: tier !== undefined && data !== null, tier: tier ?? null, data, active, error, refresh, setTier };
}

export type ImportOutcome = { cases: number; secondary: number; warnings: string[] };

/** Nạp một loại nguồn: mở hộp thoại chọn tệp ở C#, chờ đọc và kiểm tra xong. Bấm Hủy trong hộp thoại thì không báo gì. */
export function useImport(bridge: Bridge, kind: DatasetKind, onImported: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);

  const run = useCallback(async () => {
    setBusy(true);
    setError(null);
    setOutcome(null);
    try {
      const reply = await bridge.call<ImportReply>("data.import", { kind }, { wait: "unbounded" });
      if (!reply.cancelled) {
        setOutcome({ cases: reply.cases, secondary: reply.secondary, warnings: reply.warnings });
        onImported();
      }
    } catch (e) {
      setError(importErrorText(e instanceof BridgeRequestError ? e.code : "", e instanceof Error ? e.message : ""));
    } finally {
      setBusy(false);
    }
  }, [bridge, kind, onImported]);

  return { busy, error, outcome, run, dismiss: () => (setError(null), setOutcome(null)) };
}
