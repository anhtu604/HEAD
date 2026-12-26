// Nguồn dữ liệu (concept 8, đã duyệt): mỗi nguồn của tuyến một thẻ (tệp đang dùng, nạp tệp mới, gỡ), rồi các lần nạp trước.
// Lần nạp trước chỉ còn thông tin tệp: nạp tệp mới hoặc gỡ tệp thì dòng dữ liệu cũ bị xóa khỏi máy.
// HMED gồm nhiều tệp (mỗi tệp theo một tài khoản tỉnh cũ), như màn Ghép nối của HEAD 1.0: danh sách tệp đang dùng (số bệnh
// nhân, tỉnh và cơ sở, ngày khám mới nhất), thêm tệp, thay tất cả, gỡ từng tệp hoặc gỡ tất cả. Sổ A6 (tuyến xã) cũng gồm nhiều
// tệp, mỗi tệp một trạm y tế hay một kỳ: cùng khung thẻ, mỗi tệp ghi xã/phường và khoảng ngày tử vong.
import { useContext, useState } from "react";
import { BridgeRequestError, type Bridge } from "../bridge";
import { Button, Card, Dialog } from "../ui/controls";
import { NavIcon } from "../ui/icons";
import { ColumnMapping, type MappingView } from "../work/ColumnMapping";
import { CommuneFiles } from "./CommuneFiles";
import { CommuneQuestions } from "../work/CommuneQuestions";
import { ImportFeedback } from "../work/ImportFeedback";
import { SourceReport } from "../work/SourceButton";
import { useImport } from "../work/useWork";
import {
  formatDate,
  formatNumber,
  formatStamp,
  a6LatestDeath,
  a6Origin,
  a6Range,
  hmedLatestVisit,
  hmedOrigin,
  IMPORTABLE,
  sourceName,
  sourcesFor,
  type DataList,
  type Dataset,
  type DatasetKind,
  type TierId,
} from "../work/work";

type Props = { bridge: Bridge; tier: TierId | null; data: DataList; onDataChanged: () => void };

export function Sources({ bridge, tier, data, onDataChanged }: Props) {
  const history = data.datasets.filter((d) => !d.active);
  return (
    <div className="flex max-w-[980px] flex-col gap-[18px]">
      {tier === "XA" && data.datasets.some(d => d.active && d.kind === "a6") && !data.datasets.some(d => d.active && d.kind === "hivinfo") &&
        <p role="status" className="rounded-ctl bg-warn-wash p-4 font-semibold text-warn">Đã có Sổ A6. Nạp thêm HIV INFO để đối chiếu tử vong.</p>}
      {sourcesFor(tier).map((s) =>
        s.kind === "hmed" || s.kind === "a6" || s.kind === "tt05" || s.kind === "tt05year" ? (
          <FilesCard
            key={s.kind}
            bridge={bridge}
            kind={s.kind}
            name={s.name}
            use={s.use}
            commune={tier === "XA" && s.kind === "tt05"}
            files={data.datasets.filter((d) => d.kind === s.kind && d.active).sort((a, b) => a.id - b.id)}
            onDataChanged={onDataChanged}
          />
        ) : (
          <SourceCard
            key={s.kind}
            bridge={bridge}
            kind={s.kind}
            name={s.name}
            use={s.use}
            active={data.datasets.find((d) => d.kind === s.kind && d.active) ?? null}
            onDataChanged={onDataChanged}
          />
        ),
      )}
      <Card title="Lần nạp trước" aside={<span className="text-footnote text-muted">Chỉ giữ thông tin tệp, không giữ dữ liệu</span>}>
        {history.length === 0 ? (
          <span className="text-body text-muted">Chưa có</span>
        ) : (
          <ul className="flex flex-col">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-x-3.5 gap-y-1 border-b border-divider py-[11px] text-body last:border-b-0">
                <span className="w-24 text-footnote text-muted">{sourceName(h.kind)}</span>
                <span className="min-w-[200px] flex-1 truncate font-semibold">{h.fileName}</span>
                <span className="w-[150px] text-footnote text-muted">Xuất {formatDate(h.exportDate)}</span>
                <span className="w-[110px] text-right text-footnote text-muted">
                  {formatNumber(h.rowCount)} {h.kind === "hmed" ? "bệnh nhân" : "dòng"}
                </span>
                <span className="w-[150px] text-right text-footnote text-muted">Nạp {formatStamp(h.importedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

type CardProps = { bridge: Bridge; kind: DatasetKind; name: string; use: string; active: Dataset | null; onDataChanged: () => void };

function SourceCard({ bridge, kind, name, use, active, onDataChanged }: CardProps) {
  const imp = useImport(bridge, kind, onDataChanged);
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState<MappingView | null>(null);
  const [mappingError, setMappingError] = useState<string>();
  const editColumns = async () => {
    if (!active) return;
    setMappingError(undefined);
    try {
      setEditing(await bridge.call<MappingView>("data.columns", { id: active.id }, { wait: "unbounded" }));
    } catch (e) {
      setMappingError(e instanceof Error ? e.message : "Không đọc được cách nhận cột.");
    }
  };
  const importable = IMPORTABLE.includes(kind);

  const actions = active ? (
    <span className="flex items-center gap-2">
      <Button kind="link" className="px-3 text-muted hover:text-alarm" onClick={() => setConfirm(true)} disabled={imp.busy}>
        Gỡ
      </Button>
      <Button kind="secondary" busy={imp.busy} onClick={() => void imp.run()}>
        Chọn tệp mới
      </Button>
    </span>
  ) : (
    <Button kind={importable ? "compact" : "secondary"} busy={imp.busy} disabled={!importable} onClick={() => void imp.run()}>
      Chọn tệp
    </Button>
  );

  return (
    <Card
      title={name}
      aside={
        <>
          <span className="hidden text-footnote text-muted sm:inline">{use}</span>
          <span className="flex-1" />
          {actions}
        </>
      }
      className="gap-4"
    >
      {active ? (
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-muted">
              <NavIcon name="file" size={20} />
            </span>
            <span className="min-w-0 truncate text-callout font-semibold">{active.fileName}</span>
            {kind === "hivinfo" && <Button kind="link" onClick={() => void editColumns()}>Cách nhận cột</Button>}
          </div>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3.5">
            <Meta label="Ngày xuất tệp" value={formatDate(active.exportDate)} />
            <Meta label="Số dòng" value={formatNumber(active.rowCount)} />
            <Meta label="Nạp lúc" value={formatStamp(active.importedAt)} />
            <Meta label="Dấu vân tệp" value={active.fingerprint} mono />
          </dl>
        </div>
      ) : (
        <span className="text-body text-muted">{importable ? "Chưa nạp." : "Chưa nạp. Bản này chưa nạp được nguồn này."}</span>
      )}
      {mappingError && <p role="alert" className="text-alarm">{mappingError}</p>}
      {imp.outcome?.kind === "cases" && imp.outcome.reusedMapping && <p role="status">
        Đã áp dụng cách ghép cột đã lưu ({imp.outcome.appliedManual} cột).{" "}
        <Button kind="link" onClick={() => void editColumns()}>Sửa cách ghép</Button>
      </p>}
      {imp.mapping && <ColumnMapping key={imp.mapping.pending} view={imp.mapping} onCancel={imp.cancelMapping} onSubmit={imp.applyMapping} />}
      {editing && active && <ColumnMapping key={active.id} view={editing} onCancel={() => setEditing(null)}
        onSubmit={async (manual, save) => {
          await bridge.call("data.setColumns", { id: active.id, manual, save }, { wait: "unbounded" });
          setEditing(null);
          onDataChanged();
        }} />}
      <ImportFeedback error={imp.error} outcome={imp.outcome} onDismiss={imp.dismiss} />
      {confirm && active ? <RemoveDialog bridge={bridge} dataset={active} onClose={() => setConfirm(false)} onRemoved={onDataChanged} /> : null}
    </Card>
  );
}

/** Nội dung riêng của thẻ nhiều tệp: số liệu tóm tắt, dòng mô tả từng tệp, lời nhắc khi chưa nạp. */
const FILES_TEXT = {
  tt05: {
    totalLabel: "Dòng trong các biểu",
    latestLabel: "Ngày xuất mới nhất",
    latest: (files: Dataset[]) => files.map(f => f.exportDate ?? "").sort().at(-1) || null,
    line: (f: Dataset) => `${formatNumber(f.rowCount)} dòng · Nạp ${formatStamp(f.importedAt)}`,
    empty: "Chọn một hoặc nhiều tệp TT05 dạng Xuất theo biểu (.xlsx).",
  },
  tt05year: {
    totalLabel: "Dòng trong các biểu",
    latestLabel: "Ngày xuất mới nhất",
    latest: (files: Dataset[]) => files.map(f => f.exportDate ?? "").sort().at(-1) || null,
    line: (f: Dataset) => `Năm ${f.tt05Years?.join(", ") || "chưa rõ"} · ${formatNumber(f.rowCount)} dòng · Nạp ${formatStamp(f.importedAt)}`,
    empty: "Chọn một hoặc nhiều tệp báo cáo năm Thông tư 05, 6 biểu (.xlsx). Cần có tệp báo cáo quý trước.",
  },
  hmed: {
    unit: "bệnh nhân",
    totalLabel: "Bệnh nhân trong các tệp",
    latestLabel: "Ngày khám mới nhất",
    latest: (files: Dataset[]) => hmedLatestVisit(files),
    line: (f: Dataset) => `${hmedOrigin(f.hmed)} · ${formatNumber(f.rowCount)} bệnh nhân · khám đến ${formatDate(f.hmed?.maxVisitDate || null)}`,
    empty: "Chưa nạp. Chọn một hay nhiều tệp xuất từ HMED, mỗi tệp theo một tài khoản.",
  },
  a6: {
    unit: "dòng",
    totalLabel: "Dòng tử vong trong các tệp",
    latestLabel: "Ngày tử vong mới nhất",
    latest: (files: Dataset[]) => a6LatestDeath(files),
    line: (f: Dataset) => `${a6Origin(f.a6)} · ${formatNumber(f.rowCount)} dòng · ${a6Range(f.a6)}`,
    empty: "Chưa nạp. Chọn một hay nhiều tệp Sổ A6 (.xlsx) của trạm y tế xã, phường.",
  },
} as const;

function FilesCard({ bridge, kind, name, use, commune, files, onDataChanged }: { /** Tệp Thông tư 05 của tuyến xã. */ commune: boolean; bridge: Bridge; kind: keyof typeof FILES_TEXT; name: string; use: string; files: Dataset[]; onDataChanged: () => void }) {
  const report = useContext(SourceReport);
  const imp = useImport(bridge, kind, onDataChanged, kind === "tt05year" ? report : undefined);
  const text = FILES_TEXT[kind];
  const [removing, setRemoving] = useState<Dataset | "all" | null>(null);
  const rows = files.reduce((n, f) => n + f.rowCount, 0);
  // Gỡ tệp thì thông báo của lần nạp trước không còn đúng.
  const removed = () => {
    imp.dismiss();
    onDataChanged();
  };

  const actions =
    files.length > 0 ? (
      <span className="flex flex-wrap items-center justify-end gap-2">
        <Button kind="link" className="whitespace-nowrap px-3 text-muted hover:text-alarm" onClick={() => setRemoving("all")} disabled={imp.busy}>
          Gỡ tất cả
        </Button>
        <Button kind="secondary" className="whitespace-nowrap" disabled={imp.busy} onClick={() => void imp.run("replace")}>
          Thay tất cả
        </Button>
        <Button kind="compact" className="whitespace-nowrap" busy={imp.busy} onClick={() => void imp.run("append")}>
          Thêm tệp
        </Button>
      </span>
    ) : (
      <Button kind="compact" busy={imp.busy} onClick={() => void imp.run("replace")}>
        Chọn tệp
      </Button>
    );

  const list = (line?: (id: number) => string) => (
    <ul className="flex flex-col">
      {files.map((f) => (
        <li key={f.id} className="flex items-center gap-3 border-t border-divider py-[11px]">
          <span className="flex-none text-muted">
            <NavIcon name="file" size={18} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-body font-semibold">{f.fileName}</span>
            <span className="text-footnote text-muted">{line ? `${line(f.id)}Nạp lúc ${formatStamp(f.importedAt)}` : text.line(f)}</span>
          </span>
          <Button kind="link" className="flex-none px-2 text-muted hover:text-alarm" onClick={() => setRemoving(f)} disabled={imp.busy} aria-label={`Gỡ tệp ${f.fileName}`}>
            Gỡ
          </Button>
        </li>
      ))}
    </ul>
  );

  return (
    <Card
      title={name}
      aside={
        <>
          <span className={`hidden text-footnote text-muted ${files.length > 0 ? "xl:inline" : "sm:inline"}`}>{use}</span>
          <span className="flex-1" />
          {actions}
        </>
      }
      className="gap-4"
    >
      {files.length > 0 && commune ? (
        <CommuneFiles bridge={bridge} stamp={files.map((f) => f.id).join()}>
          {list}
        </CommuneFiles>
      ) : files.length > 0 ? (
        <div className="flex flex-col gap-3.5">
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3.5">
            <Meta label="Số tệp" value={formatNumber(files.length)} />
            <Meta label={text.totalLabel} value={formatNumber(rows)} />
            <Meta label={text.latestLabel} value={formatDate(text.latest(files))} />
            <Meta label="Nạp lúc" value={formatStamp(files.reduce((a, f) => (f.importedAt > a ? f.importedAt : a), files[0]!.importedAt))} />
          </dl>
          {list()}
        </div>
      ) : (
        commune ? <div className="flex flex-col gap-1 text-body">
          <p>Trên HIV INFO, đăng nhập tài khoản của xã, chọn <b>Xuất theo biểu</b> rồi chọn tệp <b>.xlsx</b> tại đây.</p>
          <p className="text-footnote text-muted">Dùng được cả tệp chỉ có số của xã và tệp có thêm bệnh viện, trạm y tế.</p>
        </div> : <span className="text-body text-muted">{text.empty}</span>
      )}
      {imp.questions && <CommuneQuestions questions={imp.questions} onAnswer={imp.answer} />}
      <ImportFeedback error={imp.error} outcome={imp.outcome} onDismiss={imp.dismiss} />
      {removing === "all" ? (
        <RemoveAllDialog bridge={bridge} kind={kind} count={files.length} onClose={() => setRemoving(null)} onRemoved={removed} />
      ) : removing ? (
        <RemoveDialog bridge={bridge} dataset={removing} onClose={() => setRemoving(null)} onRemoved={removed} />
      ) : null}
    </Card>
  );
}

function RemoveAllDialog({ bridge, kind, count, onClose, onRemoved }: { bridge: Bridge; kind: keyof typeof FILES_TEXT; count: number; onClose: () => void; onRemoved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    try {
      await bridge.call("data.removeAll", { kind });
      onClose();
      onRemoved();
    } catch (e) {
      setError(e instanceof BridgeRequestError ? e.message : "Không gỡ được tệp.");
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Gỡ tất cả tệp ${sourceName(kind)}?`} onClose={busy ? undefined : onClose}>
      <p className="text-body">
        Dữ liệu của {formatNumber(count)} tệp {sourceName(kind)} bị xóa khỏi máy. Thông tin tệp vẫn còn ở mục Lần nạp trước; muốn phân tích lại phải nạp lại tệp.
      </p>
      {error ? (
        <p role="alert" className="text-footnote text-alarm">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2.5 pt-1">
        <Button kind="secondary" className="min-h-11" onClick={onClose} disabled={busy}>
          Hủy
        </Button>
        <Button kind="danger" className="min-h-11" busy={busy} onClick={() => void remove()}>
          Gỡ tất cả
        </Button>
      </div>
    </Dialog>
  );
}

function Meta({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-footnote text-muted">{label}</dt>
      <dd className={`text-callout font-semibold ${mono ? "tracking-[.04em]" : ""}`}>{value}</dd>
    </div>
  );
}

function RemoveDialog({ bridge, dataset, onClose, onRemoved }: { bridge: Bridge; dataset: Dataset; onClose: () => void; onRemoved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isHiv = dataset.kind === "hivinfo";

  async function remove() {
    setBusy(true);
    try {
      await bridge.call("data.remove", { id: dataset.id });
      onClose();
      onRemoved();
    } catch (e) {
      setError(e instanceof BridgeRequestError ? e.message : "Không gỡ được tệp.");
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Gỡ tệp ${sourceName(dataset.kind)}?`} onClose={busy ? undefined : onClose}>
      <p className="text-body">
        Dữ liệu của tệp <b className="font-semibold">{dataset.fileName}</b> bị xóa khỏi máy. Thông tin tệp vẫn còn ở mục Lần nạp trước; muốn phân tích lại phải
        nạp lại tệp.
      </p>
      {isHiv ? <p className="text-body text-muted">Sau khi gỡ, HEAD giữ tuyến hiện tại và mở nguồn còn dùng được hoặc màn Nguồn dữ liệu.</p> : null}
      {error ? (
        <p role="alert" className="text-footnote text-alarm">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2.5 pt-1">
        <Button kind="secondary" className="min-h-11" onClick={onClose} disabled={busy}>
          Hủy
        </Button>
        <Button kind="danger" className="min-h-11" busy={busy} onClick={() => void remove()}>
          Gỡ tệp
        </Button>
      </div>
    </Dialog>
  );
}
