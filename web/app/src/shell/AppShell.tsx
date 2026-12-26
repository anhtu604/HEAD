import { SourceReport, useSourceReports } from "../work/SourceButton";
import type { ImportOutcome } from "../work/useWork";
import { SourceGate, ReportsWithoutHiv } from "./SourceGate";
import { available, missingLabel, openingScreen } from "../work/sourceAccess";
// Khung chính sau khi mở khóa và chọn tuyến (concept 4–14): thanh tiêu đề (concept Thanh tiêu đề, phương án A), thanh điều
// hướng trái chia nhóm (thu gọn được), vùng nội dung bên phải cuộn riêng.
// Tình hình dịch, Chất lượng và Vấn đề dùng chung một truy vấn phân tích (bộ lọc, kỳ, ngày chốt); các màn chưa dựng hiện trạng thái trống.
import { FULL_NAME } from "../ui/brand";
import { HelpEntry } from "../help/HelpEntry";
import { MAIN_ID } from "../ui/focus";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Bridge } from "../bridge";
import type { HostInfo } from "../host";
import type { SessionStatus, Theme } from "../session/session";
import { NavIcon, type IconName } from "../ui/icons";
import { Logo } from "../ui/Logo";
import { Tooltip } from "../ui/Tooltip";
import { useChartLabels } from "../ui/chartLabels";
import { dataChipText, formatBytes, formatNumber, tierBadge, type DataList, type TierId, type TierSelection } from "../work/work";
import { unmergedLabel } from "../work/dedup";
import { LoadFailed, LoadingView } from "../ui/LoadingView";
import { loadStages } from "../work/loadProgress";
import { useLoadProgress, type LoadProgress } from "../work/useLoadProgress";
import { Epidemic } from "../screens/analysis/Epidemic";
import { DataFunnelBar } from "../screens/analysis/DataFunnelBar";
import { Hmed, HmedCutoffPill, HmedFilterBar } from "../screens/analysis/Hmed";
import { A6, a6SourceLine } from "../screens/analysis/A6";
import { Link, LinkCutoffPill, LocalProvincePill, jumpTo } from "../screens/analysis/Link";
import { CutoffPill, FilterBar } from "../screens/analysis/FilterBar";
import { Issues } from "../screens/analysis/Issues";
import { RecordsPanel } from "../screens/analysis/RecordsPanel";
import { Reports } from "../screens/analysis/Reports";
import { Quality } from "../screens/analysis/Quality";
import { headerLine, type AnalysisResult } from "../work/analysis";
import { canListRecords } from "../work/records";
import { useAnalysis } from "../work/useAnalysis";
import { hmedSourceLine } from "../work/hmed";
import { useHmed } from "../work/useHmed";
import { linkSourceLine, type DeathScope, type PriorityTarget } from "../work/link";
import { useCascade, useLink } from "../work/useLink";
import { DEFAULT_MAP_CHOICE, type MapChoice } from "../work/mapPicture";
import { drillCrumbs, drillPath, drillRoot, drillSteps, drillTier, type DrillStep } from "../work/mapDrill";
import type { MapDrill } from "../screens/analysis/MapCards";
import { useMapStyles } from "../work/useMapStyles";
import type { MapLayer } from "../work/communeMap";
import { AccountMenu, type AccountAction } from "./AccountMenu";
import { Settings, type SettingsRequest } from "./Settings";
import { UpdateNotices } from "./UpdateCard";
import { BarButton, BarChip, TitleBar, type WindowFrame } from "./TitleBar";
import { Sources } from "./Sources";
import { Tt05 } from "../screens/analysis/Tt05";
import { Tt05Commune } from "../screens/analysis/Tt05Commune";
import { ProvinceReportCard, ProvinceWordDialog } from "../screens/analysis/ProvinceReport";
import { ProvinceGoals } from "../screens/analysis/ProvinceGoals";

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
      { id: "tt05", name: "Thông tư 05", icon: "law", tiers: ["XA", "TINH", "VIEN", "TW"] },
    ],
  },
  {
    label: "Đối chiếu",
    items: [
      { id: "link", name: "Ghép nối HMED", icon: "link", tiers: ["XA", "TINH", "TW"] },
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

/** Bề rộng thanh điều hướng: đầy đủ và thu gọn (chỉ biểu tượng). */
const RAIL_WIDE = 248;
const RAIL_NARROW = 72;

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
  initialReports?: ImportOutcome[];
  tier: TierSelection;
  data: DataList;
  onDataChanged: () => void;
  onChangeTier: () => void;
  frame: WindowFrame;
};

/** Thu gọn hay mở thanh điều hướng: nhớ trên máy (prefs ui.rail). */
function useRail(bridge: Bridge) {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    bridge
      .call<string | null>("prefs.get", { key: "ui.rail" })
      .then((v) => setWide(v !== "narrow"))
      .catch(() => {});
  }, [bridge]);
  const toggle = useCallback(() => {
    setWide((w) => {
      bridge.call("prefs.set", { key: "ui.rail", value: w ? "narrow" : "wide" }).catch(() => {});
      return !w;
    });
  }, [bridge]);
  return { wide, toggle };
}

export function AppShell({ initialReports, bridge, status, host, theme, onTheme, onStatusChanged, tier, data, onDataChanged, onChangeTier, frame }: Props) {
  const { report, notices } = useSourceReports(initialReports);
  const [chosen, setChosen] = useState<ScreenId>(() => openingScreen(data, tier.id));
  const rail = useRail(bridge);
  const chartLabels = useChartLabels(bridge);
  const [settingsRequest, setSettingsRequest] = useState<SettingsRequest | null>(null);
  const lock = useCallback(() => void bridge.call("session.lock").catch(() => {}), [bridge]);
  const toggleRail = rail.toggle;

  // F1 mở Hướng dẫn sử dụng ở mục của màn đang xem (D14). Ctrl+B thu gọn hoặc mở thanh điều hướng; Ctrl+L khóa phiên.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
      const key = e.key.toLowerCase();
      if (key === "b") {
        e.preventDefault();
        toggleRail();
      } else if (key === "l") {
        e.preventDefault();
        lock();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleRail, lock]);

  // Báo cáo Word tuyến Tỉnh: hộp thoại đặt ngoài vùng nội dung để không mất khi nạp tệp làm đổi màn. "goals" là màn con của Báo cáo.
  const [wordOpen, setWordOpen] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [checkFile, setCheckFile] = useState<{ file: number | undefined }>();

  const nav = navFor(tier.id);
  const items = nav.flatMap((g) => g.items);
  // Chỉ đổi màn tự động lúc gỡ HIV INFO. Giữ thông báo nhập nếu vừa thêm tệp.
  const current = items.find((i) => i.id === chosen) ?? items[0]!;
  const screen = current.id;
  const have = available(data, tier.id);
  const hasHiv = have.has("hivinfo");
  const [hadHiv, setHadHiv] = useState(hasHiv);
  if (hadHiv !== hasHiv) {
    setHadHiv(hasHiv);
    if (!hasHiv) setChosen(openingScreen(data, tier.id));
  }
  const needs = (id: ScreenId) => missingLabel(id, tier.id, have);
  const missing = needs(screen);
  const badge = tierBadge(tier);
  const activeHiv = data.datasets.find((d) => d.kind === "hivinfo" && d.active);
  const activeId = activeHiv?.id ?? null;
  const columnRevision = activeHiv?.columnRevision;
  const analysis = useAnalysis(bridge, activeId, columnRevision);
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
  const linkScreen = !missing && (screen === "link" || screen === "a6");
  const linkKey = [analysis.result?.dedupEnabled, activeId, columnRevision, hmedFiles, a6List.map((d) => d.id).sort((a, b) => a - b).join(","), tier.id, tier.areaLabel].join("|");
  const dataCutoff = analysis.query.cutoff ?? "";
  const link = useLink(bridge, linkKey, linkScreen && activeId !== null, dataCutoff);
  const cascade = useCascade(bridge, linkScreen && screen === "link" ? link.result : null, link.query, dataCutoff);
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
  const wordTier = tier.id === "TINH" || tier.id === "VIEN" || tier.id === "TW" ? tier.id : null;
  const goals = screen === "reports" && wordTier !== null && goalsOpen;
  const analytic = !goals && (screen === "epi" || screen === "quality" || screen === "issues" || screen === "reports");
  const result = activeHiv ? analysis.result : null;
  const [dedupSaving, setDedupSaving] = useState(false);
  const [dedupError, setDedupError] = useState(false);
  async function changeDedup(enabled: boolean) {
    setDedupSaving(true);
    setDedupError(false);
    try {
      await bridge.call("analysis.twDedupSet", { enabled });
      analysis.refresh();
    } catch {
      setDedupError(true);
    } finally {
      setDedupSaving(false);
    }
  }
  // Ghi chú "Đã gỡ … bản ghi khỏi gộp trùng" trên chip dữ liệu, như HEAD 1.0.
  const unmerged = result?.quality.unmerged ?? 0;
  // Chỉ báo khi mở dữ liệu (concept DangTai, duyệt 15/12/2026): lần mở đầu của từng việc, theo các bước C# báo. Đang thử
  // lại sau lỗi cũng là đang mở.
  const activeSet = data.datasets.find((d) => d.kind === "hivinfo" && d.active) ?? null;
  const hivStages = useMemo(() => loadStages("hivinfo", { areaLabel: tier.areaLabel }), [tier.areaLabel]);
  const hivLoading = activeId !== null && !result && (analysis.busy || analysis.error === null);
  const hivLoad = useLoadProgress(bridge, "hivinfo", hivStages, hivLoading, result !== null, analysis.error !== null);
  const hmedStages = useMemo(() => loadStages("hmed"), []);
  const hmedLoading = screen === "hmed" && hmedFiles !== "" && !hmed.result && (hmed.busy || hmed.error === null);
  const hmedLoad = useLoadProgress(bridge, "hmed", hmedStages, hmedLoading, hmed.result !== null, hmed.error !== null);
  const linkStages = useMemo(() => loadStages("link", { xa: tier.id === "XA" }), [tier.id]);
  const linkLoading = linkScreen && activeId !== null && !(link.result && link.rows) && (link.busy || link.error === null);
  const linkLoad = useLoadProgress(bridge, "link", linkStages, linkLoading, link.result !== null, link.error !== null);
  const opening: LoadProgress | null = linkLoading ? linkLoad : hmedLoading ? hmedLoad : hivLoading ? hivLoad : null;
  const hmedSets = data.datasets.filter((d) => d.kind === "hmed" && d.active);
  const hmedSub = `${hmedSets.length} tệp · ${formatNumber(hmedSets.reduce((n, d) => n + d.rowCount, 0))} dòng`;
  // Màn đang chờ lần mở đầu (hoặc báo lỗi của nó): khi có kết quả, cả màn hiện dần (main được dựng lại).
  const waiting =
    (analytic && activeId !== null && !result) ||
    (screen === "hmed" && hmedFiles !== "" && !hmed.result) ||
    (linkScreen && !(link.result && link.rows) && link.error?.code !== "link.noSource");
  const group = nav.find((g) => g.items.some((i) => i.id === screen))?.label;
  const busy =
    linkScreen && link.busy
      ? `Đang ghép HIV INFO với HMED${tier.id === "XA" ? " và Sổ A6" : ""}…`
      : screen === "hmed" && hmed.busy
        ? "Đang phân tích HMED…"
        : analytic && analysis.busy
          ? "Đang tính…"
          : null;
  const onAccount = (a: AccountAction) => {
    if (a === "lock") {
      lock();
      return;
    }
    setChosen("settings");
    setSettingsRequest((r) => ({ open: a === "password" ? "password" : a === "recovery" ? "account" : null, n: (r?.n ?? 0) + 1 }));
  };
  const railWidth = rail.wide ? RAIL_WIDE : RAIL_NARROW;
  // Yêu cầu từ menu tài khoản chỉ dùng một lần: rời Cài đặt thì bỏ, để lần mở sau không tự mở lại hộp thoại.
  useEffect(() => {
    if (screen !== "settings") setSettingsRequest(null);
    if (screen !== "epi") setFunnelItem(null);
    if (screen !== "reports") setGoalsOpen(false);
    if (screen !== "tt05") setCheckFile(undefined);
  }, [screen]);
  // Chỉ số đang chọn của hai bản đồ: giữ khi chuyển màn để ảnh bản đồ của tệp xuất (màn Báo cáo) vẽ đúng chỉ số đang xem.
  // Lớp của bản đồ nhiều tỉnh nhớ trên máy (prefs ui.mapLayer), lần đầu là lớp tỉnh.
  const [mapChoice, setMapChoice] = useState<MapChoice>(DEFAULT_MAP_CHOICE);
  // Mục danh sách hồ sơ đang mở từ Phễu dữ liệu của màn Tình hình dịch.
  const [funnelItem, setFunnelItem] = useState<string | null>(null);
  useEffect(() => {
    bridge
      .call<string | null>("prefs.get", { key: "ui.mapLayer" })
      .then((v) => {
        if (v === "province" || v === "commune") setMapChoice((c) => ({ ...c, layer: v }));
      })
      .catch(() => {});
  }, [bridge]);
  // Tầng của bản đồ ở tuyến Trung ương, Viện (D10): giữ ở đây nên còn khi đổi màn; đổi tệp hoặc tuyến thì về gốc.
  const [drillList, setDrillList] = useState<DrillStep[]>([]);
  useEffect(() => setDrillList([]), [activeId, columnRevision, tier.id, tier.areaLabel]);
  const drill = useMemo<MapDrill | undefined>(
    () => (drillTier(tier.id) ? { root: drillRoot(tier.id, tier.areaLabel), steps: drillList, setSteps: setDrillList } : undefined),
    [tier.id, tier.areaLabel, drillList],
  );
  // Màu, thang của bản đồ theo tài khoản (D11).
  const mapStyles = useMapStyles(bridge);
  const reportMapChoice = useMemo<MapChoice>(() => {
    const provinces = analysis.result?.map.epi?.provinces;
    const styled = { ...mapChoice, styles: mapStyles.styles };
    if (!drill || !provinces) return styled;
    return { ...styled, path: drillPath(drillCrumbs(drill.root, drillSteps(drill.steps, analysis.query.filter, provinces))) };
  }, [drill, mapChoice, analysis.result, analysis.query.filter, mapStyles.styles]);
  const setMapLayer = useCallback(
    (layer: MapLayer) => {
      setMapChoice((c) => ({ ...c, layer }));
      bridge.call("prefs.set", { key: "ui.mapLayer", value: layer }).catch(() => {});
    },
    [bridge],
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas">
      {/* Chỉ hiện khi nhận tiêu điểm: bỏ qua thanh tiêu đề và thanh điều hướng (20 lần Tab). */}
      <button
        type="button"
        onClick={() => document.getElementById(MAIN_ID)?.focus()}
        className="sr-only focus:not-sr-only focus:absolute focus:top-1.5 focus:left-2.5 focus:z-50 focus:min-h-8 focus:rounded-pill focus:bg-hud focus:px-4 focus:text-body focus:font-semibold focus:text-on-hud"
      >
        Đến nội dung chính
      </button>
      <TitleBar
        frame={frame}
        railWidth={railWidth}
        rail={
          <>
            <Tooltip label={rail.wide ? "Thu gọn thanh điều hướng (Ctrl+B)" : "Mở thanh điều hướng (Ctrl+B)"}>
              <BarButton label={rail.wide ? "Thu gọn thanh điều hướng" : "Mở thanh điều hướng"} pressed={!rail.wide} onClick={rail.toggle} onRail>
                <NavIcon name="sidebar" />
              </BarButton>
            </Tooltip>
            {rail.wide ? (
              <span className="flex items-center gap-2 pl-1 text-headline font-semibold whitespace-nowrap">
                <Logo size={24} />
                HEAD
              </span>
            ) : null}
          </>
        }
      >
        {rail.wide ? null : (
          <Logo size={22} />
        )}
        <span className="flex flex-none items-center gap-1.5 text-body whitespace-nowrap text-muted">
          {group && group !== current.name ? (
            <>
              {/* Cửa sổ hẹp: nhường chỗ để tên màn không bị cắt. */}
              <span className="max-[1239px]:hidden">{group}</span>
              <span aria-hidden className="max-[1239px]:hidden">›</span>
            </>
          ) : null}
          <b className="font-semibold text-ink">{current.name}</b>
        </span>
        <span className="min-w-4 flex-1" />
        <Tooltip shrink label="Đổi tuyến">
          <BarChip onClick={onChangeTier} label={`Tuyến công tác: ${badge.title}${badge.sub ? ", " + badge.sub : ""}. Đổi tuyến`}>
            {badge.title}
            {badge.sub ? ` · ${badge.sub}` : ""}
          </BarChip>
        </Tooltip>
        {opening?.visible ? (
          <BarChip busy progress={opening.fraction}>
            Đang mở dữ liệu
          </BarChip>
        ) : busy ? (
          <BarChip busy>{busy}</BarChip>
        ) : (
          <Tooltip shrink label={unmerged > 0 ? `${unmergedLabel(unmerged)}. Mở Nguồn dữ liệu` : "Mở Nguồn dữ liệu"}>
            <BarChip
              onClick={() => setChosen("sources")}
              label={`Dữ liệu đang dùng: ${dataChipText(data, tier.id)}${unmerged > 0 ? `. ${unmergedLabel(unmerged)}` : ""}. Mở Nguồn dữ liệu`}
            >
              {dataChipText(data, tier.id)}
              {unmerged > 0 ? ` · đã gỡ ${formatNumber(unmerged)}` : ""}
            </BarChip>
          </Tooltip>
        )}
        <span aria-hidden className="mx-1 h-5 w-px flex-none bg-edge" />
        <Tooltip label="Khóa ngay (Ctrl+L)">
          <BarButton label="Khóa ngay" onClick={lock}>
            <NavIcon name="lock" />
          </BarButton>
        </Tooltip>
        <AccountMenu status={status} theme={theme} onTheme={onTheme} onAction={onAccount} />
      </TitleBar>
      <div className="flex min-h-0 flex-1">
      <aside
        className={`flex flex-none flex-col gap-0.5 overflow-x-hidden overflow-y-auto bg-rail pt-1 pb-5 text-on-rail transition-[width] duration-200 ease-out ${rail.wide ? "px-3.5" : "items-center px-0"}`}
        style={{ width: railWidth }}
      >
        <nav aria-label="Màn hình" className="flex shrink-0 flex-col gap-0.5">
          {nav.map((g, gi) => (
            <div key={g.label} className={`flex flex-col gap-0.5 ${rail.wide ? "" : "items-center"}`}>
              {rail.wide ? (
                <div className="px-3 pt-3.5 pb-1 [@media(max-height:760px)]:pt-1 text-caption whitespace-nowrap text-on-rail-dim">{g.label}</div>
              ) : gi > 0 ? (
                <span aria-hidden className="my-2 h-px w-7 bg-on-rail-wash" />
              ) : (
                <span aria-hidden className="h-2" />
              )}
              {g.items.map((it) => {
                const on = it.id === screen;
                const hint = needs(it.id);
                const label = hint ? it.name + " · " + hint : it.name;
                const button = (
                  <button
                    key={it.id}
                    type="button"
                    aria-current={on ? "page" : undefined}
                    aria-label={label}
                    onClick={() => setChosen(it.id)}
                    className={`press flex min-h-10 [@media(max-height:760px)]:min-h-9 cursor-pointer items-center rounded-[10px] text-callout hover:bg-on-rail-wash hover:text-on-rail ${rail.wide ? "gap-3 px-3" : "w-11 justify-center"} ${on ? "bg-on-rail-wash font-semibold text-on-rail" : "text-on-rail-dim"}`}
                  >
                    <NavIcon name={it.icon} />
                    {rail.wide ? <span className="flex-1 py-1 text-left">{it.name}
                      {hint && <span className="block text-caption leading-tight">{hint}</span>}
                    </span> : null}
                  </button>
                );
                return rail.wide ? (
                  button
                ) : (
                  <Tooltip key={it.id} label={label} side="right">
                    {button}
                  </Tooltip>
                );
              })}
            </div>
          ))}
        </nav>
        {/* Chân thanh điều hướng: nút Góp ý, và tên đầy đủ khi mở rộng (chữ HEAD và biểu tượng đã ở thanh tiêu đề). */}
        <div className={`mt-auto flex shrink-0 flex-col pt-3 ${rail.wide ? "" : "items-center"}`}>
          <HelpEntry bridge={bridge} wide={rail.wide} tier={tier.id} screen={screen} />
        </div>
        {rail.wide ? (
          <div className="px-3 pt-3 text-caption leading-snug short:pt-1.5 whitespace-nowrap text-on-rail-dim">
            <span className="mb-3 block h-px w-8 short:mb-1.5 bg-on-rail/30" aria-hidden />
            {FULL_NAME}
          </div>
        ) : null}
      </aside>
      {/* relative: phần tử absolute bên trong (nhãn sr-only, lớp phủ) bám vào vùng cuộn này; không có thì chúng bám vào trang,
          kéo dài trang và sinh thanh cuộn thứ hai.
          scroll-pt (Tình hình dịch, Chất lượng dữ liệu): chừa chỗ cho mục lục ghim, kể cả khi Tab tới phần tử nằm dưới nó. */}
      <main id={MAIN_ID} tabIndex={-1} key={waiting ? `${screen}:wait` : screen} className={`fade-in relative outline-none flex min-w-0 flex-1 flex-col gap-[22px] overflow-y-auto px-9 pt-[18px] pb-12 ${screen === "epi" || screen === "quality" ? "scroll-pt-[60px]" : ""}`}>
        <header className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-end gap-3.5">
            <h1 className="flex-[1_0_auto] text-title1 font-semibold">{current.name}</h1>
            {screen === "sources" ? (
              <span className="flex items-center gap-2 text-footnote text-muted">
                <NavIcon name="shield" size={15} />
                Lưu mã hóa trên máy · {formatBytes(data.storageBytes)}
              </span>
            ) : null}
            {screen === "epi" && result ? (
              <span className="flex items-center gap-2 text-footnote text-muted">
                <span aria-hidden className="size-2 rounded-pill bg-ok" />
                {headerLine(result)}
              </span>
            ) : null}
            {analytic && screen !== "epi" && result ? <CutoffPill result={result} query={analysis.query} update={analysis.update} /> : null}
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
          </div>
          {screen === "epi" && result && result.inScope > 0 ? (
            <DataFunnelBar steps={result.epi.funnel} fileRowCount={result.dataset.rowCount} canOpen={canListRecords(tier.id)} onOpen={setFunnelItem}>
              {tier.id === "TW" && <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" role="switch" checked={result.dedupEnabled !== false}
                  disabled={analysis.busy || dedupSaving} onChange={e => void changeDedup(e.target.checked)} />
                Gộp trùng bằng HEAD
              </label>}
              {dedupError && <span role="alert">Không lưu được thiết lập gộp trùng.</span>}
            </DataFunnelBar>
          ) : null}
          {tier.id === "TW" && result?.dedupEnabled === false && (
            <p className="text-footnote font-semibold text-brand">Gộp trùng: tắt (dữ liệu nguyên bản)</p>
          )}
        </header>
        {screen === "hmed" && hmed.result ? <HmedFilterBar result={hmed.result} query={hmed.query} update={hmed.update} /> : null}
        {analytic && result ? (
          <FilterBar result={result} query={analysis.query} update={analysis.update} withPeriod={screen !== "quality"} />
        ) : null}
        {notices}
        <SourceReport value={report}>
        {screen === "reports" && wordTier && !goals ? <ProvinceReportCard tier={wordTier} onWord={() => setWordOpen(true)} onGoals={() => setGoalsOpen(true)} /> : null}
        {goals ? (
          <ProvinceGoals key={tier.id} bridge={bridge} onBack={() => setGoalsOpen(false)} onSaved={analysis.refresh} />
        ) : screen === "settings" ? (
          <Settings
            bridge={bridge}
            status={status}
            host={host}
            theme={theme}
            onTheme={onTheme}
            onStatusChanged={onStatusChanged}
            tier={tier}
            onChangeTier={onChangeTier}
            request={settingsRequest}
            onDataSettings={analysis.refresh}
          />
        ) : screen === "reports" && !activeHiv ? (
          <ReportsWithoutHiv bridge={bridge} have={have} onDataChanged={onDataChanged} go={setChosen} />
        ) : missing && screen !== "reports" && screen !== "sources" ? (
          <SourceGate bridge={bridge} tier={tier.id} have={have} screen={screen} onDataChanged={onDataChanged} />
        ) : screen === "tt05" && tier.id === "XA" ? (
          <Tt05Commune bridge={bridge} data={data} onDataChanged={onDataChanged} onSources={() => setChosen("sources")} />
        ) : screen === "tt05" ? (
          <Tt05 tier={tier.id} key={`${tier.id}:${checkFile ? "check" : ""}`} check={checkFile} bridge={bridge} data={data} canCopyImage={host?.clipboardImage === true} onDataChanged={onDataChanged} onSources={() => setChosen("sources")} />
        ) : screen === "sources" ? (
          <Sources bridge={bridge} tier={tier.id} data={data} onDataChanged={onDataChanged} />
        ) : screen === "hmed" ? (
          hmed.error && !hmed.result && !hmedLoading ? (
            <LoadFailed
              title="Không mở được dữ liệu HMED"
              message={hmed.error}
              stoppedAt={hmedLoad.stoppedAt}
              skeleton="dashboard"
              onRetry={() => hmed.update({})}
              onSources={() => setChosen("sources")}
            />
          ) : hmed.error && hmed.result ? (
            <div role="alert" className="flex items-center gap-3 rounded-card bg-alarm-wash px-6 py-5 text-body text-alarm">
              <span className="flex-1">Không phân tích được tệp HMED: {hmed.error}</span>
              <button type="button" onClick={() => hmed.update({})} className="press cursor-pointer font-semibold text-brand">
                Thử lại
              </button>
            </div>
          ) : hmed.result ? (
            <Hmed
              bridge={bridge}
              result={hmed.result}
              query={hmed.query}
              update={hmed.update}
              showLabels={chartLabels.show}
              onShowLabels={chartLabels.set}
            />
          ) : (
            <LoadingView title="Đang mở dữ liệu HMED" sub={hmedSub} progress={hmedLoad} skeleton="dashboard" />
          )
        ) : linkScreen ? (
          link.error?.code === "link.noSource" ? (
            <NoLinkSource xa={tier.id === "XA"} onSources={() => setChosen("sources")} />
          ) : link.error && !linkLoading ? (
            <LoadFailed
              title="Không ghép được"
              message={link.error.message}
              stoppedAt={linkLoad.stoppedAt}
              skeleton="table"
              onRetry={link.retry}
              onSources={() => setChosen("sources")}
            />
          ) : link.result && link.rows ? (
            screen === "a6" ? (
              <A6 bridge={bridge} exportParams={linkExport} rows={link.rows} result={link.result} a6Files={a6List.length} scope={deathScope} onScope={setDeathScope} onSources={() => setChosen("sources")} />
            ) : (
              <Link bridge={bridge} exportParams={linkExport} rows={link.rows} result={link.result} cascade={cascade} onOpen={openTarget} onSources={() => setChosen("sources")} />
            )
          ) : (
            <LoadingView
              title={`Đang ghép HIV INFO với HMED${tier.id === "XA" ? " và Sổ A6" : ""}`}
              sub={linkSub(hmedSets.length, tier.id === "XA" ? a6List.length : null)}
              progress={linkLoad}
              skeleton="table"
            />
          )
        ) : analytic ? (
          <AnalysisBody
            error={analysis.error}
            result={result}
            areaLabel={tier.areaLabel}
            loading={hivLoading}
            progress={hivLoad}
            sub={activeSet ? `${activeSet.fileName} · ${formatNumber(activeSet.rowCount)} dòng` : ""}
            onRetry={() => analysis.update({})}
            onSources={() => setChosen("sources")}
          >
            {result ? (
              screen === "epi" ? (
                <Epidemic
                  bridge={bridge}
                  result={result}
                  tier={tier}
                  query={analysis.query}
                  update={analysis.update}
                  refresh={analysis.refresh}
                  metric={mapChoice.epi}
                  onMetric={(epi) => setMapChoice((c) => ({ ...c, epi }))}
                  showLabels={chartLabels.show}
                  onShowLabels={chartLabels.set}
                  layer={mapChoice.layer}
                  onLayer={setMapLayer}
                  drill={drill}
                  styles={mapStyles.styles}
                  onStyle={mapStyles.set}
                  canCopyImage={host?.clipboardImage === true}
                />
              ) : screen === "issues" ? (
                <Issues bridge={bridge} tier={tier} query={analysis.query} onPhcrChanged={analysis.refresh} />
              ) : screen === "reports" ? (
                <Reports bridge={bridge} result={result} query={analysis.query} mapChoice={reportMapChoice} />
              ) : (
                <Quality
                  bridge={bridge}
                  result={result}
                  tier={tier}
                  query={analysis.query}
                  update={analysis.update}
                  refresh={analysis.refresh}
                  mapField={mapChoice.quality}
                  onMapField={(quality) => setMapChoice((c) => ({ ...c, quality }))}
                  layer={mapChoice.layer}
                  onLayer={setMapLayer}
                  drill={drill}
                  styles={mapStyles.styles}
                  onStyle={mapStyles.set}
                  canCopyImage={host?.clipboardImage === true}
                />
              )
            ) : null}
          </AnalysisBody>
        ) : (
          <Empty />
        )}
        </SourceReport>
      </main>
      </div>
      {funnelItem && screen === "epi" && result ? (
        <RecordsPanel
          bridge={bridge}
          query={analysis.query}
          cutoff={result.cutoff}
          item={funnelItem}
          onItem={setFunnelItem}
          onClose={() => setFunnelItem(null)}
        />
      ) : null}
      {wordOpen && wordTier ? (
        <ProvinceWordDialog
          bridge={bridge}
          data={data}
          onDataChanged={onDataChanged}
          onClose={() => setWordOpen(false)}
          onSources={() => { setWordOpen(false); setChosen("sources"); }}
          onGoals={() => { setWordOpen(false); setChosen("reports"); setGoalsOpen(true); }}
          onFlags={(file) => { setWordOpen(false); setCheckFile({ file }); setChosen("tt05"); }}
        />
      ) : null}
      <UpdateNotices bridge={bridge} />
    </div>
  );
}

function AnalysisBody({ error, result, areaLabel, loading, progress, sub, onRetry, onSources, children }: {
  error: string | null;
  result: AnalysisResult | null;
  areaLabel: string;
  loading: boolean;
  progress: LoadProgress;
  sub: string;
  onRetry: () => void;
  onSources: () => void;
  children: ReactNode;
}) {
  if (!result) {
    return error && !loading ? (
      <LoadFailed title="Không mở được dữ liệu HIV INFO" message={error} stoppedAt={progress.stoppedAt} skeleton="dashboard" onRetry={onRetry} onSources={onSources} />
    ) : (
      <LoadingView title="Đang mở dữ liệu HIV INFO" sub={sub} progress={progress} skeleton="dashboard" />
    );
  }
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

/** Dòng phụ của thẻ ghép: các nguồn đang ghép. */
function linkSub(hmedFiles: number, a6Files: number | null): string {
  const parts = ["HIV INFO"];
  if (hmedFiles > 0) parts.push(`${hmedFiles} tệp HMED`);
  if (a6Files !== null && a6Files > 0) parts.push(`${a6Files} tệp Sổ A6`);
  return parts.join(" · ");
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
