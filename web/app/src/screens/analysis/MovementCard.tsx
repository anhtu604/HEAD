// Thẻ "Ca mới tăng, giảm ở nhóm nào" (UX06, mockup 2B duyệt 27/12/2026): thanh hai phía từ 0, kèm số hai năm. Không dùng thác nước
// vì phải cắt trục, mức tăng trông lớn hơn thật.
import { useState, type ReactNode } from "react";
import { Card, Segmented } from "../../ui/controls";
import type { Movement, MovementGroupId, MovementRow } from "../../work/analysis";
import { diffOf, foldRows, mainMover } from "../../work/conclusion";
import { formatNumber } from "../../work/work";

const SHORT: Record<MovementGroupId, string> = { risk: "Đối tượng", age: "Tuổi", route: "Đường lây", area: "Địa bàn" };
const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + formatNumber(Math.abs(n));

export function MovementCard({ data, note, excel, className = "" }: { data: Movement; note: string; excel?: ReactNode; className?: string }) {
  const [id, setId] = useState<MovementGroupId>("risk");
  const group = data.groups.find((g) => g.id === id) ?? data.groups[0];
  const total = data.after - data.before;
  const mover = group ? mainMover(group.rows, total) : null;
  if (!group) {
    return (
      <Card title="Ca mới tăng, giảm ở nhóm nào" className={className}>
        <span className="text-body text-muted">Năm {data.year} chưa đủ 12 tháng nên không so cả năm theo nhóm. Chọn "Cùng kỳ" ở Kỳ báo cáo để so.</span>
      </Card>
    );
  }
  return (
    <Card title="Ca mới tăng, giảm ở nhóm nào" aside={excel} className={className}>
      <p data-conclusion className="-mt-2.5 text-body">
        {mover ? <><b className="font-semibold">{mover.label}</b> {total > 0 ? "tăng" : "giảm"} nhiều nhất, {formatNumber(Math.abs(diffOf(mover)))} ca. </> : null}
        Tổng {formatNumber(data.before)} → {formatNumber(data.after)} ({signed(total)})
      </p>
      <div className="self-start"><Segmented label="Cách chia" value={group.id} options={data.groups.map((g) => ({ value: g.id, label: SHORT[g.id] }))} onChange={setId} /></div>
      <DiffBars rows={foldRows(group.rows, group.id === "area" ? "địa bàn" : "nhóm")} head={group.label} years={[data.previous, data.year]} />
      <span className="text-footnote text-muted">{note}. Ca mới tăng có thể do xét nghiệm nhiều hơn.</span>
    </Card>
  );
}

/** Bảng có thanh hai phía cùng thang. Chỗ của mỗi phía theo mức lớn nhất của phía đó, luôn chừa chỗ cho số. */
function DiffBars({ rows, head, years }: { rows: MovementRow[]; head: string; years: [string, string] }) {
  const up = Math.max(0, ...rows.map(diffOf));
  const down = Math.max(0, ...rows.map((r) => -diffOf(r)));
  const span = Math.max(1, up + down);
  const zero = (down / span) * 100;
  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-footnote tabular-nums">
      <colgroup><col className="w-[34%]" /><col /><col className="w-[104px]" /></colgroup>
      <thead>
        <tr className="text-muted">
          <th scope="col" className="pb-1 text-left font-medium">{head}</th>
          <th scope="col" className="pb-1 font-medium"><span className="sr-only">Tăng, giảm</span></th>
          <th scope="col" className="pb-1 text-right font-medium">{years[0]} → {years[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const d = diffOf(r);
          const width = `${(Math.abs(d) / span) * 100}%`;
          return (
            <tr key={(r.unknown ? "?" : "") + r.label}>
              <th scope="row" className={`h-9 pr-3 text-left leading-[1.3] font-medium ${r.unknown ? "text-muted" : ""}`}>{r.label}</th>
              <td className="h-9 p-0">
                <span className="relative mx-11 block h-9">
                  <span aria-hidden className="absolute inset-y-0 border-l border-rule" style={{ left: `${zero}%` }} />
                  {d !== 0 ? (
                    <span aria-hidden data-diff={d} className={`absolute top-2.5 h-4 ${d > 0 ? "rounded-r-[4px]" : "rounded-l-[4px]"} ${r.unknown ? "bg-s-e" : d > 0 ? "bg-s-a" : "bg-s-c"}`}
                      style={{ width, ...(d > 0 ? { left: `${zero}%` } : { right: `${100 - zero}%` }) }} />
                  ) : null}
                  <b className="absolute top-2 font-semibold whitespace-nowrap"
                    style={d < 0 ? { right: `calc(${100 - zero}% + ${width} + 6px)` } : { left: `calc(${zero}% + ${width} + 6px)` }}>
                    {signed(d)}
                  </b>
                </span>
              </td>
              <td className="h-9 text-right text-muted">{formatNumber(r.before)} → {formatNumber(r.after)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
