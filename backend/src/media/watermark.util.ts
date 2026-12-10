import sharp from 'sharp';

// Tham số vị trí/kích thước watermark — CÙNG công thức với computeWatermarkBox() ở
// frontend/src/lib/watermark-layout.ts (bản xem trước trong WatermarkModal). Hai bên phải luôn khớp
// nhau thì ảnh xem trước mới đúng 100% với ảnh sau khi chạy hàng loạt — sửa 1 bên nhớ sửa bên kia.
export interface WatermarkLayout {
  // 0..1 — vị trí theo phần "khoảng trống còn lại" sau khi trừ lề và kích thước watermark:
  // x=0 sát lề trái, x=0.5 giữa, x=1 sát lề phải (y tương tự từ trên xuống). Dùng tỉ lệ thay vì
  // pixel để 1 cấu hình áp được cho cả loạt ảnh khác kích thước nhau.
  x: number;
  y: number;
  // 0.02..1 — chiều rộng watermark tính theo % chiều rộng ảnh gốc.
  scale: number;
  // 0.05..1 — độ đậm (alpha) của watermark.
  opacity: number;
  // 0..0.25 — lề tính theo % chiều rộng ảnh gốc (áp cùng 1 giá trị pixel cho cả 4 cạnh).
  margin: number;
}

export interface WatermarkBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

function clamp(value: number, min: number, max: number): number {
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
  // Watermark không được tràn ra ngoài vùng trong lề — thu nhỏ giữ tỉ lệ nếu quá to (ảnh dọc +
  // watermark vuông + scale lớn là trường hợp hay gặp).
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

export class UnsupportedWatermarkTargetError extends Error {}

export interface WatermarkedImage {
  buffer: Buffer;
  mimetype: string;
  ext: string;
}

// Định dạng ảnh đầu ra GIỮ NGUYÊN định dạng gốc — bắt buộc cho chế độ "ghi đè" (đường dẫn/URL cũ có
// đuôi .webp/.jpg/.png phải tiếp tục đúng nội dung), và giữ đồng nhất cho chế độ "tạo bản sao".
const OUTPUT_BY_FORMAT: Record<string, { mimetype: string; ext: string }> = {
  webp: { mimetype: 'image/webp', ext: '.webp' },
  jpeg: { mimetype: 'image/jpeg', ext: '.jpg' },
  png: { mimetype: 'image/png', ext: '.png' },
};

// Chèn watermark (ảnh PNG/WebP có nền trong suốt) lên 1 ảnh. Bỏ qua (throw
// UnsupportedWatermarkTargetError) ảnh động GIF/WebP nhiều frame — composite của sharp chỉ áp lên
// frame đầu và làm mất animation, giống lý do image-pipeline.util.ts không resize GIF.
export async function applyWatermark(
  base: Buffer,
  watermark: Buffer,
  layout: WatermarkLayout,
): Promise<WatermarkedImage> {
  const meta = await sharp(base).metadata();
  const format = meta.format ?? '';
  const output = OUTPUT_BY_FORMAT[format];
  if (!output) {
    throw new UnsupportedWatermarkTargetError(
      `Không hỗ trợ chèn watermark cho định dạng "${format || 'không rõ'}"`,
    );
  }
  if ((meta.pages ?? 1) > 1) {
    throw new UnsupportedWatermarkTargetError(
      'Ảnh động (nhiều frame) — bỏ qua để không mất animation',
    );
  }

  // Xoay theo EXIF trước (ảnh chụp điện thoại) để toạ độ watermark khớp với ảnh người xem thấy.
  const oriented = await sharp(base)
    .rotate()
    .toBuffer({ resolveWithObject: true });
  const baseWidth = oriented.info.width;
  const baseHeight = oriented.info.height;

  const wmMeta = await sharp(watermark).metadata();
  if (!wmMeta.width || !wmMeta.height) {
    throw new Error('Không đọc được kích thước ảnh watermark');
  }
  const box = computeWatermarkBox(
    baseWidth,
    baseHeight,
    wmMeta.width,
    wmMeta.height,
    layout,
  );

  const opacity = clamp(layout.opacity, 0.05, 1);
  // Nhân alpha toàn ảnh watermark với opacity: phủ 1 pixel trắng có alpha=opacity (tile kín) với
  // blend dest-in — giữ nguyên màu watermark, chỉ giảm độ đậm, và giữ đúng vùng trong suốt sẵn có.
  const wmBuffer = await sharp(watermark)
    .resize(box.width, box.height, { fit: 'fill' })
    .ensureAlpha()
    .composite([
      {
        input: Buffer.from([255, 255, 255, Math.round(255 * opacity)]),
        raw: { width: 1, height: 1, channels: 4 },
        tile: true,
        blend: 'dest-in',
      },
    ])
    .png()
    .toBuffer();

  let pipeline = sharp(oriented.data).composite([
    { input: wmBuffer, left: box.left, top: box.top },
  ]);
  if (format === 'webp') pipeline = pipeline.webp({ quality: 82 });
  else if (format === 'jpeg')
    pipeline = pipeline.jpeg({ quality: 88, mozjpeg: true });
  else pipeline = pipeline.png({ compressionLevel: 9 });

  return { buffer: await pipeline.toBuffer(), ...output };
}
