// Rà soát gộp trùng giả cho chế độ xem thử (npm run dev): nhóm bịa, quyết định gỡ giữ trong bộ nhớ của trang.
import type { DedupGroup, DedupGroups, DedupStep, DedupStepFilter } from "../work/dedup";

type Tier = { id: string } | null;

const NAMES = ["Nguyễn Văn Hùng", "Trần Thị Mai", "Lê Quang Bình", "Phạm Thị Hoa", "Võ Minh Tâm", "Đặng Văn Lực", "Huỳnh Thị Lan"];
const COMMUNES = ["Phường An Lạc", "Xã Long Thạnh", "Phường Tân Phú", "Xã Bình Minh", "Phường Hòa Thuận"];
const FILLED = ["—", "Số điện thoại, Nghề nghiệp", "Dân tộc", "—", "Ngày điều trị ARV lần đầu"];
const STEPS: DedupStep[] = ["CCCD", "CCCD", "CMND", "XNKĐ", "CCCD", "CMND"];
const TOTAL = 57;

const initials = (name: string) => name.split(" ").map((w) => `${w[0]}.`).join(" ");
const maskCode = (code: string) => `${code.slice(0, 2)}*****${code.slice(-2)}`;
const date = (i: number) => `${String((i % 27) + 1).padStart(2, "0")}/${String((i % 12) + 1).padStart(2, "0")}/${2015 + (i % 11)}`;

function baseGroups(): DedupGroup[] {
  const out: DedupGroup[] = [];
  let src = 1204;
  for (let i = 0; i < TOTAL; i++) {
    const step = STEPS[i % STEPS.length]!;
    const size = i % 4 === 1 ? 3 : 2;
    const master = src;
    const members = Array.from({ length: size }, (_, j) => {
      const s = master + j * (37 + i);
      return {
        src: s,
        code: `BN${String(4100 + i * 7 + j).padStart(4, "0")}`,
        master: j === 0,
        dx: date(i + (step === "XNKĐ" ? 0 : j * 5)),
        updated: date(i * 3 + j),
        commune: COMMUNES[(i + j) % COMMUNES.length]!,
        filled: j === 0 ? "—" : FILLED[(i + j) % FILLED.length]!,
      };
    });
    src += 911 + i * 13;
    const name = NAMES[i % NAMES.length]!;
    const sex = i % 2 ? "Nữ" : "Nam";
    const birth = String(1970 + (i % 30));
    const id = step === "CCCD" ? `0790${birth.slice(2)}00${String(4127 + i).slice(-4)}` : `2${String(10000381 + i * 17)}`;
    out.push({
      id: `${step}|${master}`,
      index: 0,
      step,
      key: JSON.stringify({ name, sex, birth, id, dx: date(i) }),
      master,
      removed: members.slice(1).map((m) => m.src),
      members,
    });
  }
  return out;
}

export function createMockDedup() {
  const all = baseGroups();
  const unmerged = new Set<number>();
  let pairs = 0;

  const current = () =>
    all
      .map((g) => {
        const removed = g.removed.filter((s) => !unmerged.has(s));
        return { ...g, removed, members: g.members.filter((m) => m.master || !unmerged.has(m.src)) };
      })
      .filter((g) => g.removed.length > 0);

  function key(g: DedupGroup, reveal: boolean) {
    const k = JSON.parse(g.key) as { name: string; sex: string; birth: string; id: string; dx: string };
    const value = g.step === "XNKĐ" ? k.dx : reveal ? k.id : `${"*".repeat(k.id.length - 4)}${k.id.slice(-4)}`;
    return `${reveal ? k.name : initials(k.name)} | ${k.sex} | ${k.birth} | ${value}`;
  }

  return {
    quality<Q extends { dedup: { total: number; cccd: number; cmnd: number; xnkd: number } }>(q: Q, keepSecondary: boolean) {
      const groups = current();
      const count = (s: DedupStep) => groups.filter((g) => g.step === s).length;
      return {
        ...q,
        dedup: { ...q.dedup, total: Math.max(0, q.dedup.total - unmerged.size), groups: { cccd: count("CCCD"), cmnd: count("CMND"), xnkd: count("XNKĐ") } },
        keepSecondary,
        unmerged: unmerged.size,
        exclusions: pairs,
      };
    },

    groups(p: Record<string, unknown>, tier: Tier): DedupGroups {
      const identified = tier?.id === "XA" || tier?.id === "TINH" || tier?.id === "TW";
      const reveal = identified && p.reveal === true;
      const step = (typeof p.step === "string" ? p.step : "ALL") as DedupStepFilter;
      const q = typeof p.search === "string" ? p.search.trim().toLowerCase() : "";
      const groups = current();
      const filtered = groups.filter(
        (g) =>
          (step === "ALL" || g.step === step) &&
          (!q || g.members.some((m) => String(m.src).includes(q) || (identified && m.code.toLowerCase().includes(q)))),
      );
      const pages = Math.max(1, Math.ceil(filtered.length / 20));
      const page = Math.min(Math.max(1, Number(p.page) || 1), pages);
      const steps = { ALL: groups.length, CCCD: 0, CMND: 0, XNKĐ: 0 } as Record<DedupStepFilter, number>;
      for (const g of groups) steps[g.step]++;
      return {
        identified,
        reveal,
        hasCode: true,
        steps,
        records: groups.reduce((a, g) => a + g.removed.length, 0),
        filtered: filtered.length,
        page,
        pages,
        groups: filtered.slice((page - 1) * 20, page * 20).map((g) => ({
          ...g,
          index: filtered.indexOf(g) + 1,
          key: key(g, reveal),
          members: g.members.map((m) => ({ ...m, code: identified ? m.code : maskCode(m.code) })),
        })),
        exclusions: pairs,
        unmerged: unmerged.size,
      };
    },

    apply(p: Record<string, unknown>) {
      const groups = Array.isArray(p.groups) ? (p.groups as { id: string; srcs: number[] }[]) : [];
      let saved = 0;
      for (const g of groups) {
        const size = all.find((x) => x.id === g.id)?.members.length ?? 0;
        for (const s of g.srcs) unmerged.add(s);
        saved += g.srcs.length * Math.max(1, size - 1);
      }
      pairs += saved;
      return { saved };
    },

    undo() {
      const removed = pairs;
      pairs = 0;
      unmerged.clear();
      return { removed };
    },

    importFile() {
      const g = all.find((x) => x.removed.some((s) => !unmerged.has(s)));
      if (g) {
        unmerged.add(g.removed[0]!);
        pairs += 1;
      }
      return { matched: g ? 1 : 0, unmatched: 2, total: g ? 3 : 2, saved: g ? 1 : 0 };
    },
  };
}
