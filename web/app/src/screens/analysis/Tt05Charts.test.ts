import { expect, it } from "vitest";
import { barLabels } from "./Tt05Charts";

it("Cột nào có số cũng có nhãn, nhãn không đè nhau và không nằm trong cột cao bên cạnh", () => {
  const values = [635, 24253, 16116], bw = 24, base = 200, height = (v: number) => v / 200;
  const y = barLabels(values, bw, height, base);
  expect(y.every(v => v !== undefined)).toBe(true);
  // Hai số rộng hơn cột nên chồng nhau theo chiều ngang: phải cách nhau theo chiều dọc.
  expect(Math.abs(y[1]! - y[2]!)).toBeGreaterThanOrEqual(11);
  expect(y[2]!).toBeLessThan(base - height(24253));
  // Thiếu số thì không có nhãn; số 0 vẫn có.
  expect(barLabels([undefined, 0], 40, height, base)).toEqual([undefined, base - 6]);
});
