// Màn Tình hình dịch (concept đã duyệt 12/12/2026): chỉ số chính, bản đồ theo xã, xếp hạng xã, ca mới và tử vong theo năm,
// ca mới trong kỳ, người nhiễm còn sống. Bảng so với khu vực và cả nước chưa có ở bản này.
import { useState } from "react";
import type { Bridge } from "../../bridge";
import { BarList, Columns, Legend, Pyramid, Ring, StackBar, YearChart } from "../../ui/charts";
import { Card, Segmented } from "../../ui/controls";
import { decimal, percent, signedPercent, type AnalysisQuery, type AnalysisResult, type Count } from "../../work/analysis";
import { formatDate, formatNumber, type TierSelection } from "../../work/work";
import { EpiMapCard, EpiMapTopCard } from "./MapCards";

type Props = {
  bridge: Bridge;
  result: AnalysisResult;
  tier: TierSelection;
  query: AnalysisQuery;
  update: (change: Partial<AnalysisQuery>) => void;
  /** Chỉ số đang vẽ trên bản đồ (giữ ở AppShell). */
  metric: string;
  onMetric: (id: string) => void;
};

export function Epidemic({ bridge, result, tier, query, update, metric, onMetric }: Props) {
  const e = result.epi;
  const stats = [
    { k: "Lũy tích", v: e.total, sub: e.firstYear ? `từ ${e.firstYear}` : "" },
    {
      k: "Còn sống",
      v: e.alive,
      sub: e.population ? `${decimal(e.population.perHundredK)} / 100.000 dân` : `${percent(e.alive, e.total)} lũy tích`,
    },
    { k: "Tử vong", v: e.dead, sub: `tỷ số còn sống ${e.ratio}` },
    {
      k: "Ca mới trong kỳ",
      v: e.periodNew,
      sub: e.change ? `${signedPercent(e.change.percent)} so với ${e.change.previous}` : result.period.label,
    },
  ];

  return (
    <>
      <section className="flex flex-col gap-3">
        <span className="text-footnote text-muted">Tính đến ngày chốt {formatDate(result.lifeCutoff)}</span>
        <div className="flex flex-wrap items-stretch rounded-card bg-surface px-2 py-5 shadow-[inset_0_0_0_1px_var(--color-divider)]">
          {stats.map((s, i) => (
            <div key={s.k} className={`flex flex-[1_1_150px] flex-col gap-1.5 px-[22px] py-0.5 ${i > 0 ? "border-l border-divider" : ""}`}>
              <span className="text-footnote text-muted">{s.k}</span>
              <span className="text-[34px] leading-[1.1] font-light tracking-[-0.01em]">{formatNumber(s.v)}</span>
              <span className="text-footnote text-muted">{s.sub}</span>
            </div>
          ))}
          <div className="flex flex-[1_1_210px] items-center gap-4 border-l border-divider px-[22px] py-0.5">
            <Ring part={e.onArt} whole={e.alive} label={`Đang điều trị ARV ${percent(e.onArt, e.alive)}`} />
            <span className="flex flex-col gap-1">
              <span className="text-footnote text-muted">Đang điều trị ARV</span>
              <span className="text-[34px] leading-[1.1] font-light tracking-[-0.01em]">{percent(e.onArt, e.alive)}</span>
              <span className="text-footnote text-muted">
                {formatNumber(e.onArt)} / {formatNumber(e.alive)} còn sống
              </span>
            </span>
          </div>
        </div>
        {e.notes ? <span className="text-footnote text-muted">{e.notes}</span> : null}
      </section>

      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <EpiMapCard
          bridge={bridge}
          result={result}
          query={query}
          update={update}
          canFilter={tier.id !== "XA"}
          metricId={metric}
          onMetric={onMetric}
          className="min-[1180px]:col-span-7"
        />
        {tier.id === "XA" ? <BenchCard result={result} tier={tier} /> : <RankCard result={result} />}
        <Card
          title="Ca mới phát hiện và tử vong theo năm"
          className="min-[1180px]:col-span-7"
          aside={
            <span className="flex gap-4">
              <Legend color="var(--color-s-a)" label="Ca mới" />
              <Legend color="var(--color-s-b)" label="Tử vong" line />
            </span>
          }
        >
          <YearChart
            rows={e.years.map((y) => ({ label: y.label, bar: y.newCases, line: y.deaths }))}
            label={`Biểu đồ ca mới phát hiện và tử vong ${result.period.label}`}
          />
          <span className="text-footnote text-muted">{result.period.comparisonLabel}</span>
        </Card>
        <EpiMapTopCard bridge={bridge} result={result} metricId={metric} className="min-[1180px]:col-span-5" />
      </div>

      <h2 className="mt-2.5 text-title2 font-semibold">
        Ca mới phát hiện trong kỳ <span className="text-callout font-medium text-muted">· {formatNumber(e.periodNew)} ca</span>
      </h2>
      {e.periodNew === 0 ? (
        <Card>
          <span className="text-body text-muted">Không có ca mới phát hiện trong kỳ {result.period.label}.</span>
        </Card>
      ) : (
        <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
          <Card title="Nhóm tuổi" className="min-[1180px]:col-span-4">
            <Columns rows={e.newAge} label="Ca mới theo nhóm tuổi" />
            <div className="flex flex-wrap gap-4 text-footnote text-muted">
              {e.newSex.map((s) => (
                <span key={s.label}>
                  {s.label} <b className="font-semibold text-ink">{formatNumber(s.value)}</b> · {percent(s.value, e.periodNew)}
                </span>
              ))}
            </div>
          </Card>
          <Card title="Đường lây" className="min-[1180px]:col-span-4">
            <StackBar rows={top(e.newRoute, 5)} label="Ca mới theo đường lây" format={(v) => percent(v, e.periodNew, 0)} />
          </Card>
          <Card title="Nhóm đối tượng" className="min-[1180px]:col-span-4">
            <BarList rows={top(e.newRisk, 5)} />
          </Card>
        </div>
      )}

      <h2 className="mt-2.5 text-title2 font-semibold">
        Người nhiễm còn sống <span className="text-callout font-medium text-muted">· tính đến ngày chốt</span>
      </h2>
      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <Card
          title="Tháp tuổi"
          className="min-[1180px]:col-span-7"
          aside={
            <span className="flex gap-4">
              <Legend color="var(--color-s-a)" label="Nam" />
              <Legend color="var(--color-s-c)" label="Nữ" />
            </span>
          }
        >
          <Pyramid rows={e.pyramid} label="Tháp tuổi người nhiễm còn sống" />
          <Unknown pyramid={e.pyramid} />
        </Card>
        <Card title="Dân tộc" className="min-[1180px]:col-span-5">
          <BarList rows={top(e.ethnicity, 5)} />
        </Card>
      </div>
    </>
  );
}

/** N nhóm lớn nhất, phần còn lại gộp vào "Còn lại". */
function top(rows: Count[], n: number): Count[] {
  if (rows.length <= n) return rows;
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  const rest = sorted.slice(n - 1).reduce((s, r) => s + r.value, 0);
  return [...sorted.slice(0, n - 1), { label: "Còn lại", value: rest }];
}

function Unknown({ pyramid }: { pyramid: { label: string; unknown: number }[] }) {
  const n = pyramid.reduce((s, r) => s + r.unknown, 0);
  return n > 0 ? <span className="text-footnote text-muted">{formatNumber(n)} người không rõ giới tính, không vẽ trên tháp.</span> : null;
}

function RankCard({ result }: { result: AnalysisResult }) {
  const [order, setOrder] = useState<"high" | "low">("high");
  const many = new Set(result.epi.communes.map((c) => c.province)).size > 1;
  const rows = [...result.epi.communes].sort((a, b) => (order === "high" ? b.alive - a.alive : a.alive - b.alive)).slice(0, 8);
  const max = Math.max(1, ...result.epi.communes.map((c) => c.alive));
  return (
    <Card
      title="Xã, phường nhiều ca còn sống"
      className="min-[1180px]:col-span-5"
      aside={
        <Segmented
          label="Thứ tự"
          value={order}
          options={[
            { value: "high", label: "Cao nhất" },
            { value: "low", label: "Thấp nhất" },
          ]}
          onChange={setOrder}
        />
      }
    >
      {rows.length === 0 ? <span className="text-body text-muted">Chưa xác định được xã, phường của hồ sơ.</span> : null}
      <div className="flex flex-col">
        {rows.map((c, i) => (
          <div key={c.key} className="flex flex-col gap-[7px] border-b border-divider py-2.5 last:border-b-0">
            <span className="flex items-baseline gap-2.5">
              <span className="w-[18px] text-footnote text-muted">{i + 1}</span>
              <span className="flex-1 text-callout">
                {c.name}
                {many ? <span className="text-footnote text-muted"> · {c.province}</span> : null}
              </span>
              <span className="text-callout font-semibold">{formatNumber(c.alive)}</span>
              <span className="w-[58px] text-right text-footnote text-muted">{percent(c.alive, result.epi.alive)}</span>
            </span>
            <span aria-hidden className="ml-7 block h-1 overflow-hidden rounded-[2px] bg-divider">
              <span className="block h-full rounded-[2px] bg-brand" style={{ width: `${(c.alive / max) * 100}%` }} />
            </span>
          </div>
        ))}
      </div>
      <span className="text-footnote text-muted">Cột phải: tỷ lệ trong số người nhiễm còn sống của địa bàn</span>
    </Card>
  );
}

function BenchCard({ result, tier }: { result: AnalysisResult; tier: TierSelection }) {
  const e = result.epi;
  const rows = [
    { name: tier.area.communeName ?? tier.areaLabel, alive: e.alive, dead: e.dead, own: true },
    ...(e.bench ? [{ name: e.bench.label, alive: e.bench.alive, dead: e.bench.dead, own: false }] : []),
  ];
  return (
    <Card title="So với toàn tỉnh" className="min-[1180px]:col-span-5">
      <table className="w-full border-separate border-spacing-0 text-body">
        <thead>
          <tr className="text-footnote text-muted">
            <th scope="col" className="border-b border-divider px-2 py-2.5 text-left font-medium">Địa bàn</th>
            <th scope="col" className="border-b border-divider px-2 py-2.5 text-right font-medium">Còn sống</th>
            <th scope="col" className="border-b border-divider px-2 py-2.5 text-right font-medium">Tử vong</th>
            <th scope="col" className="border-b border-divider px-2 py-2.5 text-right font-medium">Phần của tỉnh</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <th scope="row" className={`border-b border-divider px-2 py-2.5 text-left ${r.own ? "font-semibold" : "font-medium"}`}>
                {r.name}
              </th>
              <td className="border-b border-divider px-2 py-2.5 text-right">{formatNumber(r.alive)}</td>
              <td className="border-b border-divider px-2 py-2.5 text-right">{formatNumber(r.dead)}</td>
              <td className="border-b border-divider px-2 py-2.5 text-right">{e.bench ? percent(r.alive, e.bench.alive) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <span className="text-footnote text-muted">Phần của tỉnh: tỷ lệ trong số người nhiễm còn sống của tỉnh. Số toàn tỉnh lấy từ cùng tệp, cùng ngày chốt.</span>
    </Card>
  );
}
