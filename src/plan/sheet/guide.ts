// Nội dung trang `Hướng dẫn` của Sheet Kế hoạch: app gửi lên khi đồng bộ (script chỉ ghi giá trị).
import type { Cell } from '../../core/sheet/types';
import { TECH } from '../../core/sheet/types';
import { PLAN_TABLES } from './tables';

function refNote(): Cell[][] {
  const rows: Cell[][] = [];
  for (const t of PLAN_TABLES) {
    const refs = t.cols.filter((c) => c.ref && !c.readOnly);
    if (refs.length === 0) continue;
    const parts = refs.map((c) => {
      const parent = PLAN_TABLES.find((p) => p.key === c.ref!.table)!;
      const how = c.ref!.by === 'name' ? 'ghi tên' : 'ghi Mã';
      return `${c.header}: ${how} ở trang ${parent.sheet}`;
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
    [TECH.id, 'Mã của dòng, do ứng dụng cấp. Không sửa.'],
    [TECH.del, 'Ghi x (hoặc Có) để xóa dòng; dòng vào thùng rác của ứng dụng, giữ 30 ngày.'],
    [TECH.stamp, 'Tự ghi lúc sửa ô trên Sheet. Không sửa.'],
    [TECH.note, 'Lý do dòng không được nhận. Không sửa.'],
    [],
    ['Thêm dòng mới'],
    [
      `Gõ vào dòng trống ngay dưới dữ liệu, để trống cột ${TECH.id}. Ứng dụng cấp Mã ở lần đồng bộ sau.`,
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
    ['Các bước', 'Mỗi bước một dòng trong ô; bước xong ghi [x] ở đầu'],
    ['Nhóm', 'Công việc hoặc Bản thân'],
    [],
    ['Liên kết tới trang cha'],
    ...refNote(),
    ['Tên mốc, tên chu kỳ không được trùng, vì các trang con gọi chúng theo tên.'],
    [
      'Cột "Tên …" đứng cạnh cột Mã chỉ để xem tên cha: ứng dụng tự ghi, sửa tay không có tác dụng. Muốn đổi cha, sửa cột Mã.',
    ],
  ];
}
