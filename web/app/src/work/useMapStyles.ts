import { useCallback, useEffect, useState } from "react";
import type { Bridge } from "../bridge";
import { defaultStyles, MAP_STYLE_KEYS, mapStylePref, parseStyle, type MapStyle, type MapStyleKey, type MapStyles } from "./mapStyle";

/**
 * Màu và thang đo của ba kiểu bản đồ (D11), đọc từ prefs của tài khoản khi mở; đổi thì lưu ngay (C# kiểm lại, sai thì giữ
 * kiểu cũ và báo lỗi qua <c>error</c>).
 */
export function useMapStyles(bridge: Bridge) {
  const [styles, setStyles] = useState<MapStyles>(defaultStyles);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    for (const key of MAP_STYLE_KEYS) {
      bridge
        .call<unknown>("prefs.get", { key: mapStylePref(key) })
        .then((v) => {
          if (live && v != null) setStyles((s) => ({ ...s, [key]: parseStyle(key, v) }));
        })
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [bridge]);
  const set = useCallback(
    (key: MapStyleKey, style: MapStyle) => {
      bridge
        .call("prefs.set", { key: mapStylePref(key), value: JSON.stringify(style) })
        .then(() => {
          setStyles((s) => ({ ...s, [key]: style }));
          setError(null);
        })
        .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    },
    [bridge],
  );
  return { styles, set, error };
}
