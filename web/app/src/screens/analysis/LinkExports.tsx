// Thẻ xuất sổ đối soát của màn Ghép nối (ba sổ) và Tử vong A6 (sổ tử vong A6): C# dựng tệp từ kết quả ghép đang xem (cùng ngày
// chốt, tỉnh tham chiếu) rồi mở hộp thoại chọn thư mục lưu. Tệp có họ tên và mã hồ sơ; tuyến được xuất kiểm tra ở C#.
import type { Bridge } from "../../bridge";
import { LINK_EXPORTS, linkExportFileName, type LinkExportKind } from "../../work/link";
import { ExportCard, ExportStatus, useExport } from "./ExportCard";

export type LinkExportParams = { cutoff: string; localProvince: string; dataCutoff: string };

export function LinkExports({ bridge, kinds, params, id }: { bridge: Bridge; kinds: LinkExportKind[]; params: LinkExportParams; id: string }) {
  const { state, run } = useExport(bridge);
  const status = `${id}-status`;
  return (
    <section aria-label="Xuất tệp" className="mt-2.5 flex flex-col gap-2.5">
      <h2 className="text-title2 font-semibold">Xuất tệp</h2>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3.5">
        {kinds.map((kind) => (
          <ExportCard
            key={kind}
            label={LINK_EXPORTS[kind].label}
            fileName={linkExportFileName(kind)}
            busy={state.busy === kind}
            disabled={state.busy !== null}
            describedBy={status}
            onClick={() => run("link.export", { ...params, kind }, kind)}
          />
        ))}
      </div>
      <ExportStatus
        id={status}
        state={state}
        idle="Tệp có họ tên và mã hồ sơ: chỉ lưu trên máy được phép. Số liệu theo ngày chốt đang xem."
      />
    </section>
  );
}
