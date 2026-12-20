import { signal, type ReadonlySignal } from '@preact/signals';
import { AppError } from '../../core/errors';
import type { KeyValue } from '../../core/storage/kv';

const IMAGE_KEY = 'wallpaper.image';
const DIM_KEY = 'wallpaper.dim';
const MAX_SIDE = 1600;
export const DIM = { min: 40, max: 95, step: 5, initial: 75 } as const;

export interface WallpaperState {
  /** Ảnh dạng data URL, hoặc null khi không dùng ảnh nền. */
  image: string | null;
  /** Độ phủ màu nền lên ảnh, theo phần trăm. */
  dim: number;
}

/** Ảnh nền chỉ nằm trong máy: không vào Bảng tính, không vào file sao lưu. */
export interface Wallpaper {
  state: ReadonlySignal<WallpaperState>;
  setImage(file: Blob): Promise<void>;
  /** Đổi độ phủ; `save: false` chỉ xem thử khi đang kéo. */
  setDim(dim: number, save?: boolean): Promise<void>;
  clear(): Promise<void>;
}

/** Thu nhỏ ảnh còn tối đa 1600 px mỗi cạnh, trả về data URL JPEG. */
export async function shrinkImage(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new AppError('wallpaper.bad_image'));
      img.src = url;
    });
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = canvas.getContext('2d');
    if (!g) throw new AppError('wallpaper.bad_image');
    // JPEG không có nền trong suốt: lót trắng để ảnh PNG không hóa đen.
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const clampDim = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.min(DIM.max, Math.max(DIM.min, v))
    : DIM.initial;

export async function openWallpaper(
  kv: KeyValue,
  shrink: (file: Blob) => Promise<string> = shrinkImage,
): Promise<Wallpaper> {
  const state = signal<WallpaperState>({ image: null, dim: DIM.initial });
  try {
    const image = await kv.get<unknown>(IMAGE_KEY);
    state.value = {
      image: typeof image === 'string' && image.startsWith('data:image/') ? image : null,
      dim: clampDim(await kv.get<unknown>(DIM_KEY)),
    };
  } catch {
    // Không đọc được ảnh nền thì vẫn mở app với nền màu.
  }
  return {
    state,
    async setImage(file) {
      const image = await shrink(file);
      await kv.set(IMAGE_KEY, image);
      state.value = { ...state.value, image };
    },
    async setDim(dim, save = true) {
      const v = clampDim(dim);
      state.value = { ...state.value, dim: v };
      if (save) await kv.set(DIM_KEY, v);
    },
    async clear() {
      await kv.del(IMAGE_KEY);
      state.value = { ...state.value, image: null };
    },
  };
}
