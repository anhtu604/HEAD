// Màn Vấn đề (concept đã duyệt): cảnh báo Đỏ/Vàng của tab Vấn đề HEAD 1.0 theo Bộ lọc chung, kỳ và ngày chốt; PHCR theo
// xã/phường với biểu đồ A/B/C/X; tham số PHCR chỉnh được; ngưỡng của tuyến. Ở tuyến xã, tỉnh và Trung ương, "Xem hồ sơ" mở danh sách
// hồ sơ của cảnh báo. Bố cục (docs/concept/VanDeBoCuc.html, phương án A, 15/12/2026): cảnh báo trải đủ chiều rộng, rồi PHCR
// theo tỉnh, phần tham khảo (tham số PHCR, ngưỡng) xếp chung một hàng ở cuối để chiều cao màn chỉ tùy số cảnh báo.
import { useEffect, useRef, useState } from "react";
import type { Bridge } from "../../bridge";
import { ChoiceList, PillMenu } from "../../ui/PillMenu";
import { Button, Card, Dialog, Field, Segmented } from "../../ui/controls";
import type { AnalysisQuery } from "../../work/analysis";
import {
  checkText,
  draftErrors,
  draftOf,
  issueCount,
  issueGroups,
  issueHeading,
  paramsOf,
  phcrBars,
  phcrRows,
  placeName,
  plain,
  visibleIssues,
  type Issue,
  type IssuesResult,
  type LevelFilter,
  type PhcrCommune,
  type PhcrDraft,
} from "../../work/issues";
import { canListRecords } from "../../work/records";
import { formatNumber, type TierSelection } from "../../work/work";
import { RecordsPanel } from "./RecordsPanel";

type Props = { bridge: Bridge; tier: TierSelection; query: AnalysisQuery; onPhcrChanged?: () => void };

function useIssues(bridge: Bridge, query: AnalysisQuery, version: number) {
  const [result, setResult] = useState<IssuesResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    const mine = ++seq.current;
    const timer = window.setTimeout(() => {
      bridge
        .call<IssuesResult>("analysis.issues", query, { wait: "unbounded" })
        .then((r) => {
          if (mine !== seq.current) return;
          setResult(r);
          setError(null);
        })
        .catch((e: unknown) => {
          if (mine === seq.current) setError(e instanceof Error ? e.message : String(e));
        });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [bridge, query, version]);
  return { result, error };
}

/** "Tuyến Trung ương" → "tuyến Trung ương" (chỉ hạ chữ đầu); chưa chọn tuyến là ngưỡng mặc định của HEAD. */
const tierName = (label: string | null) => (label ? label[0]!.toLowerCase() + label.slice(1) : "HEAD (chưa chọn tuyến)");

const DOT = { red: "bg-alarm shadow-[0_0_0_4px_var(--color-alarm-wash)]", yellow: "bg-warn shadow-[0_0_0_4px_var(--color-warn-wash)]" };

function Dot({ level, small }: { level: "red" | "yellow"; small?: boolean }) {
  return <span aria-hidden className={`block flex-none rounded-full ${small ? "size-[7px] " + (level === "red" ? "bg-alarm" : "bg-warn") : "size-2.5 " + DOT[level]}`} />;
}

export function Issues({ bridge, tier, query, onPhcrChanged }: Props) {
  const [version, setVersion] = useState(0);
  const { result, error } = useIssues(bridge, query, version);
  const [level, setLevel] = useState<LevelFilter>("all");
  const [group, setGroup] = useState("");
  const [listed, setListed] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const canList = canListRecords(tier.id);

  if (error) {
    return (
      <div role="alert" className="rounded-card bg-alarm-wash px-6 py-5 text-body text-alarm">
        Không tính được cảnh báo: {error}
      </div>
    );
  }
  if (!result) {
    return (
      <div role="status" className="rounded-card bg-surface px-6 py-8 text-body text-muted shadow-[inset_0_0_0_1px_var(--color-divider)]">
        Đang tính cảnh báo…
      </div>
    );
  }

  const groups = issueGroups(result.issues);
  const thresholdOf = new Map(result.thresholds.map((t) => [t.code, t]));
  const shown = visibleIssues(result.issues, level, groups.includes(group) ? group : "");
  const periodText = result.period.label ? ` · kỳ ${result.period.label}` : "";

  return (
    <>
      <div className="-mt-1 flex flex-wrap items-center gap-3.5">
        <span className="flex flex-1 items-center gap-3.5 text-callout font-semibold">
          <span className="flex items-center gap-2">
            <Dot level="red" />
            {formatNumber(result.red)} đỏ
          </span>
          <span className="flex items-center gap-2">
            <Dot level="yellow" />
            {formatNumber(result.yellow)} vàng
          </span>
        </span>
        <Segmented<LevelFilter>
          label="Mức cảnh báo"
          value={level}
          onChange={setLevel}
          options={[
            { value: "all", label: "Tất cả" },
            { value: "red", label: "Đỏ" },
            { value: "yellow", label: "Vàng" },
          ]}
        />
        <PillMenu caption="Nhóm" value={group && groups.includes(group) ? group : "Tất cả"} set={group !== "" && groups.includes(group)} width={240} align="right">
          {(close) => (
            <ChoiceList
              label="Nhóm"
              value={groups.includes(group) ? group : ""}
              options={[{ id: "", label: "Tất cả" }, ...groups.map((g) => ({ id: g, label: g, hint: String(result.issues.filter((i) => i.group === g).length) }))]}
              onPick={(id) => {
                setGroup(id);
                close();
              }}
            />
          )}
        </PillMenu>
      </div>
      <span className="-mt-2 text-footnote text-muted">
        Theo Bộ lọc chung{periodText} · ngưỡng của {tierName(result.tierLabel)}. Mức đỏ, vàng là mức ưu
        tiên rà soát, không phải kết luận nguyên nhân.
      </span>
      <div className="grid grid-cols-12 items-start gap-[18px]">
        <section aria-label="Cảnh báo" className="col-span-12 flex min-w-0 flex-col rounded-card bg-surface px-6 py-2 shadow-[inset_0_0_0_1px_var(--color-divider)]">
          {shown.map((i) => (
            <IssueRow key={i.id} issue={i} result={result} threshold={thresholdOf.get(i.code)} onList={canList ? setListed : null} />
          ))}
          {shown.length === 0 && result.issues.length > 0 ? <p className="py-4 text-footnote text-muted">Không có cảnh báo theo mức hoặc nhóm đang chọn.</p> : null}
          {result.quiet.length > 0 ? (
            <div className="flex items-start gap-4 py-4">
              <span aria-hidden className="mt-1.5 block size-2.5 flex-none rounded-full bg-ok" />
              <span className="flex flex-1 flex-col gap-1 text-footnote text-muted">
                <span>Không có cảnh báo: {result.quiet.map((q) => q.label).join(", ")}.</span>
                {result.quiet
                  .filter((q) => q.note)
                  .map((q) => (
                    <span key={q.code}>
                      {q.label}: {q.note}
                    </span>
                  ))}
              </span>
            </div>
          ) : null}
        </section>
        {result.phcr.byProvince && result.phcr.provinces.length > 0 ? (
          <ProvinceSummary result={result} />
        ) : (
          <CommunePhcrSummary result={result} onList={canList ? setListed : null} />
        )}
        <PhcrCard result={result} onEdit={() => setEditing(true)} />
        <ThresholdCard result={result} />
      </div>
      {editing ? (
        <PhcrDialog
          bridge={bridge}
          result={result}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setVersion((v) => v + 1);
            onPhcrChanged?.();
          }}
        />
      ) : null}
      {listed ? <RecordsPanel bridge={bridge} query={query} cutoff={result.cutoff} item={listed} onItem={setListed} onClose={() => setListed(null)} /> : null}
    </>
  );
}

type Threshold = IssuesResult["thresholds"][number];

function IssueRow({ issue, result, threshold, onList }: { issue: Issue; result: IssuesResult; threshold: Threshold | undefined; onList: ((id: string) => void) | null }) {
  const [open, setOpen] = useState(false);
  const { title, caption } = issueHeading(issue);
  const check = checkText(issue);
  return (
    <div className="flex gap-4 border-b border-divider py-[18px]">
      <span className="pt-1.5">
        <Dot level={issue.level} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <span className="text-headline font-semibold">{title}</span>
          <span className="text-footnote text-muted">{caption}</span>
          <span className="sr-only">{issue.level === "red" ? "Mức đỏ" : "Mức vàng"}</span>
        </span>
        <span className="text-body leading-relaxed">{issue.problem}</span>
        {issue.phcr && result.phcr.hasBaseline ? <PhcrChart issue={issue} result={result} /> : null}
        {threshold ? (
          <span className="flex flex-wrap gap-x-4 gap-y-0.5 text-footnote text-muted">
            <span className="flex items-center gap-1.5">
              <Dot level="yellow" small />
              Vàng: {threshold.yellow}
            </span>
            <span className="flex items-center gap-1.5">
              <Dot level="red" small />
              Đỏ: {threshold.red}
            </span>
          </span>
        ) : null}
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="press min-h-6 self-start cursor-pointer text-footnote font-semibold text-brand hover:text-accent"
        >
          {open ? "Ẩn gợi ý rà soát" : "Gợi ý rà soát"}
        </button>
        {open ? (
          <dl className="fade-in flex flex-col gap-2.5 rounded-[12px] bg-surface-2 px-4 py-3 text-footnote">
            {issue.where ? <Hint term="Tập trung ở đâu" text={issue.where} /> : null}
            {check ? <Hint term="Kiểm tra trước khi kết luận" text={check} /> : null}
            <Hint term="Câu hỏi cần tìm hiểu" text={issue.question} />
            <Hint term="Đối chiếu với" text={issue.source} />
          </dl>
        ) : null}
      </div>
      <span className="flex flex-none flex-col items-end gap-1.5">
        <b className="text-headline font-semibold">{issueCount(issue)}</b>
        {onList && issue.list ? (
          <button type="button" onClick={() => onList(issue.list!)} className="press min-h-6 cursor-pointer text-footnote font-semibold text-brand hover:text-accent">
            Xem hồ sơ ›
          </button>
        ) : null}
      </span>
    </div>
  );
}

function Hint({ term, text }: { term: string; text: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="font-semibold text-muted">{term}</dt>
      <dd className="leading-relaxed text-ink">{text}</dd>
    </div>
  );
}

/** Ca mới của bốn chu kỳ 12 tháng: nền A, B, C và 12 tháng gần nhất X, cùng hai ngưỡng của tiêu chí chính. */
function PhcrChart({ issue, result }: { issue: Issue; result: IssuesResult }) {
  const c = issue.phcr!;
  const { bars, threshold, meanPlusK, max } = phcrBars(c, result.phcr.windows);
  const H = 92;
  const top = 18;
  const y = (v: number) => top + H - (v / max) * H;
  const k = plain(result.phcr.params.minExcess);
  return (
    <div className="flex flex-wrap items-end gap-4 pt-2.5 pb-0.5">
      <svg
        viewBox="0 0 300 134"
        className="h-auto w-[300px] max-w-full"
        role="img"
        aria-label={`Ca mới theo chu kỳ 12 tháng: ${bars.map((b) => `${b.key} ${b.range}: ${b.value}`).join("; ")}. Ngưỡng TB + 2 SD ${plain(threshold)}, TB + ${k} là ${plain(meanPlusK)}.`}
      >
        {bars.map((b, n) => {
          const x = 18 + n * 70;
          const h = Math.max((b.value / max) * H, 1.5);
          return (
            <g key={b.key}>
              <rect x={x} y={top + H - h} width={44} height={h} rx={4} fill={b.current ? (c.primary ? "var(--color-alarm)" : "var(--color-brand)") : "var(--color-brand-soft)"} />
              <text x={x + 22} y={top + H - h - 4} textAnchor="middle" className="fill-ink text-[11px] font-semibold">
                {b.value}
              </text>
              <text x={x + 22} y={top + H + 15} textAnchor="middle" className="fill-muted text-[11px] font-semibold">
                {b.key}
              </text>
            </g>
          );
        })}
        <line x1={4} x2={296} y1={y(threshold)} y2={y(threshold)} stroke="var(--color-alarm)" strokeWidth={1.5} strokeDasharray="4 3" />
        <line x1={4} x2={296} y1={y(meanPlusK)} y2={y(meanPlusK)} stroke="var(--color-muted)" strokeWidth={1.2} strokeDasharray="2 3" />
      </svg>
      <span className="flex flex-col gap-1 text-footnote text-muted">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="w-3.5 border-t-[1.5px] border-dashed border-alarm" />
          TB + 2 SD = {plain(Number(threshold.toFixed(2)))} ca
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="w-3.5 border-t-[1.5px] border-dotted border-muted" />
          TB + {k} = {plain(Number(meanPlusK.toFixed(2)))} ca
        </span>
        <span>
          Mỗi cột 12 tháng · A từ {result.phcr.windows.a[0]}
        </span>
      </span>
    </div>
  );
}

function PhcrCard({ result, onEdit }: { result: IssuesResult; onEdit: () => void }) {
  const p = result.phcr;
  const rows = phcrRows(result);
  return (
    <Card
      className="col-span-12 xl:col-span-5"
      title="Tham số PHCR"
      aside={
        <Button kind="secondary" onClick={onEdit} className="min-h-8">
          Chỉnh
        </Button>
      }
    >
      <span className="self-start rounded-pill bg-warn-wash px-2.5 py-1 text-caption font-semibold text-warn">Theo dự thảo HD PHCR 01/12/2026, chưa ban hành</span>
      <div>
        {rows.map((r) => (
          <div key={r.k} className="flex gap-3 border-b border-divider py-2.5 text-body last:border-b-0">
            <span className="flex-1 font-medium text-muted">{r.k}</span>
            <b className="text-right font-semibold">{r.v}</b>
          </div>
        ))}
      </div>
      <span className="text-footnote text-muted">
        {formatNumber(p.communes)} xã/phường có ca · {formatNumber(p.red)} đỏ · {formatNumber(p.yellow)} vàng
        {p.baselineNote ? `. ${p.baselineNote}.` : "."}
      </span>
    </Card>
  );
}

/** Ngưỡng của tuyến: một dòng mỗi cảnh báo (tên, vàng, đỏ). */
function ThresholdCard({ result }: { result: IssuesResult }) {
  const cell = "border-b border-divider px-2 py-2.5 align-top";
  return (
    <Card className="col-span-12 xl:col-span-7" title={`Ngưỡng của ${tierName(result.tierLabel)}`}>
      <table className="w-full text-body">
        <thead>
          <tr className="text-left text-footnote text-muted">
            <th className={`${cell} font-semibold`}>Cảnh báo</th>
            <th className={`${cell} font-semibold`}>
              <span className="flex items-center gap-1.5">
                <Dot level="yellow" small />
                Vàng
              </span>
            </th>
            <th className={`${cell} font-semibold`}>
              <span className="flex items-center gap-1.5">
                <Dot level="red" small />
                Đỏ
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {result.thresholds.map((t) => (
            <tr key={t.code} className="[&:last-child>td]:border-b-0">
              <td className={`${cell} font-semibold`}>{t.label}</td>
              <td className={`${cell} text-footnote text-muted`}>{t.yellow}</td>
              <td className={`${cell} text-footnote text-muted`}>{t.red}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/** Tóm tắt PHCR theo tỉnh ở tuyến Viện và Trung ương (như bảng tóm tắt của HEAD 1.0). */
function ProvinceSummary({ result }: { result: IssuesResult }) {
  const cell = "border-b border-divider px-2 py-2.5";
  return (
    <Card className="col-span-12" title="PHCR theo tỉnh">
      <div className="overflow-x-auto">
        <table className="w-full text-body">
          <thead>
            <tr className="text-left text-footnote text-muted">
              <th className={`${cell} font-semibold`}>Tỉnh</th>
              <th className={`${cell} text-right font-semibold`}>Xã/phường có ca</th>
              <th className={`${cell} text-right font-semibold`}>Đỏ</th>
              <th className={`${cell} text-right font-semibold`}>Vàng</th>
              <th className={`${cell} text-right font-semibold`}>Ngưỡng tháng</th>
            </tr>
          </thead>
          <tbody>
            {result.phcr.provinces.map((r) => (
              <tr key={r.province}>
                <td className={cell}>{r.province}</td>
                <td className={`${cell} text-right tabular-nums`}>{formatNumber(r.communes)}</td>
                <td className={`${cell} text-right tabular-nums`}>{formatNumber(r.red)}</td>
                <td className={`${cell} text-right tabular-nums`}>{formatNumber(r.yellow)}</td>
                <td className={`${cell} text-right tabular-nums`}>{r.minMonthly === null ? "Không dùng" : `≥ ${plain(r.minMonthly)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** Bảng tóm tắt PHCR theo xã/phường vượt ngưỡng (cho tuyến 1 tỉnh / tuyến xã khi không hiện bảng theo tỉnh). */
function CommunePhcrSummary({ result, onList }: { result: IssuesResult; onList: ((id: string) => void) | null }) {
  const cell = "border-b border-divider px-2 py-2.5";
  const p = result.phcr;
  const alerted = result.issues.filter((i): i is Issue & { phcr: PhcrCommune } => i.code === "PHCR_XA" && Boolean(i.phcr));
  return (
    <Card className="col-span-12" title="PHCR theo xã, phường">
      <span className="-mt-2 text-footnote text-muted">
        Tháng T: {p.monthLabel} · {p.sdLabel} · {formatNumber(p.communes)} xã/phường có ca · {formatNumber(p.red)} đỏ · {formatNumber(p.yellow)} vàng
        {p.baselineNote ? ` · ${p.baselineNote}` : ""}
      </span>
      {alerted.length === 0 ? (
        <span className="text-body text-muted">Không có xã/phường vượt ngưỡng PHCR.</span>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-body">
            <thead>
              <tr className="text-left text-footnote text-muted">
                <th className={`${cell} font-semibold`}>Xã/phường</th>
                <th className={`${cell} font-semibold`}>Mức</th>
                <th className={`${cell} text-right font-semibold`}>A / B / C</th>
                <th className={`${cell} text-right font-semibold`}>TB (μ) · SD</th>
                <th className={`${cell} text-right font-semibold`}>Ngưỡng (TB+2SD)</th>
                <th className={`${cell} text-right font-semibold`}>X (12T)</th>
                <th className={`${cell} text-right font-semibold`}>Tháng T</th>
                <th className={`${cell} font-semibold`}>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {alerted.map((item) => {
                const c = item.phcr;
                return (
                  <tr key={item.id} className="[&:last-child>td]:border-b-0">
                    <td className={cell}>
                      <span className="flex items-center gap-2">
                        <span className="font-semibold">{placeName(c.commune)}</span>
                        {onList && item.list ? (
                          <button
                            type="button"
                            onClick={() => onList(item.list!)}
                            className="press min-h-6 cursor-pointer text-footnote font-semibold text-brand hover:text-accent"
                          >
                            Xem hồ sơ ›
                          </button>
                        ) : null}
                      </span>
                    </td>
                    <td className={cell}>
                      <span className={`inline-flex items-center gap-1.5 font-semibold ${item.level === "red" ? "text-alarm" : "text-warn"}`}>
                        <Dot level={item.level} small />
                        {item.level === "red" ? "Đỏ" : "Vàng"}
                      </span>
                    </td>
                    <td className={`${cell} text-right tabular-nums text-muted`}>
                      {formatNumber(c.a)} / {formatNumber(c.b)} / {formatNumber(c.c)}
                    </td>
                    <td className={`${cell} text-right tabular-nums`}>
                      {plain(Number(c.mean.toFixed(2)))} · {plain(Number(c.sd.toFixed(2)))}
                    </td>
                    <td className={`${cell} text-right tabular-nums`}>{plain(Number(c.threshold.toFixed(2)))}</td>
                    <td className={`${cell} text-right font-semibold tabular-nums`}>{formatNumber(c.x)}</td>
                    <td className={`${cell} text-right tabular-nums`}>
                      {formatNumber(c.monthT)}
                      {c.minMonthly !== null ? <span className="text-footnote text-muted"> (≥{plain(c.minMonthly)})</span> : null}
                    </td>
                    <td className={`${cell} text-footnote text-muted`}>{c.criteria}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <span className="text-footnote text-muted">{p.disclaimer}</span>
    </Card>
  );
}

function PhcrDialog({ bridge, result, onClose, onSaved }: { bridge: Bridge; result: IssuesResult; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState<PhcrDraft>(() => draftOf(result));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const errors = draftErrors(draft);
  const ok = Object.keys(errors).length === 0;
  const set = (change: Partial<PhcrDraft>) => setDraft((d) => ({ ...d, ...change }));

  function save(reset: boolean) {
    setBusy(true);
    setFailed(null);
    const params = reset ? {} : paramsOf(draft, result.phcr.params.minMonthlyByProvince);
    bridge
      .call("analysis.phcrSet", params)
      .then(onSaved)
      .catch((e: unknown) => {
        setFailed(e instanceof Error ? e.message : String(e));
        setBusy(false);
      });
  }

  return (
    <Dialog title="Tham số PHCR" onClose={busy ? undefined : onClose} width={520}>
      <p className="text-footnote text-muted">{result.phcr.suggestionLabel}. Đỏ khi tổng ca mới 12 tháng gần nhất (X) vượt cả TB + 2 SD và TB + k của ba chu kỳ nền A, B, C.</p>
      <Field label="k (số ca vượt trung bình tối thiểu)" inputMode="decimal" value={draft.k} error={errors.k ?? null} onChange={(e) => set({ k: e.target.value })} />
      <div className="flex flex-col gap-1.5">
        <span className="text-footnote text-muted">Độ lệch chuẩn</span>
        <Segmented<"sample" | "population">
          label="Độ lệch chuẩn"
          value={draft.sdMode}
          onChange={(v) => set({ sdMode: v })}
          options={[
            { value: "sample", label: "Mẫu (n − 1)" },
            { value: "population", label: "Tổng thể (n)" },
          ]}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-footnote text-muted">Tháng đánh giá T</span>
        <Segmented<"cutoff" | "pick">
          label="Tháng đánh giá T"
          value={draft.byCutoff ? "cutoff" : "pick"}
          onChange={(v) => set(v === "cutoff" ? { byCutoff: true } : { byCutoff: false, month: draft.month || result.phcr.monthLabel })}
          options={[
            { value: "cutoff", label: "Theo ngày chốt" },
            { value: "pick", label: "Chọn tháng" },
          ]}
        />
        {draft.byCutoff ? (
          <span className="text-footnote text-muted">Tháng của ngày chốt nếu là ngày cuối tháng, ngược lại tháng trước đó.</span>
        ) : (
          <Field label="Tháng (MM/YYYY)" placeholder={result.phcr.monthLabel} value={draft.month} error={errors.month ?? null} onChange={(e) => set({ month: e.target.value })} />
        )}
      </div>
      {result.phcr.provinces.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-footnote text-muted">Ngưỡng ca tháng T theo tỉnh (Vàng). Để trống: dùng gợi ý của dự thảo; nhập 0: không dùng ngưỡng tháng.</span>
          <div className="flex max-h-[260px] flex-col overflow-y-auto">
            {result.phcr.provinces.map((x) => (
              <label key={x.key} className="flex items-center gap-3 border-b border-divider py-2 last:border-b-0">
                <span className="flex flex-1 flex-col">
                  <span className="text-body">{x.province}</span>
                  <span className="text-footnote text-muted">Gợi ý: {x.suggested === null ? "không có" : `${x.suggested} ca`}</span>
                </span>
                <input
                  inputMode="decimal"
                  aria-label={`Ngưỡng ca tháng T của ${x.province}`}
                  aria-invalid={errors[x.key] ? true : undefined}
                  placeholder={x.suggested === null ? "—" : String(x.suggested)}
                  value={draft.provinces[x.key] ?? ""}
                  onChange={(e) => set({ provinces: { ...draft.provinces, [x.key]: e.target.value } })}
                  className={`min-h-10 w-20 rounded-[10px] bg-surface px-3 text-right text-body outline-none focus:shadow-[inset_0_0_0_2px_var(--color-brand)] ${
                    errors[x.key] ? "shadow-[inset_0_0_0_2px_var(--color-alarm)]" : "shadow-[inset_0_0_0_1px_var(--color-edge)]"
                  }`}
                />
              </label>
            ))}
          </div>
        </div>
      ) : null}
      {failed ? (
        <span role="alert" className="text-footnote text-alarm">
          Không lưu được: {failed}
        </span>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button kind="link" disabled={busy} onClick={() => save(true)}>
          Về mặc định
        </Button>
        <span className="flex-1" />
        <Button kind="secondary" disabled={busy} onClick={onClose}>
          Hủy
        </Button>
        <Button kind="compact" busy={busy} disabled={!ok} onClick={() => save(false)}>
          Lưu
        </Button>
      </div>
    </Dialog>
  );
}
