// Cầu nối giữa giao diện và C# (thiết kế mục 12.1): tin nhắn JSON qua window.external của Photino.
// Yêu cầu: { id, method, params } → trả lời: { id, result } hoặc { id, error }. Sự kiện: { event, payload }.

export type BridgeError = { code: string; message: string };

type Reply = { id: number; result?: unknown; error?: BridgeError };
type EventMessage = { event: string; payload?: unknown };

export type Transport = {
  send(message: string): void;
  onMessage(handler: (message: string) => void): void;
};

declare global {
  interface External {
    sendMessage?(message: string): void;
    receiveMessage?(handler: (message: string) => void): void;
  }
}

export class BridgeRequestError extends Error {
  readonly code: string;

  constructor(error: BridgeError) {
    super(error.message);
    this.code = error.code;
  }
}

export function photinoTransport(): Transport | null {
  const ext = window.external;
  if (typeof ext?.sendMessage !== "function" || typeof ext.receiveMessage !== "function") return null;
  return {
    send: (message) => ext.sendMessage!(message),
    onMessage: (handler) => ext.receiveMessage!(handler),
  };
}

export function createBridge(transport: Transport, timeoutMs = 30_000) {
  let nextId = 1;
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (reason: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  const listeners = new Map<string, Set<(payload: unknown) => void>>();

  transport.onMessage((raw) => {
    let message: Reply | EventMessage;
    try {
      message = JSON.parse(raw) as Reply | EventMessage;
    } catch {
      return;
    }

    if ("event" in message) {
      listeners.get(message.event)?.forEach((listener) => listener(message.payload));
      return;
    }

    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new BridgeRequestError(message.error));
    else entry.resolve(message.result);
  });

  return {
    /** `wait: "unbounded"` cho lệnh chờ người dùng (hộp thoại chọn tệp): không tự hết thời gian chờ. */
    call<T>(method: string, params?: unknown, options?: { wait?: "unbounded" }): Promise<T> {
      const id = nextId++;
      return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(
          () => {
            pending.delete(id);
            reject(new BridgeRequestError({ code: "timeout", message: `Hết thời gian chờ: ${method}` }));
          },
          options?.wait === "unbounded" ? 2_147_483_647 : timeoutMs,
        );
        pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
        transport.send(JSON.stringify({ id, method, params: params ?? null }));
      });
    },
    on(event: string, listener: (payload: unknown) => void): () => void {
      const set = listeners.get(event) ?? new Set();
      set.add(listener);
      listeners.set(event, set);
      return () => set.delete(listener);
    },
  };
}

export type Bridge = ReturnType<typeof createBridge>;
