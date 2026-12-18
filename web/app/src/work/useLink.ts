// Ghép nối: một truy vấn (ngày chốt, tỉnh tham chiếu) dùng chung cho màn Ghép nối HMED và Tử vong A6; đổi tệp hoặc tuyến thì
// ghép lại từ đầu. Chuỗi 95-95-95 (tuyến tỉnh) tính lại theo bộ lọc riêng, không ghép lại. Các danh sách lấy theo trang (link.rows)
// với đúng tham số của lần ghép đang xem.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BridgeRequestError, type Bridge } from "../bridge";
import {
  emptyCascadeFilters,
  emptyLinkQuery,
  type CascadeFilters,
  type CascadeReply,
  type LinkQuery,
  type LinkResult,
  type LinkRowTypes,
  type LinkRowsList,
  type LinkRowsReply,
  type LinkRunParams,
} from "./link";

export type LinkError = { code: string; message: string };

/** <paramref name="key"/>: khóa của tập tệp và tuyến đang dùng; <paramref name="dataCutoff"/>: ngày chốt của HIV INFO (rỗng là mặc định). */
export function useLink(bridge: Bridge, key: string, enabled: boolean, dataCutoff: string) {
  const [query, setQuery] = useState<LinkQuery>(emptyLinkQuery);
  const [run, setRun] = useState<{ result: LinkResult; params: LinkRunParams } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<LinkError | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    setQuery(emptyLinkQuery());
    setRun(null);
    setError(null);
  }, [key]);

  useEffect(() => {
    if (!enabled) return;
    const mine = ++seq.current;
    setBusy(true);
    const params: LinkRunParams = { cutoff: query.cutoff ?? "", localProvince: query.localProvince, dataCutoff };
    bridge
      .call<LinkResult>("link.run", params, { wait: "unbounded" })
      .then((r) => {
        if (mine !== seq.current) return;
        setRun({ result: r, params });
        setError(null);
      })
      .catch((e: unknown) => {
        if (mine !== seq.current) return;
        setRun(null);
        setError({ code: e instanceof BridgeRequestError ? e.code : "", message: e instanceof Error ? e.message : String(e) });
      })
      .finally(() => {
        if (mine === seq.current) setBusy(false);
      });
  }, [bridge, key, enabled, query, dataCutoff]);

  const update = useCallback((change: Partial<LinkQuery>) => setQuery((q) => ({ ...q, ...change })), []);
  const rows = useMemo<LinkRowsSource | null>(() => (run ? { bridge, params: run.params, result: run.result } : null), [bridge, run]);
  return { query, update, result: run?.result ?? null, rows, busy, error, retry: () => setQuery((q) => ({ ...q })) };
}

/** Nguồn của các danh sách: lần ghép đang xem (kết quả và tham số của nó). */
export type LinkRowsSource = { bridge: Bridge; params: LinkRunParams; result: LinkResult };

export const ROWS_PAGE = 50;

/**
 * Một danh sách của lần ghép đang xem, lấy dần từng trang 50 dòng (link.rows): đổi danh sách, bộ lọc hoặc lần ghép thì lấy lại
 * từ trang đầu; "Hiện thêm" lấy trang kế tiếp. Trả lời cũ (đã đổi bộ lọc) bị bỏ.
 */
export function useLinkRows<L extends LinkRowsList>(source: LinkRowsSource, list: L, filter: string) {
  const [state, setState] = useState<{ rows: LinkRowTypes[L][]; total: number | null; busy: boolean; error: string | null }>({
    rows: [],
    total: null,
    busy: true,
    error: null,
  });
  const seq = useRef(0);
  const { bridge, params, result } = source;

  const load = useCallback(
    (offset: number, mine: number) => {
      setState((s) => ({ ...s, busy: true, error: null }));
      bridge
        .call<LinkRowsReply<L>>("link.rows", { ...params, list, filter, offset, limit: ROWS_PAGE }, { wait: "unbounded" })
        .then((r) => {
          if (mine !== seq.current) return;
          setState((s) => ({ rows: offset === 0 ? r.rows : [...s.rows, ...r.rows], total: r.total, busy: false, error: null }));
        })
        .catch((e: unknown) => {
          if (mine === seq.current) setState((s) => ({ ...s, busy: false, error: e instanceof Error ? e.message : String(e) }));
        });
    },
    [bridge, params, list, filter],
  );

  useEffect(() => {
    const mine = ++seq.current;
    setState({ rows: [], total: null, busy: true, error: null });
    load(0, mine);
  }, [load, result]);

  const more = useCallback(() => load(state.rows.length, seq.current), [load, state.rows.length]);
  return { ...state, more };
}

/** Chuỗi 95-95-95 theo bộ lọc và số ước tính; chạy lại khi kết quả ghép đổi. */
export function useCascade(bridge: Bridge, link: LinkResult | null, query: LinkQuery, dataCutoff: string) {
  const [filters, setFilters] = useState<CascadeFilters>(emptyCascadeFilters);
  const [estimate, setEstimate] = useState("");
  const [reply, setReply] = useState<CascadeReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const enabled = link?.tier.cascade === true;

  // Tuyến Trung ương: đổi tỉnh tham chiếu thì lọc sẵn chuỗi 95-95-95 theo tỉnh đó ("Toàn quốc": bỏ lọc tỉnh). Tuyến tỉnh giữ
  // nguyên bộ lọc người dùng chọn.
  const referenceKey = link?.tier.reference ? (link.tier.provinceKey ?? "") : null;
  useEffect(() => {
    if (referenceKey === null) return;
    setFilters((f) => (f.province === referenceKey && f.residence === "current" ? f : { ...f, residence: "current", province: referenceKey, commune: "" }));
  }, [referenceKey]);

  useEffect(() => {
    if (!enabled || !link) return;
    const mine = ++seq.current;
    const timer = window.setTimeout(() => {
      bridge
        .call<CascadeReply>(
          "link.cascade",
          { cutoff: query.cutoff ?? "", localProvince: query.localProvince, dataCutoff, filters, estimate },
          { wait: "unbounded" },
        )
        .then((r) => {
          if (mine !== seq.current) return;
          setReply(r);
          setError(null);
        })
        .catch((e: unknown) => {
          if (mine === seq.current) setError(e instanceof Error ? e.message : String(e));
        });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [bridge, enabled, link, query, dataCutoff, filters, estimate]);

  const setFilter = useCallback((change: Partial<CascadeFilters>) => {
    setFilters((f) => {
      const next = { ...f, ...change };
      // Đổi địa bàn thì bỏ tỉnh, xã đã chọn; đổi tỉnh thì bỏ xã (populateFilters).
      if (change.residence !== undefined && change.residence !== f.residence) {
        next.province = "";
        next.commune = "";
      }
      if (change.province !== undefined && change.province !== f.province) next.commune = "";
      return next;
    });
  }, []);

  return { filters, setFilter, estimate, setEstimate, reply, error };
}
