// QĐ-T93: thông báo giữ lại bản cũ, màn đang lưu, lỗi ở màn mở khóa, hỏi trước khi bỏ tệp chạy cũ.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BridgeRequestError, type Bridge } from "../bridge";
import { Preparing, PREPARING_DELAY_MS } from "../screens/auth/Preparing";
import { Unlock } from "../screens/auth/Unlock";
import type { SessionStatus } from "../session/session";
import { archiveKeysText, type UpdateStatus } from "../work/update";
import { UpdateCard, UpdateNotices } from "./UpdateCard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DATA = "C:\\Users\\may-thu\\AppData\\Local\\HEAD";
const PATH = `${DATA}\\backup\\ban-cu\\2.0.3-20261228T094500Z`;
const BASE: UpdateStatus = {
  current: "2.1.0", installable: true, problem: null, hasKeys: true, hasSources: true, platform: "Windows", lastCheck: null, latest: null, staged: null,
  download: null, minimumRequired: null, last: null, canRollback: false, archive: null,
};
const LAST = { status: "confirmed" as const, from: "2.0.3", to: "2.1.0", notes: [] };

let root: Root;
let host: HTMLDivElement;
let calls: [string, unknown][];
const bridgeOf = (status: UpdateStatus, answer?: (method: string, p: unknown) => unknown) =>
  ({
    call: vi.fn(async (method: string, p?: unknown) => {
      calls.push([method, p]);
      return answer?.(method, p) ?? status;
    }),
    on: () => () => {},
  }) as unknown as Bridge;
const show = (node: React.ReactNode) => act(async () => root.render(node));
const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
const press = (text: string) => act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent === text)!.click());

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("Thông báo sau khi cập nhật", () => {
  it("nói bản cũ được giữ ở đâu rồi tự ẩn", async () => {
    await show(<UpdateNotices bridge={bridgeOf({ ...BASE, last: LAST, archive: { path: PATH, error: null, dataDirectory: DATA, keysFailed: 0 } })} />);
    expect(document.body.textContent).toContain("Đã cập nhật lên HEAD 2.1.0");
    expect(document.body.textContent).toContain(`Bản 2.0.3 được giữ trong ${PATH}.`);
    await wait(15_000);
    expect(document.body.textContent).toBe("");
    expect(calls.at(-1)?.[0]).toBe("update.ack");
  });

  it("không rõ số phiên bản thì ghi Bản cũ", async () => {
    await show(<UpdateNotices bridge={bridgeOf({ ...BASE, last: { ...LAST, from: "" }, archive: { path: PATH, error: null, dataDirectory: DATA, keysFailed: 0 } })} />);
    expect(document.body.textContent).toContain(`Bản cũ được giữ trong ${PATH}.`);
  });

  it("chưa giữ được thì nêu lý do, thư mục cần chép và không tự ẩn", async () => {
    await show(<UpdateNotices bridge={bridgeOf({ ...BASE, last: LAST, archive: { path: null, error: "disk", dataDirectory: DATA, keysFailed: 0 } })} />);
    await wait(60_000);
    const alert = document.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain("Chưa giữ được bản cũ: ổ đĩa không đủ chỗ trống.");
    expect(alert.textContent).toContain(DATA);
    await press("Đóng");
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it("bản lưu chưa đổi khóa thì báo dù không vừa cập nhật", async () => {
    await show(<UpdateNotices bridge={bridgeOf({ ...BASE, archive: { path: null, error: null, dataDirectory: DATA, keysFailed: 2 } })} />);
    expect(document.querySelector('[role="alert"]')!.textContent).toContain("Còn 2 bản lưu cũ chưa đổi khóa");
    expect(document.body.textContent).not.toContain("Đã cập nhật");
    expect(archiveKeysText(0)).toBe("");
  });

  it("không có gì để báo thì không hiện", async () => {
    await show(<UpdateNotices bridge={bridgeOf(BASE)} />);
    expect(document.body.textContent).toBe("");
  });
});

it("màn đang lưu chỉ hiện khi lâu, trước mốc 2 giây", async () => {
  expect(PREPARING_DELAY_MS).toBeLessThan(2000);
  await show(<Preparing />);
  expect(document.body.textContent).toBe("");
  await wait(PREPARING_DELAY_MS);
  expect(document.body.textContent).toContain("Đang lưu bản cũ");
});

it("màn mở khóa báo chưa giữ được bản cũ trước khi mở dữ liệu", async () => {
  const status = { state: "Locked", userName: "A", hasRecovery: false, passwordChangeRequired: false, idleMinutes: 15, resetPhrase: "", lastLockReason: null, lastLockedAt: null } as SessionStatus;
  await show(<Unlock bridge={bridgeOf(BASE)} status={{ ...status, archiveError: { error: "access", dataDirectory: DATA } }} onUnlocked={() => {}} />);
  expect(document.querySelector('[role="alert"]')!.textContent).toContain("không có quyền ghi");
  await show(<Unlock bridge={bridgeOf(BASE)} status={status} onUnlocked={() => {}} />);
  expect(document.querySelector('[role="alert"]')).toBeNull();
});

it("tệp chạy cũ chưa lưu được thì hỏi, đồng ý mới cập nhật tiếp", async () => {
  const staged = { version: "2.2.0", published: "2027-01-02T00:00:00Z", notes: [], size: 1, keyRole: "primary" as const, keyLabel: "khóa", origin: "network" as const, fileName: null };
  const bridge = bridgeOf({ ...BASE, staged }, (method, p) => {
    if (method === "update.apply" && !(p as { discardPrevious?: boolean })?.discardPrevious) throw new BridgeRequestError({ code: "update.previousKept", message: "" });
    return undefined;
  });
  await show(<UpdateCard bridge={bridge} host={null} />);
  const applies = () => calls.filter((c) => c[0] === "update.apply");
  await press([...document.querySelectorAll("button")].map((b) => b.textContent!).find((t) => t.includes("hởi động lại"))!);
  expect(document.body.textContent).toContain("Bỏ tệp chạy của bản cũ?");
  await press("Để sau");
  expect(applies()).toHaveLength(1);
  await press([...document.querySelectorAll("button")].map((b) => b.textContent!).find((t) => t.includes("hởi động lại"))!);
  await press("Vẫn cập nhật");
  expect(applies().at(-1)?.[1]).toEqual({ discardPrevious: true });
});
