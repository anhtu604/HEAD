import { Button, Card } from "../ui/controls";
import { NavIcon } from "../ui/icons";
import { SourceButton, type ImportProps } from "../work/SourceButton";
import { describe, requirements, names, type descriptions } from "../work/sourceAccess";
import type { DatasetKind, TierId } from "../work/work";

type Props = ImportProps & { have: Set<DatasetKind>; tier: TierId };

export function SourceGate({ screen, tier, have, ...props }: Props & { screen: keyof typeof descriptions }) {
  const groups = requirements(screen, tier);
  return <Card title={describe(screen, tier)}>
    {screen === "compare" && tier === "TW" && <p>Tuyến Trung ương chỉ đối chiếu theo tỉnh chẩn đoán từ HIV INFO.</p>}
    {groups.map(options => {
      const present = options.filter(k => have.has(k));
      return <div key={options.join()} className="flex flex-wrap items-center justify-between gap-3 border-t border-divider py-3">
        <b>{(present.length ? present : options).map(k => names[k]).join(" hoặc ")}</b>
        {present.length ? <span className="flex items-center gap-2 font-semibold text-ok"><NavIcon name="check" />Đã có</span> :
          <div className="flex flex-wrap gap-2">{options.map(kind => <SourceButton key={kind} {...props} kind={kind} />)}</div>}
      </div>;
    })}
  </Card>;
}

const reports = ["Báo cáo 19 bảng", "Biểu đồ Excel", "Trình chiếu", "Trang nhúng web", "Báo cáo NĐ30", "Phụ lục 4 – TT07"];

export function ReportsWithoutHiv({ have, go, ...props }: ImportProps & { have: Set<DatasetKind>; go: (id: "tt05" | "hmed") => void }) {
  return <>
    {(have.has("hmed") || have.has("tt05")) && <Card title="Có thể xuất ngay">
      {have.has("hmed") && <Button kind="secondary" onClick={() => go("hmed")}>Xuất tệp ở Phân tích HMED <NavIcon name="arrow" /></Button>}
      {have.has("tt05") && <Button kind="secondary" onClick={() => go("tt05")}>Excel góp ý ở Thông tư 05 <NavIcon name="arrow" /></Button>}
    </Card>}
    <Card title="Cần HIV INFO" aside={<SourceButton {...props} kind="hivinfo" />}>
      <ul className="grid grid-cols-2 gap-3">{reports.map(name =>
        <li key={name} className="flex items-center justify-between gap-2 rounded-ctl bg-surface-2 p-4 text-muted">
          {name}<Button kind="secondary" disabled><NavIcon name="lock" size={16} />Xuất</Button>
        </li>)}</ul>
    </Card>
  </>;
}
