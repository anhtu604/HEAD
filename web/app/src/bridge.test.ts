import { BridgeRequestError, createBridge, type Transport } from "./bridge";

function fakeTransport() {
  let handler: (message: string) => void = () => {};
  const sent: string[] = [];
  const transport: Transport = {
    send: (message) => sent.push(message),
    onMessage: (h) => {
      handler = h;
    },
  };
  return { transport, sent, deliver: (message: unknown) => handler(JSON.stringify(message)) };
}

describe("bridge", () => {
  it("matches replies to requests by id", async () => {
    const fake = fakeTransport();
    const bridge = createBridge(fake.transport);
    const first = bridge.call<string>("a");
    const second = bridge.call<string>("b", { x: 1 });
    expect(JSON.parse(fake.sent[1]!)).toEqual({ id: 2, method: "b", params: { x: 1 } });
    fake.deliver({ id: 2, result: "B" });
    fake.deliver({ id: 1, result: "A" });
    await expect(first).resolves.toBe("A");
    await expect(second).resolves.toBe("B");
  });

  it("rejects with the error code from C#", async () => {
    const fake = fakeTransport();
    const bridge = createBridge(fake.transport);
    const call = bridge.call("x");
    fake.deliver({ id: 1, error: { code: "locked", message: "Phiên đã khóa" } });
    await expect(call).rejects.toBeInstanceOf(BridgeRequestError);
    await expect(call).rejects.toMatchObject({ code: "locked" });
  });

  it("delivers events to listeners", () => {
    const fake = fakeTransport();
    const bridge = createBridge(fake.transport);
    const seen: unknown[] = [];
    const off = bridge.on("session.locked", (payload) => seen.push(payload));
    fake.deliver({ event: "session.locked", payload: { reason: "idle" } });
    off();
    fake.deliver({ event: "session.locked", payload: { reason: "again" } });
    expect(seen).toEqual([{ reason: "idle" }]);
  });

  it("times out when C# does not answer", async () => {
    vi.useFakeTimers();
    const fake = fakeTransport();
    const bridge = createBridge(fake.transport, 1000);
    const call = bridge.call("slow");
    vi.advanceTimersByTime(1001);
    await expect(call).rejects.toMatchObject({ code: "timeout" });
    vi.useRealTimers();
  });
});
