import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import { mockReview } from "../../dev/mockReview";
import { emptyQuery } from "../../work/analysis";
import { ReviewCard } from "./ReviewCard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it.each(["XA", "TINH", "VIEN", "TW"] as const)("E04 chọn đúng bảng và quyền cho %s", async tier => {
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  const call = vi.fn(async (_method: string, p: { unit?: string }) => mockReview(tier, p.unit));
  const bridge = { call } as unknown as Bridge;
  try {
    await act(async () => root.render(<ReviewCard bridge={bridge} query={emptyQuery()} tier={tier} />));
    expect(el.textContent).toContain("Rà soát theo trách nhiệm");
    if (tier === "VIEN") {
      expect(el.textContent).toContain("Tỉnh cần hỗ trợ kỹ thuật");
      expect(el.textContent).toContain("Tỷ lệ vấn đề theo năm phát hiện");
      expect(el.textContent).not.toContain("Mã HIV INFO");
      expect(el.querySelector("input")).toBeNull();
    } else {
      if (tier !== "XA") {
        const check = el.querySelector<HTMLInputElement>('input[aria-label="Chọn tất cả"]')!;
        await act(async () => check.click());
        expect(el.querySelectorAll("tbody input:checked")).toHaveLength(4);
        await act(async () => el.querySelector<HTMLButtonElement>("tbody button")!.click());
      }
      expect(el.textContent).toContain("Mã HIV INFO");
      expect(el.textContent).toContain("Ngày ARV trước ngày XNKĐ");
    }
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
