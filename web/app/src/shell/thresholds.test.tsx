import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { Bridge } from "../bridge";
import { mockThresholds } from "../dev/mockTt05";
import { parseThreshold } from "../work/thresholds";
import { ThresholdsCard } from "./ThresholdsCard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, el: HTMLElement;
afterEach(async () => { await act(async () => root.unmount()); el.remove(); });

async function open(start: Record<string, number> = {}, problems: string[] = [], refuse = false) {
  let own = start, told = problems;
  const call = vi.fn(async (method: string, p?: { reset?: boolean; values?: Record<string, number> }) => {
    if (method === "tt05.setThresholds") {
      if (refuse) throw new Error("Không ghi được cài đặt.");
      own = p?.reset ? {} : { ...own, ...p?.values };
      told = [];
    }
    return mockThresholds(own, told);
  });
  el = document.body.appendChild(document.createElement("div"));
  root = createRoot(el);
  await act(async () => root.render(<ThresholdsCard bridge={{ call } as unknown as Bridge} />));
  return call;
}
const button = (name: string, from: ParentNode = el) => [...from.querySelectorAll("button")].find(b => b.textContent === name || b.getAttribute("aria-label") === name)!;
const click = (b: HTMLElement) => act(async () => b.click());
const type = (code: string, value: string) => act(async () => {
  const input = el.querySelector<HTMLInputElement>("#nguong-" + code)!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

it("hiện sáu ngưỡng mặc định; số tối thiểu chỉ để đọc", async () => {
  await open();
  expect(el.querySelectorAll("input")).toHaveLength(6);
  expect(el.textContent).toContain("B4-08 · Mặc định 90%");
  expect(el.textContent).toContain("Chỉ xét khi có từ 20 người đầu kỳ. Đơn vị ít hơn không được cảnh báo, cần tự xem.");
  expect(el.textContent).toContain("Chỉ xét khi quý trước có từ 30. Đơn vị ít hơn không được cảnh báo");
  expect(el.textContent).toContain("Tất cả ngưỡng đang ở mức mặc định.");
  expect(button("Lưu").disabled && button("Khôi phục mặc định").disabled).toBe(true);
});

it("chỉ gửi ngưỡng vừa sửa, rồi khôi phục được", async () => {
  const call = await open({ "K-01": 40 });
  expect(el.textContent).toContain("1/6 ngưỡng khác mặc định.");
  await type("B4-08", "92,5");
  expect(el.textContent).toContain("Khác mặc định, chưa lưu");
  await click(button("Lưu"));
  expect(call).toHaveBeenLastCalledWith("tt05.setThresholds", { values: { "B4-08": 92.5 } });
  expect(el.textContent).toContain("Đã lưu ngưỡng. Màn Kiểm tra số liệu, tệp kết quả kiểm tra và Word tuyến Viện, Trung ương dùng ngưỡng mới.");
  expect(el.textContent).toContain("2/6 ngưỡng khác mặc định. Tệp kết quả kiểm tra và Word tuyến Viện, Trung ương xuất từ máy này ghi rõ điều đó.");
  await click(button("Khôi phục mặc định"));
  const box = document.querySelector('[role="dialog"]')!;
  expect(box.textContent).toContain("92,5% → 90%");
  expect(box.textContent).toContain("40% → 50%");
  expect(call).toHaveBeenCalledTimes(2);
  await click(button("Khôi phục mặc định", box));
  expect(call).toHaveBeenLastCalledWith("tt05.setThresholds", { reset: true });
  expect(el.textContent).toContain("Tất cả ngưỡng đang ở mức mặc định.");
});

it("ô sai thì không lưu được và nói cách sửa", async () => {
  await open();
  await type("B4-08", "120");
  await type("B3-06", "");
  expect(el.textContent).toContain("Nhập từ 0,1 đến 100, tối đa hai chữ số lẻ.");
  expect(el.textContent).toContain("Bấm “Về mặc định” để lấy lại 10%.");
  expect(el.textContent).toContain("Sửa 2 ô báo lỗi rồi mới lưu được.");
  await type("B4-09", "4");
  expect(button("Lưu").disabled).toBe(true);
  for (const b of [...el.querySelectorAll("button")].filter(b => b.textContent === "Về mặc định")) await click(b);
  expect(el.querySelectorAll("[role=alert]")).toHaveLength(0);
});

it("ngưỡng đã lưu bị hỏng thì báo và cho khôi phục", async () => {
  await open({}, ["Ngưỡng đã lưu của B4-08 không hợp lệ."]);
  expect(el.querySelector("[role=alert]")!.textContent).toBe("Ngưỡng đã lưu của B4-08 không hợp lệ.");
  expect(button("Khôi phục mặc định").disabled).toBe(false);
});

it("lưu lỗi thì giữ số vừa nhập", async () => {
  await open({}, [], true);
  await type("B4-08", "95");
  await click(button("Lưu"));
  expect(el.textContent).toContain("Không ghi được cài đặt.");
  expect(el.querySelector<HTMLInputElement>("#nguong-B4-08")!.value).toBe("95");
});

it("đọc số nhập", () => {
  expect(["0,1", "0.1", "100", " 99,55 "].map(parseThreshold)).toEqual([0.1, 0.1, 100, 99.55]);
  for (const t of ["0", "0,05", "100,1", "1,234", "-5", "5%", "1e1", ""]) expect(parseThreshold(t)).toBeUndefined();
});
