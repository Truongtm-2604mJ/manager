// Nội dung trang `Hướng dẫn` của Sheet Kế hoạch: app gửi lên khi đồng bộ (script chỉ ghi giá trị).
import type { Cell } from '../../core/sheet/types';
import { TECH } from '../../core/sheet/types';
import { PLAN_TABLES } from './tables';

function refNote(): Cell[][] {
  const rows: Cell[][] = [];
  for (const t of PLAN_TABLES) {
    const refs = t.cols.filter((c) => c.ref && !c.readOnly && !c.virtual);
    if (refs.length === 0) continue;
    const parts = refs.map((c) => {
      const parent = PLAN_TABLES.find((p) => p.key === c.ref!.table)!;
      const scope = c.ref!.scope?.length ? ` (thu hẹp theo ${c.ref!.scope.join(', ')})` : '';
      return `${c.header}: chọn tên ở trang ${parent.sheet}${scope}`;
    });
    rows.push([t.sheet, parts.join('; ')]);
  }
  return rows;
}

export function planGuideRows(): Cell[][] {
  return [
    ['Hướng dẫn sửa Sheet Kế hoạch'],
    [],
    ['Cách sửa'],
    ['Sửa thẳng vào ô ở các trang dữ liệu. Ứng dụng nhận thay đổi ở lần đồng bộ sau.'],
    [
      'Cả Sheet và điện thoại cùng sửa một dòng: bên sửa sau cùng được giữ. Dòng sai không được nhận; lý do ghi ở cột Ghi chú đồng bộ, sửa lại rồi đồng bộ lại.',
    ],
    [
      'Không đổi tên trang hay tên cột. Có thể thêm cột riêng ở bên phải; ứng dụng không đọc cột đó.',
    ],
    [],
    ['Cột kỹ thuật'],
    [TECH.id, 'Cột đầu bị ẩn, không cần đụng tới: dòng mới để trống, ứng dụng tự cấp.'],
    [TECH.del, 'Ghi x (hoặc Có) để xóa dòng; dòng vào thùng rác của ứng dụng, giữ 30 ngày.'],
    [TECH.stamp, 'Tự ghi lúc sửa ô trên Sheet. Không sửa.'],
    [TECH.note, 'Lý do dòng không được nhận. Không sửa.'],
    [],
    ['Thêm dòng mới'],
    [
      'Gõ vào dòng trống ngay dưới dữ liệu. Cột Mã (ẩn) để trống: ứng dụng tự cấp ở lần đồng bộ sau.',
    ],
    [
      'Chép dán cả dòng để thêm dòng giống: dòng chép trở thành bản ghi mới, dòng gốc giữ nguyên. Đừng xóa dòng bằng cách chép đè lên nhau.',
    ],
    [
      'Tổng kết ngày, Nhật ký: mỗi ngày một dòng. Tổng kết tuần: mỗi chu kỳ một dòng cho mỗi tuần. Tổng kết chu kỳ: mỗi chu kỳ một dòng.',
    ],
    [],
    ['Cách ghi'],
    ['Ngày', 'YYYY-MM-DD, ví dụ 2026-12-31'],
    ['Giờ', 'HH:MM, ví dụ 07:30'],
    ['Các ngày', 'T2 T3 T4 T5 T6 T7 CN, cách nhau bằng dấu cách'],
    ['Có / không', 'Có hoặc để trống'],
    [
      'Các bước',
      'Bước nằm ở sheet "Bước" (mỗi bước một dòng: Nhiệm vụ 12 tuần, Tên bước, STT, Xong, Xong ngày). Cột "Các bước" ở "Nhiệm vụ tuần" và "Việc ngày" ghi tên các bước của tuần/ngày đó, mỗi tên một dòng trong ô; tên chưa có thì tạo bước mới',
    ],
    ['Nhóm', 'Work hoặc Personal (vẫn đọc được Công việc, Bản thân, Công ty, Cá nhân)'],
    [],
    ['Chọn dòng cha'],
    ['Chọn tên cha trong danh sách thả xuống của ô (gõ tay hoặc dán cũng được). Không cần nhớ Mã.'],
    ...refNote(),
    [
      'Cột Chu kỳ, Mục tiêu, Nhiệm vụ 12 tuần, Tuần ở trang con do ứng dụng tự ghi từ dòng cha. Chỉ điền để chọn đúng cha khi tên cha lặp lại (ví dụ cùng tên mục tiêu ở hai chu kỳ); đổi cha thì đổi ô tên cha và các ô này cho khớp.',
    ],
    ['Thông báo "trùng, hãy chọn thêm …": điền thêm các cột đó, hoặc đổi tên cho khác nhau.'],
    [
      'Tên mốc, tên chu kỳ, tên lĩnh vực và tên mục tiêu trung hạn không được trùng; tên mục tiêu 12 tuần không trùng trong cùng chu kỳ. Mục tiêu cha được ở lĩnh vực khác.',
    ],
    [
      'Ba trang cũ Tầm nhìn, Lĩnh vực, Mục tiêu dài hạn (nếu còn) chỉ là bản lưu: ứng dụng không đọc, không ghi. Bạn tự xóa khi muốn.',
    ],
    [
      'Nhiệm vụ tuần cùng tên được phép; nhưng nếu Việc ngày cần chọn một trong số đó thì hãy đặt tên khác nhau, nếu không dòng Việc ngày bị từ chối vì tên trùng.',
    ],
    ['Cột Mã luôn được ẩn lại mỗi lần đồng bộ.'],
    [],
    ['Sắp xếp'],
    [
      'Chỉ sắp xếp cả dòng (Dữ liệu → Sắp xếp trang tính, hoặc chọn cả dòng rồi sắp xếp). Đừng cắt dán một phần của dòng và đừng sắp xếp riêng vài cột: cột Mã ẩn không đi theo, nội dung sẽ nằm cạnh Mã của bản ghi khác. Nếu lỡ làm, ứng dụng từ chối các dòng đó (ghi chú "Mã không khớp nội dung"); bấm hoàn tác (Ctrl+Z) trên Sheet.',
    ],
    ['STT (trang Mốc) chỉ là số thứ tự hiển thị, không dùng để nhận diện dòng.'],
  ];
}
