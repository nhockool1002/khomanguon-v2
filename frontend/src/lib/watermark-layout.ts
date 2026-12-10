// Công thức vị trí/kích thước watermark — BẢN SAO CHÍNH XÁC của computeWatermarkBox() ở
// backend/src/media/watermark.util.ts. Bản xem trước trong WatermarkModal dùng hàm này để vẽ đúng
// y hệt kết quả backend sẽ tạo ra — sửa 1 bên nhớ sửa bên kia.

export interface WatermarkLayout {
  // 0..1 — vị trí trong "khoảng trống còn lại" sau khi trừ lề + kích thước watermark.
  x: number;
  y: number;
  // 0.02..1 — chiều rộng watermark theo % chiều rộng ảnh.
  scale: number;
  // 0.05..1
  opacity: number;
  // 0..0.25 — lề theo % chiều rộng ảnh.
  margin: number;
}

export interface WatermarkBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const DEFAULT_WATERMARK_LAYOUT: WatermarkLayout = {
  x: 1,
  y: 1,
  scale: 0.2,
  opacity: 0.8,
  margin: 0.02,
};

// 9 vị trí đặt nhanh (lưới 3x3) — x/y là giá trị neo tương ứng.
export const WATERMARK_PRESETS: { key: string; label: string; x: number; y: number }[] = [
  { key: "tl", label: "Trên trái", x: 0, y: 0 },
  { key: "tc", label: "Trên giữa", x: 0.5, y: 0 },
  { key: "tr", label: "Trên phải", x: 1, y: 0 },
  { key: "ml", label: "Giữa trái", x: 0, y: 0.5 },
  { key: "mc", label: "Chính giữa", x: 0.5, y: 0.5 },
  { key: "mr", label: "Giữa phải", x: 1, y: 0.5 },
  { key: "bl", label: "Dưới trái", x: 0, y: 1 },
  { key: "bc", label: "Dưới giữa", x: 0.5, y: 1 },
  { key: "br", label: "Dưới phải", x: 1, y: 1 },
];

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function computeWatermarkBox(
  baseWidth: number,
  baseHeight: number,
  wmWidth: number,
  wmHeight: number,
  layout: WatermarkLayout,
): WatermarkBox {
  const marginPx = Math.round(clamp(layout.margin, 0, 0.25) * baseWidth);
  const availW = Math.max(baseWidth - 2 * marginPx, 1);
  const availH = Math.max(baseHeight - 2 * marginPx, 1);

  let width = Math.max(Math.round(clamp(layout.scale, 0.02, 1) * baseWidth), 1);
  let height = Math.max(Math.round((width * wmHeight) / wmWidth), 1);
  if (width > availW || height > availH) {
    const ratio = Math.min(availW / width, availH / height);
    width = Math.max(Math.floor(width * ratio), 1);
    height = Math.max(Math.floor(height * ratio), 1);
  }

  const left = Math.round(marginPx + clamp(layout.x, 0, 1) * (availW - width));
  const top = Math.round(marginPx + clamp(layout.y, 0, 1) * (availH - height));
  return {
    left: clamp(left, 0, baseWidth - width),
    top: clamp(top, 0, baseHeight - height),
    width,
    height,
  };
}

// Ngược lại của computeWatermarkBox cho thao tác kéo thả trên ảnh xem trước: từ toạ độ con trỏ (px
// theo kích thước THẬT của ảnh) -> x/y 0..1, sao cho tâm watermark nằm dưới con trỏ.
export function pointerToLayoutXY(
  pointerX: number,
  pointerY: number,
  baseWidth: number,
  baseHeight: number,
  box: WatermarkBox,
  margin: number,
): { x: number; y: number } {
  const marginPx = Math.round(clamp(margin, 0, 0.25) * baseWidth);
  const freeW = Math.max(baseWidth - 2 * marginPx, 1) - box.width;
  const freeH = Math.max(baseHeight - 2 * marginPx, 1) - box.height;
  const x = freeW > 0 ? (pointerX - box.width / 2 - marginPx) / freeW : 0.5;
  const y = freeH > 0 ? (pointerY - box.height / 2 - marginPx) / freeH : 0.5;
  return { x: clamp(x, 0, 1), y: clamp(y, 0, 1) };
}

// Ảnh động/định dạng backend sẽ bỏ qua — báo trước cho người dùng thay vì để chạy rồi mới lỗi.
export function isWatermarkable(mimeType: string): boolean {
  return ["image/webp", "image/jpeg", "image/png"].includes(mimeType);
}
