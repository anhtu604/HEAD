import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ColumnMapping, type MappingView } from "./ColumnMapping";

const view: MappingView = {
  pending: "test", fileName: "mau.csv", missing: ["dx"], rows: 10,
  columns: [
    { name: "Tỉnh HT", filled: 10, areaShare: 1 },
    { name: "Xã HT", filled: 10, areaShare: 1 },
    { name: "Ngày lấy mẫu KĐ", filled: 9, dateShare: 0.4 },
  ],
  fields: [
    { key: "province", label: "Tỉnh/TP hiện tại", group: "required", required: true, column: "Tỉnh HT" },
    { key: "commune", label: "Xã/Phường hiện tại", group: "required", required: true, column: "Xã HT" },
    { key: "dx", label: "Ngày XNKĐ", group: "required", required: true, column: "" },
    { key: "death", label: "Ngày tử vong", group: "recommended", required: false, column: "" },
    { key: "screeningFacility", label: "Nơi sàng lọc", group: "other", required: false, column: "" },
  ],
};

const cleanup: (() => void)[] = [];
afterEach(() => cleanup.splice(0).forEach(dispose => dispose()));

async function mount() {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const submit = vi.fn(async () => {});
  cleanup.push(() => { act(() => root.unmount()); document.body.innerHTML = ""; });
  await act(async () => root.render(<ColumnMapping view={view} onCancel={() => {}} onSubmit={submit} />));
  const button = (name: string) => [...document.querySelectorAll("button")].find(b => b.textContent?.trim() === name)!;
  return { submit, button };
}

it("LECH-40 yêu cầu cột ngày, hiện gợi ý số đếm và không cho dùng trùng cột", async () => {
  const { button, submit } = await mount();
  const input = document.querySelector<HTMLSelectElement>('select[aria-label="Ngày XNKĐ"]')!;
  expect(document.body.textContent).toContain("Bắt buộc");
  expect(document.body.textContent).toContain("Nên có");
  expect(button("Nạp với cách ghép này").disabled).toBe(true);
  expect([...input.options].find(o => o.value === "Tỉnh HT")?.disabled).toBe(true);
  await act(async () => {
    input.value = "Ngày lấy mẫu KĐ";
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(document.body.textContent).toContain("9/10 ô có giá trị");
  expect(document.body.textContent).toContain("40% ô đọc được ngày");
  await act(async () => button("Hiện các trường khác").click());
  expect(document.body.textContent).toContain("Nơi sàng lọc");
  await act(async () => button("Nạp với cách ghép này").click());
  expect(submit).toHaveBeenCalledWith([{ column: "Ngày lấy mẫu KĐ", field: "dx" }], true, false);
});

it("cho nạp tiếp khi chỉ thiếu Ngày XNKĐ", async () => {
  const { button, submit } = await mount();
  await act(async () => button("Nạp tiếp, không có cột này").click());
  expect(submit).toHaveBeenCalledWith([], true, true);
});
