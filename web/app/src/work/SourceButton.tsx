import type { Bridge } from "../bridge";
import { Button } from "../ui/controls";
import { NavIcon } from "../ui/icons";
import { ColumnMapping } from "./ColumnMapping";
import { ImportFeedback } from "./ImportFeedback";
import { useImport } from "./useWork";
import { names } from "./sourceAccess";
import type { DatasetKind } from "./work";

export type ImportProps = { bridge: Bridge; onDataChanged: () => void };
type Props = ImportProps & {
  kind: DatasetKind; disabled?: boolean; label?: string;
  prepare?: (kind: DatasetKind) => Promise<boolean>;
  onBusy?: (busy: boolean) => void;
};

export function SourceButton({ bridge, kind, onDataChanged, prepare, onBusy, disabled, label }: Props) {
  const imp = useImport(bridge, kind, onDataChanged);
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
    <ImportFeedback error={imp.error} outcome={imp.outcome} onDismiss={imp.dismiss} />
    {imp.outcome?.kind === "cases" && imp.outcome.reusedMapping &&
      <p role="status" className="text-footnote text-muted">Đã áp dụng cách ghép cột đã lưu ({imp.outcome.appliedManual} cột).</p>}
    {imp.mapping && <ColumnMapping key={imp.mapping.pending} view={imp.mapping} onCancel={imp.cancelMapping} onSubmit={imp.applyMapping} />}
  </>;
}
