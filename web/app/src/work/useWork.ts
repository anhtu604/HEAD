import type { MappingView, Assignment } from "./ColumnMapping";
// Tuyến đã chọn và danh sách bộ dữ liệu của phiên đang mở; nạp tệp qua hộp thoại của hệ điều hành.
import { useCallback, useEffect, useState } from "react";
import type { CommuneQuestion } from "./tt05Commune";
import { BridgeRequestError, type Bridge } from "../bridge";
import { importErrorText, type DataList, type DatasetKind, type FileNote, type HmedImportReply, type ImportMode, type ImportReply, type TierSelection } from "./work";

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

  // Không thay tuyến ban đầu của màn Chọn tuyến khi đang nạp nhiều nguồn.
  const refreshData = async () => {
    try { setData(await bridge.call<DataList>("data.list")); }
    catch { setError("Không đọc được nguồn dữ liệu."); }
  };
  return { loaded: tier !== undefined && data !== null, tier: tier ?? null, data, error, refresh, refreshData, setTier };
}

export type ImportOutcome =
  | { kind: "cases"; cases: number; secondary: number; warnings: string[]; reusedMapping?: boolean | undefined; appliedManual?: number | undefined }
  | { kind: "files"; accepted: number; skipped: FileNote[]; rejected: FileNote[] };

type Files = Extract<ImportOutcome, { kind: "files" }>;

/**
 * Nạp một loại nguồn: mở hộp thoại chọn tệp ở C#, chờ đọc và kiểm tra xong. Bấm Hủy trong hộp thoại thì không báo gì.
 * HMED, TT05, Sổ A6 chọn được nhiều tệp, `mode` là thay mọi tệp đang dùng hay thêm vào.
 */
export function useImport(bridge: Bridge, kind: DatasetKind, onImported: () => void, report?: (result: ImportOutcome) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);

  const [mapping, setMapping] = useState<MappingView | null>(null);
  const [asking, setAsking] = useState<{ pending: string; questions: CommuneQuestion[]; done: Files } | null>(null);
  const publish = useCallback((result: ImportOutcome) => {
    if (report) report(result);
    else setOutcome(result);
  }, [report]);

  const imported = useCallback(async (reply: ImportReply & { reusedMapping?: boolean; appliedManual?: number }) => {
    if (reply.cancelled) return;
    publish({ kind: "cases", cases: reply.cases, secondary: reply.secondary, warnings: reply.warnings,
      reusedMapping: reply.reusedMapping, appliedManual: reply.appliedManual });
    await onImported();
  }, [onImported, publish]);

  const applyMapping = async (manual: Assignment[], save: boolean, allowMissingDx: boolean) => {
    const reply = await bridge.call<ImportReply & { appliedManual: number }>(
      "data.importMapped", { pending: mapping?.pending, manual, save, allowMissingDx }, { wait: "unbounded" });
    setMapping(null);
    await imported(reply);
  };

  const cancelMapping = () => {
    void bridge.call("data.importCancel", { pending: mapping?.pending }).catch(() => {});
    setMapping(null);
  };

  // Tệp đúng xã đã lưu trước khi hỏi; báo và đọc lại danh sách một lần, sau câu trả lời.
  const finish = useCallback(async (result: Files) => {
    publish(result);
    if (result.accepted > 0) await onImported();
  }, [onImported, publish]);

  const answer = async (files: number[]) => {
    if (!asking) return;
    let added = 0;
    try {
      if (files.length > 0) added = (await bridge.call<{ accepted: unknown[] }>("data.importConfirm", { pending: asking.pending, files }, { wait: "unbounded" })).accepted.length;
      else await bridge.call("data.importCancel", { pending: asking.pending });
    } catch (e) {
      if (files.length > 0) setError(importErrorText(e instanceof BridgeRequestError ? e.code : "", e instanceof Error ? e.message : ""));
    }
    setAsking(null);
    await finish({ ...asking.done, accepted: asking.done.accepted + added });
  };

  const run = useCallback(async (mode: ImportMode = "replace") => {
    setBusy(true);
    setError(null);
    setOutcome(null);
    try {
      if (kind === "hmed" || kind === "a6" || kind === "tt05" || kind === "tt05year") {
        const reply = await bridge.call<HmedImportReply>("data.import", { kind, mode }, { wait: "unbounded" });
        if (!reply.cancelled) {
          const done: Files = { kind: "files", accepted: reply.accepted.length, skipped: reply.skipped, rejected: reply.rejected };
          if (reply.pending && reply.questions?.length) setAsking({ pending: reply.pending, questions: reply.questions, done });
          else await finish(done);
        }
        return;
      }
      const reply = await bridge.call<(ImportReply & { appliedManual?: number; reusedMapping?: boolean }) | MappingView>("data.import", { kind }, { wait: "unbounded" });
      if ("needsMapping" in reply) setMapping(reply);
      else if ("cases" in reply && !reply.cancelled) await imported(reply);
    } catch (e) {
      setError(importErrorText(e instanceof BridgeRequestError ? e.code : "", e instanceof Error ? e.message : ""));
    } finally {
      setBusy(false);
    }
  }, [bridge, kind, imported, finish]);

  return { busy, error, outcome, run, questions: asking?.questions ?? null, answer, mapping, applyMapping, cancelMapping, dismiss: () => (setError(null), setOutcome(null)) };
}
