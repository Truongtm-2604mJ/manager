// Nội dung trang `Hướng dẫn` của Sheet Chi tiêu: app gửi lên khi đồng bộ (script chỉ ghi giá trị).
import type { Cell } from '../../core/sheet/types';
import { ACCOUNTS, ALL_CATS } from '../model/schema';

export function financeGuideRows(): Cell[][] {
  return [
    ['Hướng dẫn sửa Sheet Chi tiêu'],
    [],
    ['Cách sửa'],
    ['Sửa thẳng vào ô ở các trang dữ liệu. Ứng dụng nhận thay đổi ở lần đồng bộ sau.'],
    [
      'Cả Sheet và điện thoại cùng sửa một dòng: bên sửa sau cùng được giữ. Dòng sai không được nhận; lý do ghi ở cột Ghi chú đồng bộ, sửa lại rồi đồng bộ lại.',
    ],
    ['Xóa một dòng: ghi x vào cột Xóa. Thêm dòng: gõ vào dòng trống cuối trang, để trống cột Mã.'],
    [],
    ['Các trang'],
    ['Nhật ký', `Số tiền âm là chi, dương là thu. Mục: ${ALL_CATS.join(', ')}.`],
    ['', 'Chênh lệch: khoản bù khi đối chiếu số dư với ngân hàng (tính là chi, Lọ 5).'],
    [
      '',
      `Tài khoản: ${ACCOUNTS.join(' hoặc ')}; để trống thì theo mục (TD, GD vào VCB, còn lại VTM).`,
    ],
    [
      'Chia lọ',
      'Mỗi dòng một kỳ. Bắt đầu là Thứ Hai; ô lọ để trống là chưa đặt (Lọ 5 tự tính phần còn lại).',
    ],
    ['Tài khoản', 'Chỉ hai dòng VTM, VCB. Đổi Số dư gốc thì mốc Đặt lúc là lúc sửa.'],
    ['Quỹ', 'Tên quỹ không trùng nhau.'],
    ['Giao dịch quỹ', 'Quỹ: chọn tên ở trang Quỹ. Số tiền dương là vào, âm là ra.'],
    [
      '',
      'Tài khoản, Lọ (không bắt buộc): vào quỹ thì trừ tài khoản và lọ đó, rút ra thì cộng. Không tính là thu hay chi.',
    ],
    ['Kỳ', 'Chỉ để xem: app ghi lại mỗi lần đồng bộ.'],
  ];
}
