// Ghép nối: một truy vấn (ngày chốt, tỉnh tham chiếu) dùng chung cho màn Ghép nối HMED và Tử vong A6; đổi tệp hoặc tuyến thì
// ghép lại từ đầu. Chuỗi 95-95-95 (tuyến tỉnh) tính lại theo bộ lọc riêng, không ghép lại.
import { useCallback, useEffect, useRef, useState } from "react";
import { BridgeRequestError, type Bridge } from "../bridge";
import { emptyCascadeFilters, emptyLinkQuery, type CascadeFilters, type CascadeReply, type LinkQuery, type LinkResult } from "./link";

export type LinkError = { code: string; message: string };

/** <paramref name="key"/>: khóa của tập tệp và tuyến đang dùng; <paramref name="dataCutoff"/>: ngày chốt của HIV INFO (rỗng là mặc định). */
export function useLink(bridge: Bridge, key: string, enabled: boolean, dataCutoff: string) {
  const [query, setQuery] = useState<LinkQuery>(emptyLinkQuery);
  const [result, setResult] = useState<LinkResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<LinkError | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    setQuery(emptyLinkQuery());
    setResult(null);
    setError(null);
  }, [key]);

  useEffect(() => {
    if (!enabled) return;
    const mine = ++seq.current;
    setBusy(true);
    bridge
      .call<LinkResult>("link.run", { cutoff: query.cutoff ?? "", localProvince: query.localProvince, dataCutoff }, { wait: "unbounded" })
      .then((r) => {
        if (mine !== seq.current) return;
        setResult(r);
        setError(null);
      })
      .catch((e: unknown) => {
        if (mine !== seq.current) return;
        setResult(null);
        setError({ code: e instanceof BridgeRequestError ? e.code : "", message: e instanceof Error ? e.message : String(e) });
      })
      .finally(() => {
        if (mine === seq.current) setBusy(false);
      });
  }, [bridge, key, enabled, query, dataCutoff]);

  const update = useCallback((change: Partial<LinkQuery>) => setQuery((q) => ({ ...q, ...change })), []);
  return { query, update, result, busy, error, retry: () => setQuery((q) => ({ ...q })) };
}

/** Chuỗi 95-95-95 theo bộ lọc và số ước tính; chạy lại khi kết quả ghép đổi. */
export function useCascade(bridge: Bridge, link: LinkResult | null, query: LinkQuery, dataCutoff: string) {
  const [filters, setFilters] = useState<CascadeFilters>(emptyCascadeFilters);
  const [estimate, setEstimate] = useState("");
  const [reply, setReply] = useState<CascadeReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const enabled = link?.tier.cascade === true;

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
