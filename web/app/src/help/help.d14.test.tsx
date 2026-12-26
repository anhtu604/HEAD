import { HelpEntry } from "./HelpEntry";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bridge } from "../bridge";
import { FeedbackButton } from "../shell/Feedback";
import type { TierId } from "../work/work";
import { HELP_SECTIONS, helpFor, sectionForScreen, sectionText } from "./helpContent";
import { HelpPanel } from "./HelpPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | null = null;
let root: Root | null = null;
async function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root!.render(node));
  return container;
}
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.innerHTML = "";
});

const ids = (tier: TierId) => helpFor(tier).map((s) => s.id);
const all = (tier: TierId) => helpFor(tier).map(sectionText).join("\n");

describe("D14: Hướng dẫn sử dụng", () => {
  it("ẩn mục và đoạn không áp dụng cho tuyến đang chọn", () => {
    expect(ids("XA")).toContain("a6");
    expect(ids("XA")).toContain("tt05");
    expect(all("XA")).toContain("chọn một tệp cho cả quý");
    expect(all("XA")).not.toContain("95 thứ nhất cần");
    expect(all("TINH")).toContain("Vạch không tự dời");
    expect(all("TW")).toContain("thiếu quý cuối kỳ");
    expect(all("VIEN")).toContain("Ngưỡng kiểm tra Thông tư 05");
    expect(ids("TINH")).not.toContain("a6");
    expect(ids("VIEN")).not.toContain("ghep-noi");
    expect(ids("TW")).toContain("ghep-noi");
    expect(ids("TW")).toContain("tt05");
    // 95-95-95 ở Tình hình dịch: Tỉnh, Viện, TW; không có ở Xã.
    expect(all("XA")).not.toContain("Chuỗi 95-95-95");
    expect(all("TINH")).toContain("Chuỗi 95-95-95");
    // Tầng bản đồ: chỉ TW và Viện.
    expect(all("TW")).toContain("Lên một tầng");
    expect(all("TINH")).not.toContain("Lên một tầng");
    // Định danh: Viện che; TW có ghi chú riêng.
    expect(all("VIEN")).toContain("định danh luôn được che");
    expect(all("TW")).not.toContain("định danh luôn được che");
    expect(all("TW")).toContain("tuyến Trung ương được xem danh sách hồ sơ có định danh");
    expect(all("TW")).toContain("Toàn quốc hoặc một tỉnh");
    expect(all("TINH")).not.toContain("Toàn quốc hoặc một tỉnh");
  });

  it("có đủ các chủ đề của 2.1.0", () => {
    const text = HELP_SECTIONS.map(sectionText).join("\n");
    for (const s of [
      "HEAD 2.1.0",
      "mẫu query HIV INFO",
      "Phụ lục 4",
      "PHCR",
      "Dân số",
      "Số ước tính",
      "95-95-95",
      "Kỳ nằm trong một năm",
      "nạp lại tệp gốc",
      "bị treo",
      "Chép ảnh",
      "Màu, thang",
    ])
      expect(text, s).toContain(s);
  });

  it("không chứa dữ liệu thật: không có dãy số dài như mã ca, CCCD, số điện thoại; không có thư điện tử", () => {
    const text = HELP_SECTIONS.map(sectionText).join("\n");
    expect(text).not.toMatch(/\d{7,}/);
    expect(text).not.toMatch(/[\w.]+@[\w.]+/);
  });

  it("khung mở đúng mục của màn, tìm không phân biệt dấu, Esc đóng", async () => {
    expect(sectionForScreen(helpFor("TINH"), "reports")).toBe("bao-cao");
    expect(sectionForScreen(helpFor("TINH"), "nothing")).toBe("gioi-thieu");
    const onClose = vi.fn();
    const el = await render(<HelpPanel tier="TINH" screen="reports" onClose={onClose} />);
    expect(el.querySelector('nav[aria-label="Mục lục hướng dẫn"] [aria-current="true"]')?.textContent).toBe("Báo cáo và tệp xuất");
    expect(el.querySelector('[data-help-id="a6"]')).toBeNull();
    const input = el.querySelector<HTMLInputElement>('input[aria-label="Tìm trong hướng dẫn"]')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(input, "phu luc 4");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const shown = [...el.querySelectorAll("[data-help-id]")].map((s) => s.getAttribute("data-help-id"));
    expect(shown).toEqual(["bat-dau", "bao-cao"]);
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(onClose).toHaveBeenCalled();
  });

  it("nút Góp ý mở hộp thoại có nút Hướng dẫn sử dụng", async () => {
    const bridge = { call: vi.fn(), on: () => () => {} } as unknown as Bridge;
    const onHelp = vi.fn();
    const el = await render(<FeedbackButton bridge={bridge} wide onHelp={onHelp} />);
    await act(async () => el.querySelector("button")!.click());
    const help = [...document.querySelectorAll("button")].find((b) => b.textContent === "Hướng dẫn sử dụng")!;
    expect(help).toBeTruthy();
    await act(async () => help.click());
    expect(onHelp).toHaveBeenCalledOnce();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(bridge.call).not.toHaveBeenCalled();
  });
});

it.each(["tier", "rail", "feedback", "F1"])("E02 mở hướng dẫn từ %s", async source => {
  const bridge = { call: vi.fn(), on: () => () => {} } as unknown as Bridge;
  const el = await render(source === "tier" ? <HelpEntry /> : <HelpEntry bridge={bridge} wide={false} tier="TW" screen="reports" />);
  if (source === "F1") {
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "F1" })); });
  } else if (source === "feedback") {
    await act(async () => el.querySelector<HTMLButtonElement>('[aria-label="Góp ý"]')!.click());
    await act(async () => [...document.querySelectorAll("button")].find(b => b.textContent === "Hướng dẫn sử dụng")!.click());
  } else {
    await act(async () => el.querySelector<HTMLButtonElement>('[aria-label="Hướng dẫn"]')!.click());
  }
  expect(document.querySelector('[data-help-id="bat-dau"]')).toBeTruthy();
  expect(document.body.textContent).toContain("Hướng dẫn sử dụng");
});
