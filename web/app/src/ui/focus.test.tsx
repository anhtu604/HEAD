// Bàn phím: hộp thoại giữ và trả tiêu điểm, nhóm lựa chọn đi bằng mũi tên.
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dialog, Segmented, Tabs } from "./controls";
import { MAIN_ID, isModalOpen } from "./focus";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
async function render(node: React.ReactNode) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root!.render(node));
}
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  document.body.innerHTML = "";
});

const at = () => document.activeElement?.textContent;
const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!;
const press = (key: string, shiftKey = false) =>
  act(async () => {
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true }));
  });
const click = (name: string) =>
  act(async () => {
    button(name).focus();
    button(name).click();
  });

function Page({ keepOpener = true }: { keepOpener?: boolean }) {
  const [open, setOpen] = useState(false);
  const [inner, setInner] = useState(false);
  return (
    <main id={MAIN_ID} tabIndex={-1}>
      {keepOpener || !open ? <button onClick={() => setOpen(true)}>Mở</button> : null}
      {open ? (
        <Dialog title="Ngoài" onClose={() => setOpen(false)}>
          <button onClick={() => setInner(true)}>Đầu</button>
          <button disabled>Tắt</button>
          <button onClick={() => setOpen(false)}>Cuối</button>
          {inner ? (
            <Dialog title="Trong">
              <button onClick={() => setInner(false)}>Xong</button>
            </Dialog>
          ) : null}
        </Dialog>
      ) : null}
    </main>
  );
}

describe("tiêu điểm của hộp thoại", () => {
  it("mở thì vào khung, Tab đi vòng bên trong, đóng thì về nút đã mở", async () => {
    await render(<Page />);
    await click("Mở");
    expect(document.activeElement?.getAttribute("role")).toBe("dialog");
    expect(isModalOpen()).toBe(true);
    await press("Tab");
    expect(at()).toBe("Đầu");
    await press("Tab", true);
    expect(at()).toBe("Cuối");
    await press("Tab");
    expect(at()).toBe("Đầu");
    await click("Cuối");
    expect(at()).toBe("Mở");
    expect(isModalOpen()).toBe(false);
  });

  it("hộp thoại chồng nhau: chỉ cái trên cùng giữ tiêu điểm, đóng thì về cái dưới", async () => {
    await render(<Page />);
    await click("Mở");
    await click("Đầu");
    await press("Tab");
    await press("Tab");
    expect(at()).toBe("Xong");
    await click("Xong");
    expect(at()).toBe("Đầu");
  });

  it("nút mở không còn thì tiêu điểm về nội dung chính, không rơi ra trang", async () => {
    await render(<Page keepOpener={false} />);
    await click("Mở");
    await click("Cuối");
    expect(document.activeElement?.id).toBe(MAIN_ID);
  });

  it("hộp thoại dưới (không chứa cái trên) không kéo tiêu điểm khi đang ở giữa cái trên", async () => {
    await render(
      <>
        <Dialog title="Dưới">
          <button>D</button>
        </Dialog>
        <Dialog title="Trên">
          <button>1</button>
          <button>2</button>
          <button>3</button>
        </Dialog>
      </>,
    );
    button("2").focus();
    await press("Tab");
    expect(at()).toBe("2");
  });
});

describe("nhóm lựa chọn", () => {
  it("Tab chỉ dừng ở mục đang chọn; mũi tên chuyển tiêu điểm mà không chọn", async () => {
    const onChange = vi.fn();
    await render(<Segmented label="Kỳ" value="b" onChange={onChange} options={[{ value: "a", label: "A" }, { value: "b", label: "B" }, { value: "c", label: "C" }]} />);
    expect(["A", "B", "C"].map((n) => button(n).tabIndex)).toEqual([-1, 0, -1]);
    button("B").focus();
    await press("ArrowRight");
    expect(at()).toBe("C");
    await press("ArrowRight");
    expect(at()).toBe("A");
    await press("End");
    expect(at()).toBe("C");
    expect(onChange).not.toHaveBeenCalled();
    await click("C");
    expect(onChange).toHaveBeenCalledWith("c");
  });

  it("hàng thẻ con: Tab dừng ở thẻ đang mở, mũi tên chuyển thẻ mà chưa mở", async () => {
    const onChange = vi.fn();
    await render(<Tabs label="Màn" value="a" onChange={onChange} options={[["a", "A"], ["b", "B"]]} />);
    expect(["A", "B"].map((n) => button(n).tabIndex)).toEqual([0, -1]);
    button("A").focus();
    await press("ArrowRight");
    expect(at()).toBe("B");
    expect(onChange).not.toHaveBeenCalled();
    await click("B");
    expect(onChange).toHaveBeenCalledWith("b");
  });
});
