// Màn Tử vong A6 (chỉ tuyến xã; concept đã duyệt 12/12/2026, nội dung theo tab Tử vong A6 của HEAD 1.0): đối soát tử vong ba
// nguồn HIV INFO, HMED, Sổ A6. Sáu chỉ số, ma trận TH1–TH6, việc cần làm theo trường hợp, danh sách rà soát lọc theo phạm vi.
// Dùng chung kết quả link.run với màn Ghép nối (cùng ngày chốt).
import type { Bridge } from "../../bridge";
import { Card } from "../../ui/controls";
import { ChoiceList, PillMenu } from "../../ui/PillMenu";
import {
  DEATH_MATRIX,
  DEATH_SCOPES,
  causeNeedsReview,
  causeText,
  deathMatches,
  type DeathCase,
  type DeathScope,
  type LinkResult,
} from "../../work/link";
import { formatDate, formatNumber, type Dataset } from "../../work/work";
import { LinkExports, type LinkExportParams } from "./LinkExports";
import { RowsTable, Person, Tag } from "./LinkTable";

const big = "text-[34px] leading-[1.1] font-light tracking-[-0.01em]";

/** "Sổ A6: 3 tệp, 2 xã/phường, tháng 1–11/2026" (dòng nguồn ở đầu màn). */
export function a6SourceLine(files: Dataset[]): string {
  if (files.length === 0) return "Chưa có Sổ A6";
  const communes = new Set(files.flatMap((f) => f.a6?.communes ?? []));
  const dates = files.flatMap((f) => [f.a6?.minDeathDate, f.a6?.maxDeathDate]).filter((d): d is string => Boolean(d)).sort();
  const parts = [`${formatNumber(files.length)} tệp`];
  if (communes.size) parts.push(`${formatNumber(communes.size)} xã/phường`);
  if (dates.length) {
    const [from, to] = [dates[0]!, dates[dates.length - 1]!];
    const m = (d: string) => Number(d.slice(5, 7));
    parts.push(from.slice(0, 4) === to.slice(0, 4) ? `tháng ${m(from)}–${m(to)}/${to.slice(0, 4)}` : `${m(from)}/${from.slice(0, 4)} – ${m(to)}/${to.slice(0, 4)}`);
  }
  return `HIV INFO · HMED · Sổ A6: ${parts.join(", ")}`;
}

type Props = {
  bridge: Bridge;
  exportParams: LinkExportParams;
  result: LinkResult;
  a6Files: number;
  scope: DeathScope;
  onScope: (s: DeathScope) => void;
  onSources: () => void;
};

export function A6({ bridge, exportParams, result: r, a6Files, scope, onScope, onSources }: Props) {
  const d = r.deaths;
  const k = d.kpi;
  const alerts = d.cases.filter((c) => c.communityDeath).length;
  const pick = (s: DeathScope) => {
    onScope(s);
    document.getElementById("a6-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const stats = [
    { k: "Tử vong HIV INFO", v: k.hivDeaths },
    { k: "Tử vong OPC", v: k.hmedDeaths },
    { k: "Tử vong Sổ A6", v: k.a6Deaths, sub: `${formatNumber(r.source.a6Rows)} dòng trong sổ` },
    { k: "Khớp 3 nguồn", v: k.matchedThree },
    { k: "Cần xác minh", v: k.discrepancies, alarm: true },
    { k: "Bỏ trị / mất dấu cần rà soát", v: k.lostToReview },
  ];

  return (
    <>
      {a6Files === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-card bg-surface px-6 py-5 shadow-[inset_0_0_0_1px_var(--color-divider)]">
          <span className="text-headline font-semibold">Chưa có Sổ A6</span>
          <span className="text-body text-muted">Đang đối soát tử vong giữa HIV INFO và HMED. Nạp Sổ A6 của trạm y tế để đối soát đủ ba nguồn.</span>
          <button type="button" onClick={onSources} className="press cursor-pointer text-body font-semibold text-brand hover:text-accent">
            Mở Nguồn dữ liệu ›
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-stretch rounded-card bg-surface px-2 py-5 shadow-[inset_0_0_0_1px_var(--color-divider)]">
        {stats.map((s, i) => (
          <div key={s.k} className={`flex flex-[1_1_130px] flex-col gap-1.5 px-[20px] py-0.5 ${i > 0 ? "border-l border-divider" : ""}`}>
            <span className="text-footnote text-muted">{s.k}</span>
            <span className={`${big} ${s.alarm && s.v ? "text-alarm" : ""}`}>{formatNumber(s.v)}</span>
            {s.sub ? <span className="text-footnote text-muted">{s.sub}</span> : null}
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => pick("alerts")}
        disabled={alerts === 0}
        className="press flex cursor-pointer items-center gap-3.5 rounded-card bg-surface px-6 py-4 text-left shadow-[inset_0_0_0_1px_var(--color-divider)] disabled:cursor-default disabled:opacity-60"
      >
        <span aria-hidden className={`size-2.5 flex-none rounded-pill ${alerts ? "bg-alarm shadow-[0_0_0_4px_var(--color-alarm-wash)]" : "bg-rule"}`} />
        <span className="flex flex-1 flex-col gap-0.5">
          <span className="text-callout font-semibold">HIV INFO cần rà soát cập nhật tử vong</span>
          <span className="text-footnote text-muted">OPC hoặc Sổ A6 ghi tử vong, HIV INFO còn sống</span>
        </span>
        <b className="text-headline font-semibold">{formatNumber(alerts)}</b>
        <span aria-hidden className={`text-title3 text-muted ${alerts ? "" : "invisible"}`}>
          ›
        </span>
      </button>

      <div className="grid items-start gap-[18px] min-[1180px]:grid-cols-12">
        <Card title="Ma trận đối soát tử vong" className="min-[1180px]:col-span-7">
          <table className="w-full table-fixed border-separate border-spacing-0 text-body tabular-nums">
            <thead>
              <tr className="text-footnote text-muted">
                <th scope="col" className="w-[40%] border-b border-divider py-2 text-left font-medium">
                  HIV INFO · HMED
                </th>
                <th scope="col" className="border-b border-divider py-2 text-left font-medium">
                  Có trong Sổ A6
                </th>
                <th scope="col" className="border-b border-divider py-2 text-left font-medium">
                  Không có trong Sổ A6
                </th>
              </tr>
            </thead>
            <tbody>
              {DEATH_MATRIX.map((m) => (
                <tr key={m.hiv + m.hmed}>
                  <th scope="row" className="border-b border-divider py-3 pr-3 text-left font-medium">
                    {m.hiv} · {m.hmed}
                  </th>
                  {[m.withA6, m.withoutA6].map((th, i) => (
                    <td key={i} className="border-b border-divider py-3 pr-3">
                      {th ? (
                        <button type="button" onClick={() => pick(th as DeathScope)} disabled={!d.scenarios[th]} className="press flex cursor-pointer items-center gap-2.5 disabled:cursor-default">
                          <b className="text-title3 font-semibold">{formatNumber(d.scenarios[th] ?? 0)}</b>
                          <Tag tone={d.scenarios[th] ? "warn" : "off"}>{th}</Tag>
                        </button>
                      ) : (
                        <span className="text-footnote text-muted">{i === 0 ? "—" : "Không cần đối soát"}</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <span className="text-footnote text-muted">Ngày tử vong đề xuất lấy theo Sổ A6, sau đó HMED, sau đó HIV INFO. Mọi đề xuất đều cần rà soát.</span>
          <A6Notes result={r} />
        </Card>
        <Card title="Việc cần làm theo trường hợp" className="min-[1180px]:col-span-5">
          <div className="flex flex-col">
            {(["TH1", "TH2", "TH3", "TH4", "TH5", "TH6"] as const).map((th) => (
              <button
                key={th}
                type="button"
                onClick={() => pick(th)}
                disabled={!d.scenarios[th]}
                className="press flex cursor-pointer items-start gap-3 border-t border-divider py-3 text-left first:border-t-0 disabled:cursor-default disabled:opacity-60"
              >
                <Tag tone={d.scenarios[th] ? "warn" : "off"}>{th}</Tag>
                <span className="flex-1 text-body">{r.scenarioActions[th]}</span>
                <b className="font-semibold">{formatNumber(d.scenarios[th] ?? 0)}</b>
              </button>
            ))}
          </div>
        </Card>
      </div>

      <DeathList cases={d.cases} scope={scope} onScope={onScope} />
      <span className="text-footnote text-muted">Tử vong theo Sổ A6 hoặc HMED không làm đổi mẫu số của chuỗi 95-95-95 (chỉ loại tử vong theo HIV INFO).</span>
      <LinkExports bridge={bridge} kinds={["deaths"]} params={exportParams} id="a6-export" />
    </>
  );
}

function A6Notes({ result }: { result: LinkResult }) {
  const d = result.deaths;
  const notes = [
    d.unmatchedA6 ? `${formatNumber(d.unmatchedA6)} dòng Sổ A6 chưa ghép được vào hồ sơ HIV INFO hoặc HMED (chỉ tính tổng).` : "",
    d.ambiguousA6 ? `${formatNumber(d.ambiguousA6)} dòng Sổ A6 khớp nhiều hồ sơ, cần xác minh.` : "",
    d.afterCutoffA6 ? `${formatNumber(d.afterCutoffA6)} dòng Sổ A6 có ngày tử vong sau ngày chốt ${formatDate(d.cutoffDate)}, không tính.` : "",
  ].filter(Boolean);
  return notes.length ? (
    <ul className="flex flex-col gap-1 text-footnote text-muted">
      {notes.map((n) => (
        <li key={n}>{n}</li>
      ))}
    </ul>
  ) : null;
}

function DeathList({ cases, scope, onScope }: { cases: DeathCase[]; scope: DeathScope; onScope: (s: DeathScope) => void }) {
  const rows = cases.filter((c) => deathMatches(c, scope));
  const options = DEATH_SCOPES.map((s) => ({ id: s.id, label: `${s.label} (${formatNumber(cases.filter((c) => deathMatches(c, s.id)).length)})` }));
  return (
    <section id="a6-list" className="scroll-mt-6">
      <Card
        title="Danh sách rà soát"
        aside={
          <PillMenu caption="Hiển thị" value={DEATH_SCOPES.find((s) => s.id === scope)!.label} set={scope !== ""} align="right" width={320}>
            {(close) => (
              <div className="max-h-[420px] overflow-y-auto p-3">
                <ChoiceList label="Hiển thị" options={options} value={scope} onPick={(id) => (onScope(id as DeathScope), close())} />
              </div>
            )}
          </PillMenu>
        }
      >
        <span className="text-footnote text-muted">
          {formatNumber(rows.length)} ca · {formatNumber(cases.filter(causeNeedsReview).length)} ca có nguyên nhân cần xem lại
        </span>
        {/* Khóa theo phạm vi: đổi phạm vi thì bảng hiện lại từ 50 dòng đầu. */}
        <RowsTable
          key={scope}
          rows={rows}
          rowKey={(c, i) => `${c.hivIdx}-${c.hmedIdx}-${c.a6Idx}-${i}`}
          columns={[
            { head: "TH", width: "6%", cell: (c) => (c.scenario ? <Tag tone="warn">{c.scenario}</Tag> : <span className="text-muted">–</span>) },
            { head: "Họ tên, mã hồ sơ", width: "17%", cell: (c) => <Person name={c.name} hivCode={c.hivCode} hmedCode={c.hmedCode} /> },
            { head: "Năm sinh", width: "6%", cell: (c) => c.demo?.birthYear ?? "–" },
            { head: "Tử vong A6", width: "10%", cell: (c) => <span className="whitespace-nowrap">{c.a6Date ? formatDate(c.a6Date) : "—"}</span> },
            { head: "Tử vong HMED", width: "11%", cell: (c) => (c.hmedStatus === "Tử vong" ? <span className="whitespace-nowrap">{formatDate(c.hmedDate || null)}</span> : c.hmedStatus || "—") },
            { head: "Tử vong HIV INFO", width: "11%", cell: (c) => (c.hivStatus === "Tử vong" ? <span className="whitespace-nowrap">{formatDate(c.hivDate || null)}</span> : c.hivStatus || "—") },
            {
              head: "Nguyên nhân",
              width: "14%",
              cell: (c) => (
                <span className="flex flex-col items-start gap-1">
                  <span>{causeText(c) || "—"}</span>
                  {causeNeedsReview(c) ? <Tag tone="alarm">Cần xem lại</Tag> : null}
                </span>
              ),
            },
            {
              head: "Hướng xử lý",
              width: "24%",
              cell: (c) => (
                <span className="flex flex-col gap-1">
                  <span>{c.action}</span>
                  {c.flags.length ? <span className="text-footnote text-muted">{c.flags.join(" · ")}</span> : null}
                </span>
              ),
            },
          ]}
        />
      </Card>
    </section>
  );
}
