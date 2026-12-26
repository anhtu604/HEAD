import { useLayoutEffect, useRef, useState } from "react";

/**
 * Bề rộng vẽ của biểu đồ rộng: bằng chỗ thật có trên màn, tối đa là bề rộng thiết kế. Nếu luôn vẽ ở bề rộng thiết kế rồi
 * để SVG tự co, chữ 10 px chỉ còn 7,5 px khi cửa sổ hẹp. Dưới `min` thì chịu co, vì các cột không còn đủ chỗ.
 */
export function useFitWidth(design: number, min = 560) {
  const ref = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(design);
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      const room = Math.round(svg.getBoundingClientRect().width);
      if (room > 0) setWidth(Math.min(design, Math.max(min, room)));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(svg);
    return () => watch.disconnect();
  }, [design, min]);
  return { ref, width };
}
