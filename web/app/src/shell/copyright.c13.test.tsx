import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bridge } from "../bridge";
import type { HostInfo } from "../host";
import { TierPicker } from "../screens/tier/TierPicker";
import type { SessionStatus } from "../session/session";
import { COPYRIGHT_NOTICE, DEVELOPER_CREDIT, displayVersion } from "../ui/brand";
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

const HOST: HostInfo = {
  appVersion: "2.0.2+abcdef1",
  copyright: COPYRIGHT_NOTICE,
  authors: "Vương Đình Anh Tú",
  runtime: ".NET 10",
  os: "Linux x64",
  webview: "WebKitGTK",
  tempPath: "",
  escapeProbe: null,
  frame: "native",
};

const TIER_TINH: TierSelection = {
  id: "TINH",
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
  label: "Tuyến Tỉnh / Thành phố",
  shortLabel: "Tuyến tỉnh",
  areaLabel: "Tỉnh An Hòa",
};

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

describe("C13: Bản quyền, người phát triển và phiên bản 2.0.2 trên giao diện", () => {
  it("displayVersion bỏ hậu tố +sha và mặc định 2.0.2", () => {
    expect(displayVersion("2.0.2+abc1234")).toBe("2.0.2");
    expect(displayVersion(null)).toBe("2.0.2");
  });

  it("TierPicker hiển thị đầy đủ phiên bản 2.0.2, dòng bản quyền và người phát triển", async () => {
    const bridge: Bridge = {
      call: vi.fn(async (method: string) => {
        if (method === "tier.catalog") return { provinces: [{ code: "90", name: "Tỉnh An Hòa" }], institutes: [] };
        return null;
      }) as Bridge["call"],
      on: () => () => {},
    };

    const el = await render(
      <TierPicker bridge={bridge} status={STATUS} host={HOST} tier={TIER_TINH} active={null} onDataChanged={() => {}} onEnter={() => {}} />,
    );
    await act(async () => {
      await Promise.resolve();
    });

    expect(el.textContent).toContain("HEAD 2.0.2");
    expect(el.textContent).toContain(COPYRIGHT_NOTICE);
    expect(el.textContent).toContain(DEVELOPER_CREDIT);
    expect(el.textContent).not.toContain("HEAD 2.0 · © 2026 Cục Phòng bệnh");
  });

  it("Settings hiển thị thẻ Thông tin ứng dụng với phiên bản 2.0.2, bản quyền và người phát triển", async () => {
    const bridge: Bridge = {
      call: vi.fn(async (method: string) => {
        if (method === "prefs.get") return "off";
        if (method === "session.identifiedExports") return [];
        if (method === "update.status") return { kind: "idle", supported: false, current: "2.0.2", latest: null, canRollback: false };
        return null;
      }) as Bridge["call"],
      on: () => () => {},
    };

    const el = await render(
      <Settings
        bridge={bridge}
        status={STATUS}
        host={HOST}
        tier={TIER_TINH}
        theme="light"
        onTheme={() => {}}
        onChangeTier={() => {}}
        onStatusChanged={() => {}}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });

    const infoCard = Array.from(el.querySelectorAll("section")).find((s) => s.textContent?.includes("Thông tin ứng dụng"));
    expect(infoCard).toBeDefined();
    expect(infoCard!.textContent).toContain("HEAD 2.0.2");
    expect(infoCard!.textContent).toContain(COPYRIGHT_NOTICE);
    expect(infoCard!.textContent).toContain(DEVELOPER_CREDIT);
  });
});
