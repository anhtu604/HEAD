// Khung chính sau khi mở khóa và chọn tuyến (concept 4–14): thanh điều hướng trái chia nhóm, vùng nội dung bên phải.
// Tình hình dịch, Chất lượng và Vấn đề dùng chung một truy vấn phân tích (bộ lọc, kỳ, ngày chốt); các màn chưa dựng hiện trạng thái trống.
import { useState, type ReactNode } from "react";
import type { Bridge } from "../bridge";
import type { HostInfo } from "../host";
import { initials, type SessionStatus, type Theme } from "../session/session";
import { Avatar } from "../ui/controls";
import { Mark, NavIcon, type IconName } from "../ui/icons";
import { formatBytes, tierBadge, type DataList, type TierId, type TierSelection } from "../work/work";
import { Epidemic } from "../screens/analysis/Epidemic";
import { Hmed, HmedCutoffPill, HmedFilterBar } from "../screens/analysis/Hmed";
import { A6, a6SourceLine } from "../screens/analysis/A6";
import { Link, LinkCutoffPill, LocalProvincePill, jumpTo } from "../screens/analysis/Link";
import { CutoffPill, FilterBar } from "../screens/analysis/FilterBar";
import { Issues } from "../screens/analysis/Issues";
import { Reports } from "../screens/analysis/Reports";
import { Quality } from "../screens/analysis/Quality";
import { headerLine, type AnalysisResult } from "../work/analysis";
import { useAnalysis } from "../work/useAnalysis";
import { hmedSourceLine } from "../work/hmed";
import { useHmed } from "../work/useHmed";
import { linkSourceLine, type DeathScope, type PriorityTarget } from "../work/link";
import { useCascade, useLink } from "../work/useLink";
import { DEFAULT_MAP_CHOICE, type MapChoice } from "../work/mapPicture";
import { Settings } from "./Settings";
import { Sources } from "./Sources";

export type ScreenId = "epi" | "quality" | "issues" | "reports" | "tt05" | "link" | "hmed" | "a6" | "sources" | "settings";
type NavItem = { id: ScreenId; name: string; icon: IconName; tiers?: TierId[] };

const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: "Theo dõi",
    items: [
      { id: "epi", name: "Tình hình dịch", icon: "chart" },
      { id: "quality", name: "Chất lượng dữ liệu", icon: "check" },
      { id: "issues", name: "Vấn đề", icon: "flag" },
    ],
  },
  {
    label: "Báo cáo",
    items: [
      { id: "reports", name: "Báo cáo", icon: "doc" },
      { id: "tt05", name: "Thông tư 05", icon: "law", tiers: ["TINH", "VIEN", "TW"] },
    ],
  },
  {
    label: "Đối chiếu",
    items: [
      { id: "link", name: "Ghép nối HMED", icon: "link", tiers: ["XA", "TINH"] },
      { id: "hmed", name: "Phân tích HMED", icon: "pill" },
      { id: "a6", name: "Tử vong A6", icon: "book", tiers: ["XA"] },
    ],
  },
  {
    label: "Máy này",
    items: [
      { id: "sources", name: "Nguồn dữ liệu", icon: "db" },
      { id: "settings", name: "Cài đặt", icon: "gear" },
    ],
  },
];

/** Mục điều hướng theo tuyến (TierPolicy); chưa chọn tuyến thì ẩn các mục chỉ dành cho một số tuyến. */
export function navFor(tier: TierId | null) {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.tiers || (tier !== null && i.tiers.includes(tier))) })).filter((g) => g.items.length > 0);
}

type Props = {
  bridge: Bridge;
  status: SessionStatus;
  host: HostInfo | null;
  theme: Theme;
  onTheme: (t: Theme) => void;
  onStatusChanged: () => void;
  tier: TierSelection;
  data: DataList;
  onDataChanged: () => void;
  onChangeTier: () => void;
};

export function AppShell({ bridge, status, host, theme, onTheme, onStatusChanged, tier, data, onDataChanged, onChangeTier }: Props) {
  const [chosen, setChosen] = useState<ScreenId>("epi");
  const nav = navFor(tier.id);
  const items = nav.flatMap((g) => g.items);
  // Đổi sang tuyến không có màn đang mở (ví dụ TT05 ở tuyến xã) thì về Tình hình dịch.
  const current = items.find((i) => i.id === chosen) ?? items[0]!;
  const screen = current.id;
  const badge = tierBadge(tier);
  const activeId = data.datasets.find((d) => d.kind === "hivinfo" && d.active)?.id ?? null;
  const analysis = useAnalysis(bridge, activeId);
  // Tập tệp HMED đang dùng: đổi tệp thì phân tích lại từ đầu. Chỉ chạy khi đang mở màn Phân tích HMED.
  const hmedFiles = data.datasets
    .filter((d) => d.kind === "hmed" && d.active)
    .map((d) => d.id)
    .sort((a, b) => a - b)
    .join(",");
  const hmed = useHmed(bridge, hmedFiles, screen === "hmed");
  // Ghép nối và Tử vong A6 dùng chung một lần ghép: đổi tệp HIV INFO, HMED, Sổ A6 hoặc tuyến thì ghép lại từ đầu. Ngày chốt
  // của HIV INFO là ngày chốt đang chọn ở các màn phân tích (như HEAD 1.0).
  const a6List = data.datasets.filter((d) => d.kind === "a6" && d.active);
  const linkScreen = screen === "link" || screen === "a6";
  const linkKey = [activeId, hmedFiles, a6List.map((d) => d.id).sort((a, b) => a - b).join(","), tier.id, tier.areaLabel].join("|");
  const dataCutoff = analysis.query.cutoff ?? "";
  const link = useLink(bridge, linkKey, linkScreen && activeId !== null, dataCutoff);
  const cascade = useCascade(bridge, screen === "link" ? link.result : null, link.query, dataCutoff);
  // Xuất tệp và danh sách theo trang dùng tham số của lần ghép đang xem (không ghép lại khi vừa đổi ngày chốt).
  const linkExport = link.rows?.params ?? { cutoff: link.query.cutoff ?? "", localProvince: link.query.localProvince, dataCutoff };
  const [deathScope, setDeathScope] = useState<DeathScope>("");
  const openTarget = (t: PriorityTarget) => {
    if (t.screen === "a6") {
      setDeathScope(t.deathScope ?? "");
      setChosen("a6");
      // Màn mới dựng xong mới cuộn tới danh sách được.
      window.setTimeout(() => jumpTo(t.section), 120);
      return;
    }
    jumpTo(t.section);
  };
  const analytic = screen === "epi" || screen === "quality" || screen === "issues" || screen === "reports";
  const result = analysis.result;
  // Chỉ số đang chọn của hai bản đồ: giữ khi chuyển màn để ảnh bản đồ của tệp xuất (màn Báo cáo) vẽ đúng chỉ số đang xem.
  const [mapChoice, setMapChoice] = useState<MapChoice>(DEFAULT_MAP_CHOICE);

  return (
    <div className="flex min-h-screen bg-canvas">
      <aside className="sticky top-0 flex h-screen w-[248px] flex-none flex-col gap-0.5 overflow-y-auto bg-rail px-3.5 py-[22px] text-on-rail">
        <div className="flex items-center gap-2.5 px-2.5 pt-1 pb-[18px]">
          <Mark size={32} />
          <span className="text-title3 font-semibold">HEAD</span>
        </div>
        <button
          type="button"
          onClick={onChangeTier}
          aria-label={`Tuyến công tác: ${badge.title}${badge.sub ? ", " + badge.sub : ""}. Đổi tuyến`}
          className="press mx-0.5 mb-2.5 flex cursor-pointer flex-col gap-0.5 rounded-[12px] bg-on-rail-wash px-3 py-2.5 text-left hover:shadow-[inset_0_0_0_1px_var(--color-on-rail-dim)]"
        >
          <span className="text-caption text-on-rail-dim">{badge.title}</span>
          <span className="text-callout font-semibold">{badge.sub || badge.title}</span>
        </button>
        <nav aria-label="Màn hình" className="flex flex-col gap-0.5">
          {nav.map((g) => (
            <div key={g.label} className="flex flex-col gap-0.5">
              <div className="px-3 pt-3.5 pb-1 text-caption text-on-rail-dim">{g.label}</div>
              {g.items.map((it) => {
                const on = it.id === screen;
                return (
                  <button
                    key={it.id}
                    type="button"
                    aria-current={on ? "page" : undefined}
                    onClick={() => setChosen(it.id)}
                    className={`press flex min-h-10 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-callout hover:bg-on-rail-wash ${on ? "bg-on-rail-wash font-semibold text-on-rail" : "text-on-rail-dim"}`}
                  >
                    <NavIcon name={it.icon} />
                    <span className="flex-1 text-left">{it.name}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="min-h-6 flex-1" />
        <div className="flex items-center gap-2.5 border-t border-on-rail-wash px-2.5 pt-3">
          <Avatar text={initials(status.userName)} inverse />
          <span className="flex-1 truncate text-body font-medium">{status.userName}</span>
          <button
            type="button"
            onClick={() => void bridge.call("session.lock").catch(() => {})}
            aria-label="Khóa ngay"
            className="press grid size-9 cursor-pointer place-items-center rounded-pill text-on-rail-dim hover:bg-on-rail-wash hover:text-on-rail"
          >
            <NavIcon name="lock" size={16} />
          </button>
        </div>
      </aside>
      <main key={screen} className="fade-in flex min-w-0 flex-1 flex-col gap-[22px] px-9 pt-[26px] pb-12">
        <header className="flex flex-wrap items-center gap-3.5">
          <h1 className="flex-1 text-title1 font-semibold">{current.name}</h1>
          {screen === "sources" ? (
            <span className="flex items-center gap-2 text-footnote text-muted">
              <NavIcon name="shield" size={15} />
              Lưu mã hóa trên máy · {formatBytes(data.storageBytes)}
            </span>
          ) : null}
          {(analytic && analysis.busy) || (screen === "hmed" && hmed.busy) || (linkScreen && link.busy) ? (
            <span role="status" className="text-footnote text-muted">
              Đang tính…
            </span>
          ) : null}
          {screen === "epi" && result ? (
            <span className="flex items-center gap-2 text-footnote text-muted">
              <span aria-hidden className="size-2 rounded-pill bg-ok" />
              {headerLine(result)}
            </span>
          ) : null}
          {(screen === "quality" || screen === "issues" || screen === "reports") && result ? <CutoffPill result={result} query={analysis.query} update={analysis.update} /> : null}
          {screen === "hmed" && hmed.result ? (
            <>
              <span className="flex items-center gap-2 text-footnote text-muted">
                <span aria-hidden className="size-2 rounded-pill bg-ok" />
                {hmedSourceLine(hmed.result)}
              </span>
              <HmedCutoffPill result={hmed.result} query={hmed.query} update={hmed.update} />
            </>
          ) : null}
          {linkScreen && link.result ? (
            <>
              <span className="flex items-center gap-2 text-footnote text-muted">
                <span aria-hidden className="size-2 rounded-pill bg-ok" />
                {screen === "a6" ? a6SourceLine(a6List) : linkSourceLine(link.result, tier.id === "XA")}
              </span>
              {screen === "link" ? <LocalProvincePill result={link.result} query={link.query} update={link.update} /> : null}
              <LinkCutoffPill result={link.result} query={link.query} update={link.update} />
            </>
          ) : null}
        </header>
        {screen === "hmed" && hmed.result ? <HmedFilterBar result={hmed.result} query={hmed.query} update={hmed.update} /> : null}
        {analytic && result ? (
          <FilterBar result={result} query={analysis.query} update={analysis.update} withPeriod={screen !== "quality"} />
        ) : null}
        {screen === "settings" ? (
          <Settings
            bridge={bridge}
            status={status}
            host={host}
            theme={theme}
            onTheme={onTheme}
            onStatusChanged={onStatusChanged}
            tier={tier}
            onChangeTier={onChangeTier}
          />
        ) : screen === "sources" ? (
          <Sources bridge={bridge} tier={tier.id} data={data} onDataChanged={onDataChanged} />
        ) : screen === "hmed" ? (
          hmedFiles === "" ? (
            <NoHmed onSources={() => setChosen("sources")} />
          ) : hmed.error ? (
            <div role="alert" className="flex items-center gap-3 rounded-card bg-alarm-wash px-6 py-5 text-body text-alarm">
              <span className="flex-1">Không phân tích được tệp HMED: {hmed.error}</span>
              <button type="button" onClick={() => hmed.update({})} className="press cursor-pointer font-semibold text-brand">
                Thử lại
              </button>
            </div>
          ) : hmed.result ? (
            <Hmed bridge={bridge} result={hmed.result} query={hmed.query} update={hmed.update} />
          ) : (
            <div className="flex flex-col gap-2 rounded-card bg-surface px-6 py-8 shadow-[inset_0_0_0_1px_var(--color-divider)]">
              <span className="text-headline font-semibold">Đang gộp các tệp HMED</span>
              <span className="text-body text-muted">Lần đầu mở sau khi mở khóa hoặc đổi tệp, HEAD gộp lại các tệp và nối ca chuyển cơ sở.</span>
            </div>
          )
        ) : linkScreen ? (
          link.error ? (
            link.error.code === "link.noSource" ? (
              <NoLinkSource xa={tier.id === "XA"} onSources={() => setChosen("sources")} />
            ) : (
              <div role="alert" className="flex items-center gap-3 rounded-card bg-alarm-wash px-6 py-5 text-body text-alarm">
                <span className="flex-1">Không ghép được: {link.error.message}</span>
                <button type="button" onClick={link.retry} className="press cursor-pointer font-semibold text-brand">
                  Thử lại
                </button>
              </div>
            )
          ) : link.result && link.rows ? (
            screen === "a6" ? (
              <A6 bridge={bridge} exportParams={linkExport} rows={link.rows} result={link.result} a6Files={a6List.length} scope={deathScope} onScope={setDeathScope} onSources={() => setChosen("sources")} />
            ) : (
              <Link bridge={bridge} exportParams={linkExport} rows={link.rows} result={link.result} cascade={cascade} onOpen={openTarget} onSources={() => setChosen("sources")} />
            )
          ) : (
            <div className="flex flex-col gap-2 rounded-card bg-surface px-6 py-8 shadow-[inset_0_0_0_1px_var(--color-divider)]">
              <span className="text-headline font-semibold">Đang ghép HIV INFO với HMED{tier.id === "XA" ? " và Sổ A6" : ""}</span>
              <span className="text-body text-muted">Lần đầu mở sau khi mở khóa hoặc đổi tệp, HEAD đọc lại các tệp rồi ghép; tệp lớn có thể mất vài chục giây.</span>
            </div>
          )
        ) : analytic ? (
          <AnalysisBody
            error={analysis.error}
            result={result}
            areaLabel={tier.areaLabel}
            onRetry={() => analysis.update({})}
          >
            {result ? (
              screen === "epi" ? (
                <Epidemic
                  bridge={bridge}
                  result={result}
                  tier={tier}
                  query={analysis.query}
                  update={analysis.update}
                  metric={mapChoice.epi}
                  onMetric={(epi) => setMapChoice((c) => ({ ...c, epi }))}
                />
              ) : screen === "issues" ? (
                <Issues bridge={bridge} tier={tier} query={analysis.query} />
              ) : screen === "reports" ? (
                <Reports bridge={bridge} result={result} query={analysis.query} mapChoice={mapChoice} />
              ) : (
                <Quality
                  bridge={bridge}
                  result={result}
                  tier={tier}
                  query={analysis.query}
                  update={analysis.update}
                  mapField={mapChoice.quality}
                  onMapField={(quality) => setMapChoice((c) => ({ ...c, quality }))}
                />
              )
            ) : null}
          </AnalysisBody>
        ) : (
          <Empty />
        )}
      </main>
    </div>
  );
}

function AnalysisBody({ error, result, areaLabel, onRetry, children }: {
  error: string | null;
  result: AnalysisResult | null;
  areaLabel: string;
  onRetry: () => void;
  children: ReactNode;
}) {
  if (error) {
    return (
      <div role="alert" className="flex items-center gap-3 rounded-card bg-alarm-wash px-6 py-5 text-body text-alarm">
        <span className="flex-1">Không phân tích được tệp: {error}</span>
        <button type="button" onClick={onRetry} className="press cursor-pointer font-semibold text-brand">
          Thử lại
        </button>
      </div>
    );
  }
  if (!result) {
    return (
      <div className="flex flex-col gap-2 rounded-card bg-surface px-6 py-8 shadow-[inset_0_0_0_1px_var(--color-divider)]">
        <span className="text-headline font-semibold">Đang đọc tệp HIV INFO</span>
        <span className="text-body text-muted">Lần đầu mở sau khi mở khóa, HEAD đọc lại và gộp trùng toàn bộ tệp; tệp lớn có thể mất vài chục giây.</span>
      </div>
    );
  }
  if (result.inScope === 0) {
    return (
      <div className="flex flex-col gap-2 rounded-card bg-surface px-6 py-8 shadow-[inset_0_0_0_1px_var(--color-divider)]">
        <span className="text-headline font-semibold">Tệp không có hồ sơ thuộc {areaLabel}</span>
        <span className="text-body text-muted">Kiểm tra lại tuyến công tác hoặc chọn tệp HIV INFO của địa bàn này ở mục Nguồn dữ liệu.</span>
      </div>
    );
  }
  return <>{children}</>;
}

function NoHmed({ onSources }: { onSources: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-card bg-surface px-6 py-8 shadow-[inset_0_0_0_1px_var(--color-divider)]">
      <span className="text-headline font-semibold">Chưa có tệp HMED</span>
      <span className="text-body text-muted">Nạp một hoặc nhiều tệp xuất từ HMED ở mục Nguồn dữ liệu; các tệp được gộp và nối ca chuyển cơ sở.</span>
      <button type="button" onClick={onSources} className="press cursor-pointer text-body font-semibold text-brand hover:text-accent">
        Mở Nguồn dữ liệu ›
      </button>
    </div>
  );
}

function NoLinkSource({ xa, onSources }: { xa: boolean; onSources: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-card bg-surface px-6 py-8 shadow-[inset_0_0_0_1px_var(--color-divider)]">
      <span className="text-headline font-semibold">{xa ? "Chưa có tệp HMED hoặc Sổ A6" : "Chưa có tệp HMED"}</span>
      <span className="text-body text-muted">
        {xa ? "Nạp tệp xuất từ HMED hoặc Sổ A6 của trạm y tế ở mục Nguồn dữ liệu để ghép với HIV INFO." : "Nạp một hoặc nhiều tệp xuất từ HMED ở mục Nguồn dữ liệu để ghép với HIV INFO."}
      </span>
      <button type="button" onClick={onSources} className="press cursor-pointer text-body font-semibold text-brand hover:text-accent">
        Mở Nguồn dữ liệu ›
      </button>
    </div>
  );
}

function Empty() {
  return (
    <div className="flex flex-col items-start gap-2 rounded-card bg-surface px-6 py-8 shadow-[inset_0_0_0_1px_var(--color-divider)]">
      <span className="text-headline font-semibold">Chưa có màn này</span>
      <span className="text-body text-muted">Màn này đang được dựng; tệp HIV INFO đã nạp sẽ được phân tích tại đây.</span>
    </div>
  );
}
