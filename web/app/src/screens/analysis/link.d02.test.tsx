import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import { mockCascade, mockLink } from "../../dev/mockLink";
import { navFor } from "../../shell/AppShell";
import type { LinkQuery } from "../../work/link";
import { useCascade } from "../../work/useLink";
import { cascadeScope, LocalProvincePill, NATIONAL } from "./Link";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
  vi.useRealTimers();
  await act(async () => root?.unmount());
  container?.remove();
  container = null;
  root = null;
});

const query = (localProvince: string): LinkQuery => ({ cutoff: null, localProvince });

describe("D02: Ghép nối HMED ở tuyến Trung ương", () => {
  it("hiện mục Ghép nối ở tuyến Trung ương; Sổ A6 vẫn chỉ ở tuyến xã, tuyến Viện không có Ghép nối", () => {
    const ids = (tier: Parameters<typeof navFor>[0]) => navFor(tier).flatMap((g) => g.items.map((i) => i.id));
    expect(ids("TW")).toContain("link");
    expect(ids("TW")).not.toContain("a6");
    expect(ids("XA")).toEqual(expect.arrayContaining(["link", "a6"]));
    expect(ids("TINH")).toContain("link");
    expect(ids("VIEN")).not.toContain("link");
  });

  it('tỉnh tham chiếu ở tuyến Trung ương: mặc định "Toàn quốc", chọn được tỉnh của HIV INFO và HMED', async () => {
    const update = vi.fn();
    const result = mockLink("TW", { localProvince: "" }, 2, 0);
    expect(result.tier).toMatchObject({ a6: false, cascade: true, reference: true, national: true, provinceKey: "" });
    const el = await render(<LocalProvincePill result={result} query={query("")} update={update} />);
    const pill = el.querySelector("button")!;
    expect(pill.textContent).toContain(NATIONAL);
    await act(async () => pill.click());
    const options = [...el.querySelectorAll('[role="option"], [role="radio"], li button, button')].map((b) => b.textContent ?? "");
    expect(options.some((t) => t.includes(NATIONAL))).toBe(true);
    for (const p of result.source.provinceChoices!) expect(options.some((t) => t.includes(p))).toBe(true);
    const pick = [...el.querySelectorAll("button")].find((b) => b.textContent?.includes("Tỉnh Cẩm Giang"))!;
    await act(async () => pick.click());
    expect(update).toHaveBeenCalledWith({ localProvince: "Tỉnh Cẩm Giang" });
  });

  it("tuyến tỉnh giữ như trước: HMED một tỉnh thì không hiện ô tỉnh tham chiếu, hai tỉnh thì mặc định Chưa chọn", async () => {
    const tinh = mockLink("TINH", { localProvince: "" }, 2, 0);
    expect(tinh.tier).toEqual({ a6: false, cascade: true });
    expect(cascadeScope(tinh)).toBeNull();
    const el = await render(<LocalProvincePill result={tinh} query={query("")} update={() => {}} />);
    expect(el.textContent).toContain("Chưa chọn");
    expect(el.textContent).not.toContain(NATIONAL);
    const single = { ...tinh, source: { ...tinh.source, hmedProvinces: ["Tỉnh An Hòa"] } };
    await act(async () => root!.render(<LocalProvincePill result={single} query={query("")} update={() => {}} />));
    expect(el.textContent).toBe("");
  });

  it("ghi chú phạm vi của chuỗi 95-95-95 ở tuyến Trung ương", () => {
    expect(cascadeScope(mockLink("TW", { localProvince: "" }, 2, 0))).toMatch(/^Toàn quốc: mẫu số là mọi người nhiễm trong HIV INFO đã nạp/);
    expect(cascadeScope(mockLink("TW", { localProvince: "Tỉnh An Hòa" }, 2, 0))).toContain("Lọc sẵn theo tỉnh tham chiếu Tỉnh An Hòa");
  });

  it("chọn một tỉnh ở tuyến Trung ương thì chuỗi 95-95-95 lọc sẵn theo tỉnh đó; Toàn quốc bỏ lọc tỉnh", async () => {
    vi.useFakeTimers();
    const calls: { filters: { province: string } }[] = [];
    const bridge = {
      call: (method: string, p: { filters: { province: string } }) => {
        expect(method).toBe("link.cascade");
        calls.push(p);
        return Promise.resolve(mockCascade(p));
      },
    } as unknown as Bridge;
    function Probe({ local }: { local: string }) {
      const result = mockLink("TW", { localProvince: local }, 2, 0);
      const c = useCascade(bridge, result, query(local), "2026-11-30");
      return <span>{c.filters.province || "-"}</span>;
    }
    const el = await render(<Probe local="Tỉnh An Hòa" />);
    expect(el.textContent).toBe("an hoa");
    await act(async () => vi.advanceTimersByTime(200));
    expect(calls.at(-1)!.filters.province).toBe("an hoa");
    await act(async () => root!.render(<Probe local="" />));
    expect(el.textContent).toBe("-");
  });
});
