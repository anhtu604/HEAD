import { createContext, useContext, useState } from "react";
import type { Bridge } from "../bridge";
import { Button } from "../ui/controls";
import { NavIcon } from "../ui/icons";
import { ColumnMapping } from "./ColumnMapping";
import { CommuneQuestions } from "./CommuneQuestions";
import { ImportFeedback } from "./ImportFeedback";
import { useImport, type ImportOutcome } from "./useWork";
import { names } from "./sourceAccess";
import type { DatasetKind } from "./work";

export type ImportProps = { bridge: Bridge; onDataChanged: () => void };
type Props = ImportProps & {
  kind: DatasetKind; disabled?: boolean; label?: string;
  prepare?: (kind: DatasetKind) => Promise<boolean>;
  onBusy?: (busy: boolean) => void;
};

export function SourceButton({ bridge, kind, onDataChanged, prepare, onBusy, disabled, label }: Props) {
  const imp = useImport(bridge, kind, onDataChanged, useContext(SourceReport));
  async function load() {
    onBusy?.(true);
    try {
      if (!prepare || await prepare(kind)) await imp.run(kind === "hivinfo" ? "replace" : "append");
    } finally { onBusy?.(false); }
  }
  return <>
    <Button kind="secondary" className="min-h-10" disabled={!!disabled} busy={imp.busy} onClick={() => void load()}>
      <NavIcon name="file" size={16} />{imp.busy ? "Đang đọc tệp" : label ?? "Nạp " + names[kind]}
    </Button>
    <ImportFeedback error={imp.error} outcome={imp.outcome} onDismiss={imp.dismiss} showMapping />
    {imp.questions && <CommuneQuestions questions={imp.questions} onAnswer={imp.answer} />}
    {imp.mapping && <ColumnMapping key={imp.mapping.pending} view={imp.mapping} onCancel={imp.cancelMapping} onSubmit={imp.applyMapping} />}
  </>;
}

// Chuyển kết quả trước khi data.list làm mất nút nạp. Giữ riêng từng lần nạp cho đến khi đóng.
export const SourceReport = createContext<((result: ImportOutcome) => void) | undefined>(undefined);

export function useSourceReports(initial: ImportOutcome[] = []) {
  const [reports, setReports] = useState(initial);
  function report(result: ImportOutcome) {
    if (result.kind === "files" ? result.rejected.length || result.skipped.length : result.warnings.length || result.reusedMapping) {
      setReports(previous => [...previous, result]);
    }
  }
  const notices = reports.map((outcome, i) =>
    <ImportFeedback key={i} error={null} outcome={outcome} showMapping
      onDismiss={() => setReports(previous => previous.filter(item => item !== outcome))} />);
  return { reports, report, notices, setReports };
}
