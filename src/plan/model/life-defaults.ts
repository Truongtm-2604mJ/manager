// Mặt và mốc có sẵn của Cuộc sống 7 mặt (thiết kế 5.1, 5.3). Mã cố định để mọi máy
// (điện thoại, bản web) tạo ra cùng một mã khi chuyển dữ liệu hay cài mới.

export const DEFAULT_AREAS: { id: string; name: string; order: number }[] = [
  { id: 'ar-the-chat', name: 'Thể chất', order: 1 },
  { id: 'ar-tinh-than', name: 'Tinh thần', order: 2 },
  { id: 'ar-tri-tue', name: 'Trí tuệ', order: 3 },
  { id: 'ar-moi-quan-he', name: 'Mối quan hệ', order: 4 },
  { id: 'ar-tai-chinh', name: 'Tài chính', order: 5 },
  { id: 'ar-su-nghiep', name: 'Sự nghiệp', order: 6 },
  { id: 'ar-ca-nhan', name: 'Cá nhân', order: 7 },
];

export const DEFAULT_MILESTONES: {
  id: string;
  name: string;
  years: number;
  order: number;
}[] = [
  { id: 'ms-1-nam', name: '1 năm', years: 1, order: 1 },
  { id: 'ms-3-nam', name: '3 năm', years: 3, order: 2 },
  { id: 'ms-5-nam', name: '5 năm', years: 5, order: 3 },
];
