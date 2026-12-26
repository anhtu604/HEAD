import { useEffect, useState } from "react";
import type { Bridge } from "../../bridge";
import { Button, Card, Dialog } from "../../ui/controls";
import type { AnalysisQuery } from "../../work/analysis";
import { formatNumber, type TierId } from "../../work/work";
import { ExportStatus, useExport } from "./ExportCard";

type Unit = { label: string; total: number; affected: number; counts: number[] };
type Review = {
  groups: string[]; units: Unit[]; years: Unit[]; mean: number; threshold: number;
  period: string; rows: string[][]; size: number;
};
const pct = (n: number) => (100 * n).toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + "%";
const titles = {
  TW: "Vấn đề dữ liệu theo tỉnh", TINH: "Vấn đề dữ liệu theo xã",
  XA: "Hồ sơ cần sửa", VIEN: "So sánh chất lượng các tỉnh trong khu vực",
};
const actions = {
  TW: "Gói rà soát cho tỉnh", TINH: "Gói rà soát cho xã",
  XA: "Xuất danh sách sửa", VIEN: "Xuất tổng hợp",
};
const table = "w-full text-left text-footnote [&_th]:bg-canvas [&_th]:p-2 [&_td]:p-2 [&_td]:border-b [&_td]:border-divider";

export function ReviewCard({ bridge, query, tier }: { bridge: Bridge; query: AnalysisQuery; tier: TierId }) {
  const [data, setData] = useState<Review>();
  const [unit, setUnit] = useState<string>();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const { state, run } = useExport(bridge);
  const institute = tier === "VIEN";
  const choose = tier === "TW" || tier === "TINH";
  useEffect(() => {
    let live = true;
    setError(false);
    setData(undefined);
    bridge.call<Review>("analysis.review", { ...query, unit, offset }, { wait: "unbounded" }).then(r => {
      if (live && r?.units) setData(r);
    }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [bridge, query, unit, offset]);

  if (!data) return <Card title="Rà soát theo trách nhiệm">{error ? "Không tải được bảng rà soát." : "Đang tổng hợp…"}</Card>;
  const all = data.units.map(u => u.label);
  const submit = () => {
    setConfirm(false);
    run("analysis.exportReview", choose ? { ...query, units: selected } : query);
  };
  const summary = (units: Unit[], years = false) => (
    <div tabIndex={0} role="region" aria-label={years ? "Bảng theo năm phát hiện" : titles[tier]} className="isolate max-h-96 overflow-auto rounded-xl border border-divider">
      <table className={table}>
        <thead className="sticky top-0 z-20"><tr>
          <th className="sticky left-0 z-10 min-w-40">{choose && <input type="checkbox" aria-label="Chọn tất cả" className="mr-2"
            checked={selected.length === all.length && all.length > 0}
            onChange={e => setSelected(e.target.checked ? all : [])} />}{years ? "Năm phát hiện" : tier === "TINH" ? "Xã" : "Tỉnh"}</th>
          <th>Hồ sơ</th><th className="min-w-24">Có vấn đề</th>
          {institute && !years && <th>Chênh (điểm %)</th>}
          {data.groups.map(g => <th key={g} className="min-w-14">{g}</th>)}
        </tr></thead>
        <tbody>{units.map(u => <tr key={u.label}>
          <td className="sticky left-0 bg-surface">{choose ? <span className="flex items-center gap-2">
            <input type="checkbox" aria-label={"Chọn " + u.label} checked={selected.includes(u.label)}
              onChange={e => setSelected(e.target.checked ? [...selected, u.label] : selected.filter(s => s !== u.label))} />
            <button type="button" className="min-h-6 cursor-pointer text-left font-semibold text-brand hover:underline"
              onClick={() => { setOffset(0); setUnit(u.label); }}>{u.label}</button>
          </span> : u.label}</td>
          <td>{formatNumber(u.total)}</td>
          <td className="font-semibold text-brand">{formatNumber(u.affected)} · {pct(u.affected / u.total)}</td>
          {institute && !years && <td>{((u.affected / u.total - data.mean) * 100).toLocaleString("vi-VN", {maximumFractionDigits: 2})}</td>}
          {u.counts.map((n, i) => <td key={i}>{formatNumber(n)}<div className="text-muted">{pct(n / u.total)}</div></td>)}
        </tr>)}</tbody>
      </table>
    </div>
  );
  return <Card title="Rà soát theo trách nhiệm" aside={<Button kind="primary" busy={state.busy !== null}
    disabled={choose ? !selected.length : !data.units.length} onClick={() => institute ? submit() : setConfirm(true)}>
    {actions[tier]}{choose && selected.length ? " (" + selected.length + ")" : ""}
  </Button>}>
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">{titles[tier]}</h3>
      <p className="text-footnote text-muted">{data.period} · Mỗi hồ sơ chỉ tính một lần trong tổng. Tỷ lệ tính trên số hồ sơ đã lọc.</p>
      {tier !== "XA" && summary(data.units)}
      {institute && <>
        <div className="rounded-xl bg-canvas p-3 text-footnote">
          <b>Tỉnh cần hỗ trợ kỹ thuật</b> · {data.units.filter(u => u.affected / u.total > data.threshold).map(u => u.label).join(", ") || "Không có"}
          <p>Tỷ lệ có vấn đề &gt; trung bình các tỉnh ({pct(data.mean)}) + 1 độ lệch chuẩn tổng thể, tức trên {pct(data.threshold)}.</p>
        </div>
        <h3 className="font-semibold">Tỷ lệ vấn đề theo năm phát hiện</h3>{summary(data.years, true)}
      </>}
      {(tier === "XA" || unit) && <>
        <div className="flex items-center justify-between"><b>{unit} · {formatNumber(data.size)} hồ sơ</b>
          {unit && <Button kind="link" onClick={() => { setOffset(0); setUnit(undefined); }}>Đóng danh sách</Button>}
        </div>
        <div tabIndex={0} role="region" aria-label="Hồ sơ cần sửa" className="max-h-96 overflow-auto"><table className={table}>
          <thead><tr>{["Nhóm vấn đề", "Mã HIV INFO", "Họ tên", "Xã", "Mô tả", "Cách sửa"].map(s => <th key={s}>{s}</th>)}</tr></thead>
          <tbody>{data.rows.map(r => <tr key={r[0]}>{[8,1,2,6,9,10].map(i => <td key={i}>{r[i]}</td>)}</tr>)}</tbody>
        </table></div>
        {data.size > 50 && <div className="flex items-center gap-3">
          <Button disabled={!offset} onClick={() => setOffset(offset - 50)}>Trước</Button>
          {offset + 1}–{offset + data.rows.length} / {data.size}
          <Button disabled={offset + 50 >= data.size} onClick={() => setOffset(offset + 50)}>Sau</Button>
        </div>}
      </>}
      <ExportStatus id="review-export" state={state} idle={choose ? "Chọn đơn vị để xuất từng tệp Excel. Bấm tên đơn vị để xem hồ sơ." : null} />
    </div>
    {confirm && <Dialog title="Xuất danh sách có định danh" onClose={() => setConfirm(false)} width={460}>
      <p className="mb-4">Lưu {choose ? selected.length : 1} tệp Excel trong thư mục được bảo vệ. Mỗi tệp được ghi nhật ký.</p>
      <Button kind="primary" onClick={submit}>Chọn thư mục</Button>
    </Dialog>}
  </Card>;
}
