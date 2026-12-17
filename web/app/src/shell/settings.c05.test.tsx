import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bridge } from "../bridge";
import { mockAnalysis, mockMapShapes } from "../dev/mockAnalysis";
import type { SessionStatus } from "../session/session";
import { Quality } from "../screens/analysis/Quality";
import { emptyQuery } from "../work/analysis";
import type { IdentifiedExportLog } from "../work/records";
import type { TierSelection } from "../work/work";
import { Settings } from "./Settings";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const STATUS: SessionStatus = {
  state: "Unlocked",
  userName: "Nguyễn Thị Mai",
  hasRecovery: true,
  passwordChangeRequired: false,
  idleMinutes: 15,
  resetPhrase: "XÓA TOÀN BỘ DỮ LIỆU",
  lastLockReason: null,
  lastLockedAt: null,
};

const TW_TIER: TierSelection = {
  id: "TW",
  area: { provinceCode: null, provinceName: null, communeCode: null, communeName: null, institute: null },
  label: "Tuyến Trung ương",
  shortLabel: "Tuyến Trung ương",
  areaLabel: "Toàn quốc (34 tỉnh/TP · 4 Viện)",
};

const VIEN_TIER: TierSelection = {
  id: "VIEN",
  area: { provinceCode: null, provinceName: null, communeCode: null, communeName: null, institute: "IPHCM" },
  label: "Tuyến Viện (Khu vực)",
  shortLabel: "Tuyến Viện",
  areaLabel: "Viện Pasteur TP. Hồ Chí Minh",
};

const DATASET = { fileName: "GSCB_ToanQuoc_30112026.xlsx", exportDate: "2026-11-30", rowCount: 9126 };

const SAMPLE_LOGS: IdentifiedExportLog[] = [
  {
    id: 2,
    at: "2026-12-17T02:40:00.000Z",
    tier: "TW",
    tierLabel: "Tuyến Trung ương",
    account: "Nguyễn Thị Mai",
    type: "qualityList",
    rows: 124,
  },
  {
    id: 1,
    at: "2026-12-16T03:15:00.000Z",
    tier: "TINH",
    tierLabel: "Tuyến tỉnh",
    account: "Nguyễn Thị Mai",
    type: "link-combined",
    rows: 310,
  },
];

let container: HTMLDivElement | null = null;
let root: Root | null = null;

async function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(node);
  });
  return container;
}

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
    root = null;
  }
  container?.remove();
  container = null;
});

function settingsBridge(logs: IdentifiedExportLog[]): Bridge {
  return {
    call: vi.fn(async (method: string) => {
      if (method === "prefs.get") return "off";
      if (method === "session.identifiedExports") return logs;
      if (method === "update.status") return { kind: "idle", supported: false, current: "2.0.2", latest: null, canRollback: false };
      return null;
    }) as Bridge["call"],
    on: () => () => {},
  };
}

function qualityBridge(): Bridge {
  return {
    call: vi.fn(async (method: string) => {
      if (method === "analysis.mapShapes") return mockMapShapes("Tỉnh An Hòa");
      return null;
    }) as Bridge["call"],
    on: () => () => {},
  };
}

describe("C05 (LECH-22): Tuyến Trung ương xem/xuất định danh và nhật ký xuất ở Cài đặt", () => {
  it("Settings hiển thị thẻ Nhật ký xuất dữ liệu định danh đủ 5 cột từ session.identifiedExports", async () => {
    const bridge = settingsBridge(SAMPLE_LOGS);
    const el = await render(
      <Settings
        bridge={bridge}
        status={STATUS}
        host={null}
        theme="light"
        onTheme={() => {}}
        onStatusChanged={() => {}}
        tier={TW_TIER}
        onChangeTier={() => {}}
      />,
    );

    const text = el.textContent ?? "";
    expect(text).toContain("Nhật ký xuất dữ liệu định danh");
    expect(text).toContain("Thời điểm");
    expect(text).toContain("Tuyến");
    expect(text).toContain("Tài khoản");
    expect(text).toContain("Loại tệp");
    expect(text).toContain("Số dòng");
    expect(text).toContain("Tuyến Trung ương");
    expect(text).toContain("Nguyễn Thị Mai");
    expect(text).toContain("Danh sách chất lượng dữ liệu");
    expect(text).toContain("124");
    expect(text).toContain("Bộ dữ liệu chung sau ghép");
    expect(text).toContain("310");
  });

  it("Settings hiện trạng thái trống khi chưa có lần xuất định danh nào", async () => {
    const el = await render(
      <Settings
        bridge={settingsBridge([])}
        status={STATUS}
        host={null}
        theme="light"
        onTheme={() => {}}
        onStatusChanged={() => {}}
        tier={TW_TIER}
        onChangeTier={() => {}}
      />,
    );

    expect(el.textContent).toContain("Chưa có lần xuất dữ liệu định danh nào.");
  });

  it("Quality ở tuyến TW mở xuất danh sách định danh và ẩn DedupStepsCard; ở tuyến VIEN ẩn xuất định danh và giữ DedupStepsCard", async () => {
    const twResult = mockAnalysis({}, TW_TIER, DATASET);
    const twEl = await render(
      <Quality
        bridge={qualityBridge()}
        result={twResult}
        tier={TW_TIER}
        query={emptyQuery()}
        update={() => {}}
        refresh={() => {}}
        mapField="flag"
        onMapField={() => {}}
      />,
    );

    expect(twEl.textContent).toContain("Danh sách chất lượng dữ liệu");
    expect(twEl.textContent).toContain("Danh sách gộp trùng");
    expect(twEl.textContent).not.toContain("Gộp trùng theo bước");

    await act(async () => {
      root!.unmount();
    });
    container!.remove();
    root = null;
    container = null;

    const vienResult = mockAnalysis({}, VIEN_TIER, DATASET);
    const vienEl = await render(
      <Quality
        bridge={qualityBridge()}
        result={vienResult}
        tier={VIEN_TIER}
        query={emptyQuery()}
        update={() => {}}
        refresh={() => {}}
        mapField="flag"
        onMapField={() => {}}
      />,
    );

    expect(vienEl.textContent).toContain("Gộp trùng theo bước");
    expect(vienEl.textContent).not.toContain("Danh sách chất lượng dữ liệu");
  });
});
