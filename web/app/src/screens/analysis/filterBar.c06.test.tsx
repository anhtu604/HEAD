import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { mockAnalysis } from "../../dev/mockAnalysis";
import { CheckList, type CheckGroupOption, type CheckOption } from "../../ui/PillMenu";
import { ETHNICITY_GROUP, emptyQuery, type AnalysisQuery } from "../../work/analysis";
import type { TierSelection } from "../../work/work";
import { FilterBar } from "./FilterBar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TIER: TierSelection = {
  id: "TINH",
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
  label: "Tuyến Tỉnh / Thành phố",
  shortLabel: "Tuyến tỉnh",
  areaLabel: "Tỉnh An Hòa",
};

const DATASET = { fileName: "GSCB_AnHoa_30112026.xlsx", exportDate: "2026-11-30", rowCount: 9126 };

let container: HTMLDivElement | null = null;
let root: Root | null = null;

async function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(node);
  });
  return container;
}

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
    root = null;
  }
  container?.remove();
  container = null;
});

function ControlledCheckList({
  label,
  options,
  initial = [],
  onEmit,
  searchAlways,
  groupOption,
}: {
  label: string;
  options: CheckOption[];
  initial?: string[];
  onEmit: (v: string[]) => void;
  searchAlways?: boolean;
  groupOption?: CheckGroupOption;
}) {
  const [selected, setSelected] = useState<string[]>(initial);
  return (
    <CheckList
      label={label}
      options={options}
      selected={selected}
      searchAlways={searchAlways}
      groupOption={groupOption}
      onChange={(v) => {
        setSelected(v);
        onEmit(v);
      }}
    />
  );
}

function ControlledFilterBar({ initial }: { initial?: AnalysisQuery }) {
  const [query, setQuery] = useState<AnalysisQuery>(initial ?? emptyQuery());
  const result = mockAnalysis(query, TIER, DATASET);
  return (
    <FilterBar
      result={result}
      query={query}
      withPeriod
      update={(change) => setQuery((q) => ({ ...q, ...change }))}
    />
  );
}

it("LECH24 giữ lựa chọn rỗng qua đóng mở và gửi đúng tập chọn", async () => {
  const sent: AnalysisQuery[] = [];
  function Controlled() {
    const [query, setQuery] = useState(emptyQuery);
    // Cho cầu nối phản hồi trễ để kiểm tra nhãn và ô chọn theo truy vấn vừa gửi.
    return <FilterBar result={mockAnalysis(emptyQuery(), TIER, DATASET)} query={query} update={(change) => {
      const next = { ...query, ...change };
      sent.push(JSON.parse(JSON.stringify(next)) as AnalysisQuery);
      setQuery(next);
    }} />;
  }

  const el = await render(<Controlled />);
  const pill = () => el.querySelector<HTMLButtonElement>('button[aria-label^="Giới tính:"]')!;
  const boxes = () => Array.from(el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  await act(async () => pill().click());
  expect(boxes().length).toBeGreaterThan(2);
  await act(async () => boxes()[0]!.click());
  expect(sent.at(-1)?.filter.sex).toEqual([]);
  expect(pill().getAttribute("aria-label")).toBe("Giới tính: 0 mục");
  expect(boxes().every((box) => !box.checked)).toBe(true);
  await act(async () => pill().click());
  expect(boxes()).toHaveLength(0);
  await act(async () => pill().click());
  expect(boxes().every((box) => !box.checked)).toBe(true);

  const one = boxes().find((box) => box.getAttribute("aria-label") === "Nam")!;
  await act(async () => one.click());
  expect(sent.at(-1)?.filter.sex).toEqual(["Nam"]);
  expect(boxes().slice(1).filter((box) => box.checked)).toHaveLength(1);
  expect(pill().getAttribute("aria-label")).toBe("Giới tính: Nam");
});

describe("C06: CheckList Chọn tất cả, HTCT và Bộ lọc nâng cao", () => {
  it("CheckList có ô Chọn tất cả ở đầu, trạng thái nửa chọn, bỏ chọn từng mục và gửi [] khi đủ hoặc rỗng", async () => {
    const emits: string[][] = [];
    const options: CheckOption[] = [
      { value: "Còn sống", label: "Còn sống" },
      { value: "Tử vong", label: "Tử vong" },
      { value: "Tử vong không rõ ngày", label: "Tử vong không rõ ngày" },
    ];
    const el = await render(<ControlledCheckList label="Tình trạng sống" options={options} onEmit={(v) => emits.push(v)} />);

    const checkboxes = () => Array.from(el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    // Ban đầu selected=[] -> Chọn tất cả + cả 3 mục đều đánh dấu, không nửa chọn.
    expect(checkboxes()).toHaveLength(4);
    expect(checkboxes()[0]!.checked).toBe(true);
    expect(checkboxes()[0]!.indeterminate).toBe(false);
    expect(checkboxes().slice(1).every((c) => c.checked)).toBe(true);

    // Bỏ chọn "Tử vong không rõ ngày" -> gửi 2 mục còn lại, Chọn tất cả sang nửa chọn.
    await act(async () => {
      checkboxes()[3]!.click();
    });
    expect(emits.at(-1)).toEqual(["Còn sống", "Tử vong"]);
    expect(checkboxes()[0]!.checked).toBe(false);
    expect(checkboxes()[0]!.indeterminate).toBe(true);

    // Bấm "Chọn tất cả" khi đang nửa chọn -> đánh dấu toàn bộ, gửi [] để không thu hẹp (giữ LifeState.Out).
    await act(async () => {
      checkboxes()[0]!.click();
    });
    expect(emits.at(-1)).toEqual([]);
    expect(checkboxes()[0]!.checked).toBe(true);
    expect(checkboxes()[0]!.indeterminate).toBe(false);
    expect(checkboxes().slice(1).every((c) => c.checked)).toBe(true);

    // Bỏ chọn từng mục ngay sau khi bấm "Chọn tất cả" vẫn hoạt động mượt.
    await act(async () => {
      checkboxes()[1]!.click();
    });
    expect(emits.at(-1)).toEqual(["Tử vong", "Tử vong không rõ ngày"]);
    expect(checkboxes()[0]!.indeterminate).toBe(true);

    // Bấm "Chọn tất cả" khi đang chọn đủ -> bỏ chọn toàn bộ trên UI, vẫn gửi [].
    await act(async () => {
      checkboxes()[0]!.click();
    });
    expect(emits.at(-1)).toEqual([]);
    await act(async () => {
      checkboxes()[0]!.click();
    });
    expect(emits.at(-1)).toEqual([]);
    expect(checkboxes().every((c) => !c.checked)).toBe(true);

    // Chọn 1 mục từ trạng thái 0 ô -> chỉ gửi 1 mục đó.
    await act(async () => {
      checkboxes()[2]!.click();
    });
    expect(emits.at(-1)).toEqual(["Tử vong"]);
    expect(checkboxes()[0]!.indeterminate).toBe(true);
  });

  it("CheckList đồng bộ đúng nhóm Dân tộc thiểu số khi chọn và bỏ chọn thành viên", async () => {
    const emits: string[][] = [];
    const options: CheckOption[] = [
      { value: "Kinh", label: "Kinh" },
      { value: "Dân tộc thiểu số", label: "Dân tộc thiểu số" },
      { value: "Ba Na", label: "Ba Na" },
      { value: "Hoa", label: "Hoa" },
      { value: "Không rõ", label: "Không rõ" },
    ];
    const el = await render(
      <ControlledCheckList
        label="Dân tộc"
        options={options}
        initial={["Kinh"]}
        groupOption={ETHNICITY_GROUP}
        onEmit={(v) => emits.push(v)}
      />,
    );

    const byLabel = (name: string) => el.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!;

    // Chọn "Dân tộc thiểu số" -> tự đánh dấu cả "Ba Na" và "Hoa".
    await act(async () => {
      byLabel("Dân tộc thiểu số").click();
    });
    expect(emits.at(-1)).toEqual(["Kinh", "Dân tộc thiểu số", "Ba Na", "Hoa"]);
    expect(byLabel("Ba Na").checked).toBe(true);
    expect(byLabel("Hoa").checked).toBe(true);

    // Bỏ chọn "Hoa" -> tự bỏ luôn "Dân tộc thiểu số" để không lọc nhầm toàn bộ thiểu số.
    await act(async () => {
      byLabel("Hoa").click();
    });
    expect(emits.at(-1)).toEqual(["Kinh", "Ba Na"]);
    expect(byLabel("Dân tộc thiểu số").checked).toBe(false);
    expect(byLabel("Ba Na").checked).toBe(true);
  });

  it("FilterBar đổi nhãn HTCT kèm chú thích và mở Bộ lọc nâng cao đủ 7 bộ lọc, 2 bộ lọc cơ sở có ô tìm", async () => {
    const el = await render(<ControlledFilterBar />);
    const text = () => el.textContent ?? "";

    // Nhãn HTCT kèm tooltip chú thích; mở HTCT thấy chú thích đầy đủ.
    expect(text()).toContain("HTCT");
    expect(text()).not.toContain("Cư trú");
    const htctBtn = el.querySelector<HTMLButtonElement>('button[aria-label^="HTCT:"]')!;
    expect(htctBtn.title).toBe("Hiện trạng cư trú theo tỉnh hiện tại");
    await act(async () => {
      htctBtn.click();
    });
    expect(text()).toContain("Hiện trạng cư trú theo tỉnh hiện tại");

    // Bộ lọc nâng cao mặc định thu gọn; bấm mở hiện đủ 7 bộ lọc.
    const advBtn = Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes("Bộ lọc nâng cao"))!;
    expect(advBtn.getAttribute("aria-expanded")).toBe("false");
    expect(text()).not.toContain("Đường lây");

    await act(async () => {
      advBtn.click();
    });
    expect(advBtn.getAttribute("aria-expanded")).toBe("true");
    for (const label of ["Đường lây", "Dân tộc", "Tình trạng sống", "Tình trạng ARV", "AIDS", "Cơ sở XNKĐ", "Cơ sở điều trị"]) {
      expect(text()).toContain(label);
    }

    // Hai bộ lọc cơ sở (chỉ 5 mục <= 8) vẫn luôn có ô tìm kiếm.
    for (const [caption, ariaSearch] of [
      ["Cơ sở XNKĐ", "Tìm trong cơ sở xnkđ"],
      ["Cơ sở điều trị", "Tìm trong cơ sở điều trị"],
    ] as const) {
      const btn = el.querySelector<HTMLButtonElement>(`button[aria-label^="${caption}:"]`)!;
      await act(async () => {
        btn.click();
      });
      expect(el.querySelector(`input[aria-label="${ariaSearch}"]`)).not.toBeNull();
    }
  });
});
