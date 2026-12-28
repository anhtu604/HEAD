// Nội dung Hướng dẫn sử dụng HEAD 2.1.0 (D14). Khung mục lấy từ HEAD 1.0 (legacy/src/modules/help/help.js, tips.js), viết lại
// cho đúng bản này. Mục hoặc đoạn có `tiers` chỉ hiện ở các tuyến đó, như thuộc tính data-help-tiers của HEAD 1.0.
// Không chứa dữ liệu thật: ví dụ dùng số giả, không có họ tên, mã ca hay số giấy tờ.
import type { TierId } from "../work/work";

export type HelpBlock = {
  /** Tiêu đề nhỏ trong mục. */
  h?: string;
  p?: string;
  list?: string[];
  /** Bảng hai cột trở lên; dòng đầu là tiêu đề. */
  table?: string[][];
  tiers?: TierId[];
};

export type HelpSection = {
  id: string;
  title: string;
  tiers?: TierId[];
  /** Màn liên quan: mở hướng dẫn từ màn này thì nhảy tới mục. */
  screens?: string[];
  blocks: HelpBlock[];
};

export const HELP_SECTIONS: HelpSection[] = [
  {
    id: "gioi-thieu",
    title: "Giới thiệu",
    blocks: [
      {
        p: "HEAD 2.0 là ứng dụng máy tính phân tích số liệu giám sát HIV/AIDS: tình hình dịch và chất lượng dữ liệu từ HIV INFO, điều trị ARV từ HMED, ghép nối HIV INFO với HMED, số liệu Thông tư 05 và đối soát tử vong Sổ A6.",
      },
      {
        p: "Dữ liệu chỉ nằm trên máy này. Mỗi tài khoản có một cơ sở dữ liệu mã hóa riêng, mở bằng mật khẩu. HEAD không gửi dữ liệu ca bệnh lên mạng; chỉ kiểm tra bản cập nhật và mở biểu mẫu góp ý khi người dùng bấm.",
      },
      {
        h: "Bốn tuyến công tác",
        table: [
          ["Tuyến", "Phạm vi", "Xem và xuất danh sách có định danh"],
          ["Xã/Phường", "Một xã, so với toàn tỉnh", "Có, kèm xác nhận"],
          ["Tỉnh/TP", "Một tỉnh, so với khu vực và cả nước", "Có, kèm xác nhận"],
          ["Viện khu vực", "Các tỉnh Viện phụ trách", "Không (che định danh)"],
          ["Trung ương", "Toàn quốc, xem theo tỉnh và xã", "Có, kèm xác nhận và ghi nhật ký"],
        ],
      },
      {
        tiers: ["TW"],
        p: "Từ bản 2.0.2, tuyến Trung ương được xem danh sách hồ sơ có định danh và xuất tệp có định danh (sau khi xác nhận, có ghi nhật ký); từ 2.0.3 có thêm màn Ghép nối HMED. HEAD 1.0 không cho tuyến này.",
      },
    ],
  },
  {
    id: "bat-dau",
    title: "Bắt đầu nhanh",
    blocks: [
      {
        list: [
          "Tạo tài khoản lần đầu: đặt mật khẩu và cất mã khôi phục ở nơi an toàn. Mỗi lần mở HEAD, nhập mật khẩu để mở khóa.",
          "Chọn tuyến và địa bàn. Có thể nạp nhiều nguồn hoặc chọn “Vào, nạp dữ liệu sau”. Muốn đổi tuyến, bấm tên tuyến trên thanh tiêu đề.",
          "Mọi tuyến dùng được HIV INFO, HMED và Thông tư 05. Tuyến xã có thêm Sổ A6. HEAD lưu dữ liệu mã hóa trên máy.",
          "Có HIV INFO thì HEAD mở Tình hình dịch. Nếu chưa có, HEAD mở nguồn vừa nạp. Khi chưa có tệp hoặc vừa nạp Sổ A6 mà thiếu HIV INFO, HEAD mở Nguồn dữ liệu.",
          "Bấm mục có chữ mờ để xem và nạp nguồn còn thiếu. Tại Báo cáo, chọn lối sang Phân tích HMED hoặc Thông tư 05 nếu chưa có HIV INFO.",
          "Mở Báo cáo để xuất báo cáo Thông tư 05. Khi có HIV INFO, có thể xuất thêm báo cáo dịch và Phụ lục 4 TT07.",
        ],
      },
      { p: "Nhấn F1 ở bất kỳ màn nào để mở hướng dẫn đúng mục của màn đó." },
    ],
  },
  {
    id: "du-lieu",
    title: "Chuẩn bị dữ liệu",
    screens: ["sources"],
    blocks: [
      { h: "Tệp HIV INFO" },
      {
        list: [
          "Nhận tệp danh sách ca xuất từ HIV INFO theo mẫu chuẩn và theo mẫu query HIV INFO (tên cột không dấu, rút gọn như Tinh HT, Xa TT, Ngay XNKD, Trang Thai NN).",
          "Định dạng .xlsx hoặc .csv. Cột được nhận theo tên, không phân biệt hoa thường, dấu hay khoảng trắng. Bắt buộc có cột Tỉnh/TP hiện tại và tên hoặc mã Xã/Phường hiện tại.",
          "Ngày ghi dd/mm/yyyy (cũng nhận d/m/yyyy, yyyy-mm-dd và ô ngày của Excel). Ô ngày không đọc được hoặc có thể ghi tháng trước ngày được báo khi nạp và ở màn Chất lượng dữ liệu, không tự đoán.",
          "Dòng Ca phụ (cột Phân loại ca hoặc Ca phụ có mã ca chính) bị loại trước khi gộp trùng.",
          "Thiếu cột nào thì chỉ số dùng cột đó ghi “Không có trường dữ liệu”, không tính bằng 0.",
        ],
      },
      { h: "Tệp HMED" },
      {
        list: [
          "Tệp .xlsx xuất từ HMED, phải có sheet THONG_TIN_BENH_NHAN_. Chọn được nhiều tệp một lần (nhiều cơ sở, nhiều tỉnh sau sáp nhập); tệp trùng tự bỏ qua, tệp sai cấu trúc bị từ chối riêng.",
        ],
      },
      { h: "Tệp Thông tư 05" },
      { tiers: ["XA"], p: "Nạp tệp quý của xã, có hoặc không có các dòng đơn vị trực thuộc." },
      {
        tiers: ["TINH", "VIEN", "TW"],
        list: ["Tệp báo cáo quý (Bảng 1 – Bảng 9), theo 34 tỉnh mới hoặc 63 tỉnh cũ. Tệp lũy kế 6, 9, 12 tháng bị từ chối để không cộng trùng."],
      },
      { h: "Sổ A6", tiers: ["XA"] },
      {
        tiers: ["XA"],
        list: ["Sổ theo dõi tử vong A6 dạng .xlsx; nạp được nhiều tháng, nhiều trạm. Dòng lặp cùng họ tên, ngày sinh và ngày tử vong được gộp."],
      },
      { h: "Lần nạp trước" },
      {
        p: "Mục Lần nạp trước ở Nguồn dữ liệu ghi tên tệp, ngày xuất, số dòng của các lần nạp. Gỡ một bộ dữ liệu thì dòng dữ liệu bị xóa khỏi máy, chỉ còn thông tin tệp.",
      },
    ],
  },
  {
    id: "ghep-cot",
    title: "Ghép cột HIV INFO",
    blocks: [
      { p: "Khi tệp HIV INFO thiếu cột bắt buộc, chọn cột tương ứng ở khung Ghép cột. Gợi ý chỉ hiển thị số ô có giá trị và tỷ lệ khớp. Nếu tệp không có Ngày XNKĐ, có thể nạp tiếp và để trống các chỉ số dùng ngày này." },
      { p: "Chọn lưu để HEAD dùng lại cách ghép cho tệp có cùng bộ tiêu đề. Mở Cách nhận cột ở Nguồn dữ liệu để sửa bộ đang dùng, hoặc xóa cách ghép dùng lại tại Cài đặt." },
    ],
  },
  {
    id: "bo-loc",
    title: "Bộ lọc chung và kỳ báo cáo",
    blocks: [
      {
        list: [
          "Bộ lọc dạng viên ở đầu màn phân tích, áp dụng ngay khi chọn (không còn nút Áp dụng lọc như HEAD 1.0). Viên đã khác mặc định được tô màu; Đặt lại đưa mọi viên về Tất cả.",
          "Bỏ chọn hết một viên thì không còn hồ sơ nào khớp (tập rỗng), không phải Tất cả.",
          "Kỳ báo cáo chọn theo năm và tháng phát hiện (Ngày XNKĐ). Chế độ Cùng kỳ so mỗi năm đúng dải tháng đã chọn; chế độ Cả năm tính đủ 12 tháng cho các năm trước.",
          "Mốc T là ngày cuối tháng kết thúc kỳ, không vượt ngày chốt dữ liệu. Còn sống, tử vong, đang điều trị tính tại mốc T.",
        ],
      },
      { h: "Kỳ nằm trong một năm" },
      {
        p: "Khi kỳ báo cáo nằm gọn trong một năm, biểu đồ ca mới và tử vong theo tuổi chuyển sang miền chồng theo tháng, xếp hạng xã vẽ bằng cột ngang, và biểu đồ xu hướng năm trùng biểu đồ tháng được ẩn. Màn hình, Excel, trình chiếu và HTML nhúng đều theo cách này. Ca tử vong thiếu ngày được ghi chú riêng.",
      },
    ],
  },
  {
    id: "tinh-hinh-dich",
    title: "Tình hình dịch",
    screens: ["epi"],
    blocks: [
      {
        p: "Thẻ chỉ số (lũy tích, còn sống, tử vong, ca mới, đang điều trị ARV, tải lượng virus), xu hướng theo năm hoặc tháng, cơ cấu theo giới, tuổi, đối tượng, đường lây, dân tộc, và bản đồ.",
      },
      { h: "Dân số theo địa bàn" },
      {
        list: [
          "Tỷ lệ trên 100.000 dân dùng dân số của phạm vi đang xem. Ô Dân số nhập tay được lưu riêng cho từng phạm vi (tỉnh, xã, khu vực, bộ lọc xã); nút ↺ Mặc định trả về số có sẵn.",
          "Phạm vi chưa có dân số thì ô tỷ lệ ghi “—”, không tính.",
        ],
      },
      { h: "Chuỗi 95-95-95", tiers: ["TINH", "VIEN", "TW"] },
      {
        tiers: ["TINH", "VIEN", "TW"],
        list: [
          "Thẻ Chuỗi 95-95-95 tính từ HIV INFO sau gộp trùng, theo bộ lọc chung và tính đến ngày chốt (không theo kỳ): biết tình trạng, đang điều trị ARV, tải lượng virus dưới ngưỡng trong 12 tháng.",
          "95 thứ nhất cần số ước tính người nhiễm HIV. Số ước tính nhập tay được lưu riêng cho từng địa bàn; Bỏ ước tính thì thẻ chỉ còn hai 95 sau.",
          "Tệp Excel của thẻ chỉ có số tổng hợp, không có định danh.",
        ],
      },
    ],
  },
  {
    id: "ban-do",
    title: "Bản đồ và Cảnh báo dịch PHCR",
    screens: ["epi", "quality"],
    blocks: [
      {
        list: [
          "Bản đồ có lớp Tỉnh và lớp Xã. Bấm một tỉnh hoặc xã để lọc theo đơn vị đó; bấm lại để bỏ.",
          "Nút ⤓ Excel xuất ảnh bản đồ và bảng số theo đúng chỉ số, lớp, màu đang xem.",
          "Nút ⧉ Chép ảnh chép ảnh bản đồ để dán vào Word, PowerPoint hay tin nhắn. Trên Ubuntu, nút chỉ hiện khi máy có wl-copy (Wayland) hoặc xclip (X11).",
          "Viên Màu, thang chọn bảng màu, cách chia thang (chia đều, phân vị, tự nhập ngưỡng) và số mức 4–7; lưu theo tài khoản, nút Mặc định trả về như cũ. Ngưỡng tự nhập phải tăng dần.",
        ],
      },
      { h: "Tầng bản đồ", tiers: ["VIEN", "TW"] },
      {
        tiers: ["VIEN", "TW"],
        p: "Thanh đường dẫn trên bản đồ (ví dụ Toàn quốc › Tỉnh A) cho biết tầng đang xem; bấm một mức để quay lên, hoặc bấm ↑ Lên một tầng. Tầng được giữ khi chuyển màn. Ảnh và tệp Excel ghi đúng tầng đang xem.",
      },
      { h: "Cảnh báo dịch (PHCR)" },
      {
        list: [
          "Bật nút ⚠ Cảnh báo dịch trên bản đồ dịch tễ. Tiêu chí theo dự thảo hướng dẫn PHCR (chưa ban hành): kết quả là tín hiệu cần xác minh thực địa, không phải kết luận có dịch.",
          "So số ca 12 tháng gần nhất với ba giai đoạn 12 tháng trước đó (cần đủ 48 tháng dữ liệu nền).",
          "Đỏ: đạt tiêu chí chính (vượt trung bình nền cộng 2 độ lệch chuẩn và vượt trung bình nền hơn k ca). Vàng: đạt tiêu chí bổ sung (số ca tháng T từ ngưỡng nhập theo tỉnh). Xám: không đủ 48 tháng nền.",
          "Màu của chế độ này mang nghĩa nghiệp vụ nên không đổi được bằng viên Màu, thang.",
        ],
      },
    ],
  },
  {
    id: "ra-soat", title: "Rà soát theo trách nhiệm", blocks: [
      { tiers: ["TW"], p: "Trong Chất lượng dữ liệu, chọn tỉnh rồi xuất Gói rà soát cho tỉnh. Tắt Gộp trùng bằng HEAD trên Phễu để giữ từng dòng sau khi loại ca phụ. Nhóm nghi trùng vẫn được báo." },
      { tiers: ["TINH"], p: "Bấm tên xã để xem hồ sơ, đánh dấu các xã cần giao và chọn Gói rà soát cho xã. Mỗi xã có một tệp riêng." },
      { tiers: ["XA"], p: "Mở Hồ sơ cần sửa. Đối chiếu mã HIV INFO, sửa theo hướng dẫn và ghi Kết quả rà soát trong tệp Excel." },
      { tiers: ["VIEN"], p: "So sánh tỷ lệ có vấn đề với trung bình các tỉnh cộng một độ lệch chuẩn tổng thể. Xem xu hướng theo năm phát hiện. Chỉ xuất được số tổng hợp." },
    ],
  },
  {
    id: "chat-luong",
    title: "Chất lượng dữ liệu và gộp trùng",
    screens: ["quality", "issues"],
    blocks: [
      {
        list: [
          "Gộp trùng 3 bước: họ tên, giới, năm sinh kèm CCCD, rồi CMND, rồi Ngày XNKĐ. Ca chính là hồ sơ có Ngày XNKĐ sớm nhất; ô trống được bổ sung từ hồ sơ đã gộp.",
          "Nghi trùng (cùng CCCD khác người, cùng họ tên – năm sinh – giới, cờ nghi trùng của HIV INFO) chỉ được báo, không tự gộp.",
          "15 cờ lỗi logic và các mục thiếu, sai; màn Vấn đề gom các mục cần xử lý theo mức ưu tiên.",
        ],
      },
      {
        tiers: ["XA", "TINH", "TW"],
        list: [
          "Bấm một mục để mở danh sách hồ sơ ở khung bên phải: tìm theo mã hoặc họ tên, chép mã hồ sơ, xuất danh sách có định danh (sau khi xác nhận).",
          "Rà soát gộp trùng: bỏ gộp từng dòng hoặc cả nhóm rồi áp dụng; quyết định được lưu cùng bộ dữ liệu trên máy.",
        ],
      },
      {
        tiers: ["VIEN"],
        p: "Ở tuyến Viện, định danh luôn được che và không xuất được danh sách có định danh; số liệu tổng hợp vẫn đầy đủ.",
      },
    ],
  },
  {
    id: "bao-cao",
    title: "Báo cáo và tệp xuất",
    screens: ["reports"],
    blocks: [
      {
        list: [
          "Báo cáo Word, Excel theo thể thức Nghị định 30/2020, Excel các bảng, biểu đồ ra Excel, trình chiếu PowerPoint, HTML nhúng web (chỉ số tổng hợp; lưu ý ô 1–2 ca ở xã nhỏ).",
          "Chép bảng: chép một bảng để dán vào Excel hoặc Word.",
          "Mọi tệp xuất có trang Bộ lọc ghi tuyến, nguồn, bộ lọc và kỳ đã dùng.",
        ],
      },
      { h: "Phụ lục 4 Thông tư 07/2023/TT-BYT" },
      {
        list: [
          "Thẻ Phụ lục 4 – TT07 ở màn Báo cáo: chọn quý hoặc năm báo cáo, xem trước rồi xuất. Phần Khu vực theo địa chỉ chọn ở tùy chọn Đ5.",
          "Mục thiếu cột cần thiết (ví dụ Ngày nhập liệu, Tỉnh XNKĐ) ghi “Không đủ dữ liệu”, không tính bằng 0. Kỳ bắt đầu sau ngày chốt bị từ chối.",
          "Chỉ xuất hoặc chép khi bản xem trước khớp với lựa chọn hiện tại.",
        ],
      },
    ],
  },
  {
    id: "ghep-noi",
    title: "Ghép nối HIV INFO – HMED",
    tiers: ["XA", "TINH", "TW"],
    screens: ["link"],
    blocks: [
      {
        list: [
          "Ghép hồ sơ HIV INFO với bệnh nhân HMED theo 5 tầng; tầng 2–5 là nghi trùng, cần xem lại. Việc cần làm ưu tiên: đối soát tử vong, khớp nhiều, lệch trạng thái, CCCD OPC, chưa ghép được.",
          "Bốn sổ đối soát (Excel có định danh, cần xác nhận trước khi lưu).",
        ],
      },
      { tiers: ["TINH", "TW"], p: "Chuỗi 95-95-95 sau ghép nối: tính trên dữ liệu đã ghép HIV INFO với HMED." },
      {
        tiers: ["TW"],
        list: [
          "Ở tuyến Trung ương: chọn Toàn quốc hoặc một tỉnh làm phạm vi tham chiếu. Mặc định là Toàn quốc, không tự lấy tỉnh của tệp HMED.",
          "Xuất danh sách có định danh được ghi vào nhật ký của tài khoản.",
          "Dữ liệu cả nước lớn: lần ghép đầu có thể mất vài chục giây; cửa sổ vẫn dùng được trong lúc chờ.",
        ],
      },
    ],
  },
  {
    id: "hmed",
    title: "Phân tích HMED",
    screens: ["hmed"],
    blocks: [{ p: "Số liệu điều trị ARV từ các tệp HMED đã nạp: đang điều trị, mới điều trị, bỏ trị, chuyển đi, tải lượng virus, điều trị lao; có bộ lọc riêng và xuất Excel, trình chiếu." }],
  },
  {
    id: "tt05",
    title: "Thông tư 05",
    screens: ["tt05"],
    blocks: [
      { tiers: ["XA"], h: "Báo cáo quý của xã" },
      { tiers: ["XA"], p: "Trong Nguồn dữ liệu, nạp tệp Thông tư 05 của xã. Nếu tên xã trùng, chọn đúng địa bàn mỗi lần nạp. Hai tệp cùng quý khác số thì xem các ô khác nhau và chọn một tệp cho cả quý." },
      { tiers: ["XA"], p: "Chọn quý để xem số đếm. Ghi 0 khác với chưa có số. Người mới trong quý tính từ chênh lệch hai số cộng dồn cùng năm, riêng quý I dùng số quý I. Thiếu quý trước hoặc chênh lệch âm thì chưa tính được." },
      { tiers: ["XA"], p: "Trong Báo cáo, xuất Word cho một quý. Tệp chỉ ghi tổng số lượt dương tính, không tách theo nhóm, giới hay đơn vị." },
      { tiers: ["TINH", "VIEN", "TW"], h: "Xuất báo cáo" },
      { tiers: ["TINH", "VIEN", "TW"], p: "Vào Báo cáo › Xuất báo cáo, chọn kỳ và Dạng tệp. Chọn Word để viết nhận xét, Excel để xem từng số, PowerPoint để trình chiếu. Các vạch mục tiêu, Khu vực và Cả nước là hình vẽ cố định. Vạch không tự dời khi sửa dữ liệu biểu đồ. Hãy sửa nguồn rồi xuất lại." },
      { tiers: ["TINH", "VIEN", "TW"], p: "Trên màn hình, chỉ số lấy quý mới nhất ghi rõ quý có số. Trong Word, Excel và PowerPoint, nếu thiếu quý cuối kỳ, ô số cộng dồn và số cuối kỳ để trống, kèm tên quý thiếu. Với chỉ số cộng các quý, kiểm tra dấu * và phần ghi chú để biết quý nào chưa có." },
      { tiers: ["TINH", "VIEN", "TW"], p: "Trong Chỉ tiêu và số ước tính, nhập số người nhiễm HIV ước tính theo tỉnh, năm và nguồn để tính 95 thứ nhất cùng với HIV INFO. Nếu có hai số khác nhau, chọn Giữ số này. Khi chưa chọn, báo cáo để trống kết quả. 95 thứ hai cần HIV INFO và TT05. 95 thứ ba dùng TT05." },
      { h: "Ngưỡng kiểm tra Thông tư 05" },
      { p: "Trong Cài đặt, chỉnh phần trăm của B4-08, B4-09, B3-06, B2-08, B8-04 hoặc K-01 rồi lưu trên máy. Có thể khôi phục mặc định. Số tối thiểu cố định là 20, riêng K-01 cần quý trước từ 30. Đơn vị dưới mức này cần tự xem." },
      { tiers: ["TINH", "VIEN", "TW"], h: "Xem và kiểm tra số liệu" },
      { tiers: ["TINH", "VIEN", "TW"], p: "Nạp tệp Thông tư 05 ngay khi chọn tuyến hoặc vào Báo cáo › Thông tư 05. Không cần nạp danh sách ca HIV INFO." },
      { tiers: ["TINH", "VIEN", "TW"], p: "Tổng quan có 8 số chính, xu hướng và khối 95-95-95. Theo chủ đề có biểu đồ, bảng số và nhận xét. So sánh địa bàn xếp cơ sở, tỉnh hoặc Viện theo từng chỉ số. Chọn năm, kỳ và địa bàn ở đầu màn. 6 tháng, 9 tháng và Cả năm do HEAD cộng từ các quý." },
      { tiers: ["TINH", "VIEN", "TW"], p: "Ô nào thiếu số thì ghi Chưa có số. Tỷ lệ luôn kèm tử số và mẫu số. Mẫu số dưới 20 không xếp hạng. Tỷ lệ trên 100% vẫn hiện đúng số và kèm lý do thường gặp. Bấm Cần sửa cạnh một số để mở đúng dòng trong Kiểm tra số liệu." },
      { tiers: ["TINH", "VIEN", "TW"], p: "Độ bao phủ giảm hại cần số ước tính quần thể, xem mục dưới. 95 thứ hai cần HIV INFO." },
      { tiers: ["TINH", "VIEN", "TW"], h: "Số ước tính quần thể" },
      { tiers: ["TINH", "VIEN", "TW"], p: "Là số người ước tính đang sống ở tỉnh, của bốn nhóm: nghiện chích ma túy, phụ nữ bán dâm, nam quan hệ tình dục đồng giới, người chuyển đổi giới tính. HEAD lấy số người nhận dịch vụ ở Quý 4 chia cho số này để ra độ bao phủ." },
      {
        tiers: ["TINH", "VIEN", "TW"],
        list: [
          "Lấy từ tệp: nạp ở Nguồn dữ liệu › Báo cáo năm Thông tư 05.",
          "Nhập tay: vào Theo chủ đề › Giảm hại, chọn kỳ Cả năm rồi bấm Nhập số ước tính. Lấy số từ quyết định hoặc khảo sát ước tính quần thể của tỉnh và ghi tên vào ô Nguồn.",
          "HEAD dùng số nhập tay trước, kể cả khi nạp thêm tệp sau đó. Xóa số nhập tay thì HEAD dùng lại số trong tệp.",
          "Mỗi số chỉ dùng cho đúng tỉnh, năm và nhóm đã nhập. Tỉnh sáp nhập thì nhập một số cho toàn tỉnh hiện nay.",
          "Chưa có số thì để trống, không nhập 0. Nhóm đó ghi Chưa có số, các nhóm khác vẫn tính.",
        ],
      },
      { tiers: ["TINH", "VIEN", "TW"], p: "Chỗ nào dùng số nhập tay đều ghi Số ước tính nhập tay, ngày nhập và nguồn, cả trong ảnh và tệp Excel." },
      { tiers: ["TINH", "VIEN", "TW"], p: "Chọn một hoặc nhiều tệp .xlsx loại Xuất theo biểu. Tab Kiểm tra số liệu mỗi lần xem kết quả của một tệp. Bấm Đổi tệp để xem tệp khác. Để so hai tệp cùng quý, chọn Thêm › So với tệp khác. Chỉ các dòng cùng đơn vị, bảng và quý mới được so." },
      { tiers: ["TINH", "VIEN", "TW"], p: "Bấm Cần sửa, Nên xem lại hoặc Chỉ để biết để đổi nhóm. Bấm một dòng để xem hai số lệch nhau, ô nào trong tệp và cách sửa. Trong mục Thêm có đối chiếu nguồn, phép kiểm chưa chạy được, giải thích và tắt quy tắc. HEAD vẫn kiểm cả những quy tắc đã tắt." },
      { tiers: ["TINH", "VIEN", "TW"], p: "Xuất Excel ghi mọi dòng của các quy tắc đang bật, kể cả dòng đang không hiện trên màn. Điền Kết luận và Giải thích của đơn vị. Nếu có lỗi, sửa ở hệ thống báo cáo, xuất lại tệp rồi nạp vào HEAD. Khi thử, chỉ gửi lại nhận xét hoặc tệp dùng số liệu giả." },
    ],
  },
  {
    id: "a6",
    title: "Tử vong A6",
    tiers: ["XA"],
    screens: ["a6"],
    blocks: [{ p: "Đối soát tử vong giữa Sổ A6, HIV INFO và HMED của xã: ca có trong sổ mà chưa ghi tử vong ở nguồn khác, và ngược lại. Tệp đối soát có định danh, cần xác nhận trước khi lưu." }],
  },
  {
    id: "an-toan",
    title: "An toàn dữ liệu",
    screens: ["settings"],
    blocks: [
      {
        list: [
          "Dữ liệu lưu mã hóa theo tài khoản. HEAD tự khóa sau thời gian không dùng (chỉnh ở Cài đặt); quên mật khẩu thì mở bằng mã khôi phục.",
          "Tệp tổng hợp (báo cáo, biểu đồ, trình chiếu, HTML nhúng, ảnh bản đồ) không có định danh.",
          "Tệp có định danh (danh sách hồ sơ, gộp trùng, sổ đối soát) chỉ xuất sau khi xác nhận, chỉ lưu trên máy công vụ, xóa khi rà soát xong. Không gửi qua ứng dụng nhắn tin công cộng hay tải lên công cụ AI trực tuyến.",
          "Góp ý gửi qua biểu mẫu trên trình duyệt: không ghi họ tên, mã bệnh nhân, số giấy tờ.",
        ],
      },
    ],
  },
  {
    id: "su-co",
    title: "Xử lý sự cố",
    blocks: [
      {
        table: [
          ["Tình huống", "Cách xử lý"],
          [
            "Số liệu ngày sai (năm phát hiện lệch, nhiều ô “không đọc được ngày”) với bộ dữ liệu nạp từ bản cũ",
            "Bộ nạp bằng bản trước 2.0.2 giữ ngày đã đọc sai. Vào Nguồn dữ liệu, gỡ bộ HIV INFO đang dùng rồi nạp lại tệp gốc bằng bản này.",
          ],
          [
            "Cửa sổ chậm hoặc như bị treo khi mở dữ liệu lớn",
            "Từ 2.0.3, dữ liệu đã lưu được đọc ở luồng nền: khoảng 250.000 ca mất 15–20 giây, cần khoảng 2 GB RAM; cửa sổ vẫn phản hồi trong lúc chờ. Đóng bớt ứng dụng khác; đợi thanh tiến độ chạy xong, không tắt HEAD giữa chừng.",
          ],
          [
            "Nạp tệp báo “Không nhận diện được Tỉnh/TP hiện tại” hoặc Xã/Phường",
            "Tệp thiếu cột hoặc đổi tên cột. Xuất lại đúng mẫu từ HIV INFO, hoặc sửa tên cột trong tệp cho đúng tên chuẩn.",
          ],
          [
            "Số liệu khác HIV INFO",
            "HEAD loại Ca phụ, gộp trùng, áp bộ lọc chung và tính tại mốc T. Kiểm tra dòng Dữ liệu thô → sau gộp trùng và các viên lọc đang bật.",
          ],
          ["Không thấy nút ⧉ Chép ảnh trên Ubuntu", "Cài wl-clipboard (Wayland) hoặc xclip (X11) rồi mở lại HEAD."],
          ["Quên mật khẩu", "Mở bằng mã khôi phục rồi đặt mật khẩu mới. Không có mã khôi phục thì chỉ còn cách đặt lại ứng dụng và nạp lại dữ liệu."],
        ],
      },
    ],
  },
  {
    id: "ban-phim",
    title: "Dùng bàn phím",
    blocks: [
      {
        table: [
          ["Phím", "Việc"],
          ["Tab, Shift+Tab", "Sang mục sau, về mục trước. Lần Tab đầu tiên hiện nút “Đến nội dung chính” để bỏ qua thanh điều hướng."],
          ["Phím mũi tên", "Chuyển giữa các lựa chọn cùng nhóm (Cùng kỳ, Cả năm; Sáng, Tối); Enter hoặc phím cách để chọn."],
          ["Esc", "Đóng hộp thoại, danh sách hồ sơ, bảng lọc; con trỏ về nút đã mở."],
          ["F1", "Mở hướng dẫn này."],
          ["Ctrl+B", "Thu gọn hoặc mở thanh điều hướng."],
          ["Ctrl+L", "Khóa ngay."],
        ],
      },
    ],
  },
  {
    id: "phien-ban",
    title: "Phiên bản",
    blocks: [
      {
        p: "HEAD 2.1.0: màn Thông tư 05 cho bốn tuyến, gồm kiểm tra số liệu, đối chiếu nguồn và báo cáo; chỉ tiêu và số ước tính nhập tay; mục lục ghim, câu kết luận và ca mới tăng giảm theo nhóm ở Tình hình dịch; vào HEAD khi chỉ có một nguồn dữ liệu.",
      },
      {
        p: "HEAD 2.0.3: bản đồ theo tầng ở tuyến Trung ương và Viện, tự chỉnh màu và thang đo bản đồ, chép ảnh bản đồ, chuỗi 95-95-95 ở Tình hình dịch, biểu đồ theo tháng khi kỳ nằm trong một năm, ghép nối HMED ở tuyến Trung ương, đọc dữ liệu ở luồng nền, và hướng dẫn này. Bản đầy đủ ghi ở mục Giới thiệu của Cài đặt.",
      },
    ],
  },
];

/** Các mục áp dụng cho tuyến: bỏ mục và đoạn có `tiers` không gồm tuyến này (không có tuyến thì giữ đoạn chung). */
export function helpFor(tier: TierId | null): HelpSection[] {
  const fits = (tiers?: TierId[]) => !tiers || (tier !== null && tiers.includes(tier));
  return HELP_SECTIONS.filter((s) => fits(s.tiers)).map((s) => ({ ...s, blocks: s.blocks.filter((b) => fits(b.tiers)) }));
}

/** Mục mở đầu khi bấm F1 trên một màn. */
export function sectionForScreen(sections: HelpSection[], screen: string | null): string {
  return sections.find((s) => screen !== null && s.screens?.includes(screen))?.id ?? sections[0]!.id;
}

/** Toàn bộ chữ của một mục (để tìm). */
export function sectionText(s: HelpSection): string {
  return [s.title, ...s.blocks.flatMap((b) => [b.h ?? "", b.p ?? "", ...(b.list ?? []), ...(b.table ?? []).flat()])].join(" ");
}
