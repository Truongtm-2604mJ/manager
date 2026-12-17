export const vi = {
  app: {
    module: { plan: 'Kế hoạch', finance: 'Chi tiêu' },
    waiting: 'Manager đang mở ở tab khác',
    loading: 'Đang mở…',
    lang: { switch: 'English' },
  },
  plan: {
    nav: { today: 'Hôm nay', settings: 'Cài đặt' },
    today: {
      cycleWeek: '{name} · Tuần {week}',
      scoreLabel: 'Điểm ngày',
      score: '{name}: {done}/{planned} · {percent}%',
      scoreNone: '{name}: —',
      noCycle:
        'Hiện chưa có chu kỳ đang chạy. Chu kỳ đến từ Bảng tính hoặc từ dữ liệu mẫu (nạp trong Cài đặt).',
      noTasks: 'Hôm nay chưa có việc nào.',
      planToday: 'Lên kế hoạch hôm nay',
      planTomorrow: 'Lên kế hoạch ngày mai',
      reviewDay: 'Tổng kết ngày',
      reviewed: 'Đã tổng kết',
      overlap: 'Trùng giờ',
      now: 'Đang diễn ra',
      late: 'Đã qua, chưa đánh giá',
      untitled: '(Chưa đặt tên)',
      timeline: 'Việc hôm nay',
      loadingSample: 'Đang nạp dữ liệu mẫu…',
    },
    day: {
      title: 'Lên kế hoạch',
      switch: 'Chọn ngày',
      today: 'Hôm nay',
      tomorrow: 'Ngày mai',
      date: 'Ngày khác',
      suggestions: 'Đề xuất',
      noSuggestions: 'Không còn đề xuất nào cho ngày này.',
      savedCount: 'Đã lưu {count} việc.',
      planned: 'Đã lên kế hoạch',
      nonePlanned: 'Ngày này chưa có việc nào.',
      edit: 'Sửa',
      addByHand: 'Thêm tay',
      add: 'Thêm việc',
      weekTask: 'Việc tuần',
      chooseWeekTask: '(Chọn việc tuần)',
      weekOption: 'Tuần {week} · {name}',
      name: 'Tên riêng (tùy chọn)',
      priority: 'Ưu tiên',
      priorityAuto: 'Theo việc tuần',
      priorityHigh: 'Cao',
      priorityMedium: 'Vừa',
      priorityLow: 'Thấp',
      keep: 'Giữ',
      undo: 'Hoàn tác',
    },
    review: {
      unrated: 'Chưa đánh giá',
      allRated: 'Mọi việc hôm nay đã được đánh giá.',
      gratitude: 'Điều biết ơn',
      oneSentence: 'Một câu về hôm nay',
      notes: 'Ghi chú',
      complete: 'Hoàn tất',
      done: 'Đã tổng kết',
    },
    rating: { label: 'Đánh giá {name}', unrated: 'Chưa đánh giá', levels: 'Mức hoàn thành' },
    task: {
      close: 'Đóng',
      desc: 'Mô tả',
      chain: 'Thuộc về',
      chainWeekTask: 'Việc tuần',
      chainTactic: 'Nhiệm vụ',
      chainGoal: 'Mục tiêu',
      comment: 'Nhận xét',
      start: 'Bắt đầu',
      end: 'Kết thúc',
      save: 'Lưu',
      saved: 'Đã lưu.',
      moveTo: 'Dời sang ngày',
      move: 'Dời',
      delete: 'Xóa',
      confirmDelete: 'Xóa việc này',
      cancel: 'Hủy',
      warn: {
        overlap: 'Giờ này trùng với việc khác.',
        outside_week: 'Ngày này nằm ngoài tuần của việc tuần.',
        non_working_day: 'Đây là việc công việc vào ngày không làm việc.',
      },
    },
  },
  errors: {
    sync: {
      bad_code:
        'Mã kết nối không đúng dạng. Hãy sao chép lại mã từ menu Manager trong Bảng tính rồi dán lại.',
      wrong_service: 'Mã này không phải của Bảng tính Kế hoạch. Hãy dùng mã từ Bảng tính Kế hoạch.',
      not_connected: 'Chưa kết nối với Bảng tính. Hãy dán mã kết nối trong Cài đặt.',
      conflict:
        'Bảng tính vừa được sửa ở nơi khác nên lượt đồng bộ bị hoãn. Hãy đồng bộ lại sau ít phút.',
      network: 'Không kết nối được tới Bảng tính. Hãy kiểm tra mạng rồi thử lại.',
      timeout: 'Bảng tính trả lời quá chậm. Hãy thử lại sau ít phút.',
      script: 'Bảng tính báo lỗi. Hãy mở lại Apps Script, triển khai bản mới rồi thử lại.',
      no_backup: 'Bảng tính chưa có bản sao lưu để khôi phục. Hãy đồng bộ từ máy này trước.',
      no_safety:
        'Chưa có bản lưu tạm để hoàn tác. Chỉ hoàn tác được ngay sau một lượt nhận dữ liệu.',
    },
    plan: {
      sample: {
        present:
          'Đang có dữ liệu mẫu nên chưa kết nối hay đồng bộ được. Hãy xóa dữ liệu mẫu trong Cài đặt trước.',
      },
      day: {
        end_before_start: 'Giờ kết thúc phải sau giờ bắt đầu. Hãy sửa lại giờ.',
        move_done: 'Việc đã xong không dời được. Hãy bỏ dấu hoàn thành nếu muốn dời.',
        percent: 'Phần trăm phải từ 0 đến 100. Hãy nhập lại.',
        time: 'Giờ không hợp lệ. Hãy nhập dạng giờ:phút, ví dụ 08:30.',
        week_task_required: 'Hãy chọn việc tuần cho việc này.',
      },
      settings: {
        invalid: 'Cài đặt không hợp lệ. Hãy kiểm tra giờ, ngưỡng điểm và thử lưu lại.',
      },
      diary: {
        bad_date: 'Ngày nhật ký không hợp lệ. Hãy chọn lại ngày.',
        too_long: 'Nhật ký quá dài. Hãy rút ngắn rồi lưu lại.',
      },
    },
    record: {
      not_found: 'Không tìm thấy mục này, có thể đã bị xóa. Hãy quay lại và tải lại danh sách.',
      trashed: 'Mục này đang ở thùng rác. Hãy khôi phục trước khi sửa.',
      async_batch: 'Lưu nhiều mục cùng lúc không thành công. Hãy thử lại.',
    },
    storage: {
      aborted: 'Không lưu được dữ liệu trên máy. Hãy thử lại.',
      blocked:
        'Không mở được dữ liệu vì một tab Manager cũ còn mở. Hãy đóng các tab khác rồi tải lại.',
      invalid_record:
        'Dữ liệu có bản ghi hỏng nên không lưu được. Hãy thử lại hoặc khôi phục từ Bảng tính.',
      open_failed:
        'Không mở được kho dữ liệu của trình duyệt. Hãy kiểm tra chế độ riêng tư hoặc dung lượng rồi tải lại.',
      too_new: 'Dữ liệu trên máy mới hơn phiên bản app này. Hãy cập nhật app.',
      unknown_store: 'Lỗi nội bộ: bảng dữ liệu không tồn tại. Hãy cập nhật app.',
    },
    backup: {
      invalid_json: 'Tệp không đọc được. Hãy chọn đúng tệp sao lưu của Manager.',
      invalid_shape: 'Tệp sai cấu trúc. Hãy chọn đúng tệp sao lưu của Manager.',
      invalid_record: 'Tệp có bản ghi hỏng nên không nhập. Hãy dùng bản sao lưu khác.',
      wrong_format: 'Tệp này không phải sao lưu Kế hoạch. Hãy chọn đúng tệp.',
      too_new: 'Tệp sao lưu mới hơn phiên bản app này. Hãy cập nhật app.',
      migrate_failed: 'Không nâng cấp được tệp sao lưu cũ. Hãy dùng bản sao lưu khác.',
    },
  },
  common: { error: { unknown: 'Đã có lỗi. Hãy thử lại.' } },
} as const;

type Widen<T> = T extends string ? string : { [K in keyof T]: Widen<T[K]> };
export type Messages = Widen<typeof vi>;
