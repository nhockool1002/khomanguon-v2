import sharp from 'sharp';
import {
  UnsupportedWatermarkTargetError,
  applyWatermark,
  computeWatermarkBox,
} from './watermark.util';

const LAYOUT = { x: 1, y: 1, scale: 0.2, opacity: 1, margin: 0.02 };

async function solidImage(
  width: number,
  height: number,
  format: 'webp' | 'jpeg' | 'png',
): Promise<Buffer> {
  const img = sharp({
    create: { width, height, channels: 3, background: { r: 0, g: 0, b: 0 } },
  });
  return img[format]().toBuffer();
}

// Watermark 100x50 màu đỏ đặc.
function redWatermark(): Promise<Buffer> {
  return sharp({
    create: {
      width: 100,
      height: 50,
      channels: 4,
      background: { r: 255, g: 0, b: 0, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe('computeWatermarkBox', () => {
  it('đặt góc dưới-phải đúng lề', () => {
    const box = computeWatermarkBox(1000, 500, 100, 50, LAYOUT);
    expect(box).toEqual({ left: 780, top: 380, width: 200, height: 100 });
  });

  it('đặt chính giữa', () => {
    const box = computeWatermarkBox(1000, 500, 100, 50, {
      ...LAYOUT,
      x: 0.5,
      y: 0.5,
      margin: 0,
    });
    expect(box).toEqual({ left: 400, top: 200, width: 200, height: 100 });
  });

  it('thu nhỏ watermark khi cao hơn vùng trong lề', () => {
    const box = computeWatermarkBox(400, 100, 100, 100, {
      ...LAYOUT,
      scale: 1,
      margin: 0,
    });
    expect(box.height).toBeLessThanOrEqual(100);
    expect(box.width).toBe(box.height);
    expect(box.left + box.width).toBeLessThanOrEqual(400);
  });
});

describe('applyWatermark', () => {
  it.each(['webp', 'jpeg', 'png'] as const)(
    'giữ nguyên định dạng %s và vẽ watermark đúng vị trí',
    async (format) => {
      const base = await solidImage(1000, 500, format);
      const out = await applyWatermark(base, await redWatermark(), LAYOUT);
      const meta = await sharp(out.buffer).metadata();
      expect(meta.format).toBe(format);
      expect(meta.width).toBe(1000);
      expect(meta.height).toBe(500);

      const { data, info } = await sharp(out.buffer)
        .raw()
        .toBuffer({ resolveWithObject: true });
      const pixel = (x: number, y: number) => {
        const i = (y * info.width + x) * info.channels;
        return [data[i], data[i + 1], data[i + 2]];
      };
      // Giữa vùng watermark (780..980, 380..480) phải đỏ; góc trên-trái vẫn đen.
      const [r, g] = pixel(880, 430);
      expect(r).toBeGreaterThan(200);
      expect(g).toBeLessThan(60);
      expect(pixel(10, 10)[0]).toBeLessThan(30);
    },
  );

  it('áp opacity', async () => {
    const base = await solidImage(200, 200, 'png');
    const out = await applyWatermark(base, await redWatermark(), {
      ...LAYOUT,
      x: 0,
      y: 0,
      scale: 0.5,
      margin: 0,
      opacity: 0.5,
    });
    const { data } = await sharp(out.buffer)
      .extract({ left: 10, top: 10, width: 1, height: 1 })
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(data[0]).toBeGreaterThan(100);
    expect(data[0]).toBeLessThan(160);
  });

  it('bỏ qua GIF', async () => {
    const gif = await sharp({
      create: { width: 10, height: 10, channels: 3, background: '#000' },
    })
      .gif()
      .toBuffer();
    await expect(
      applyWatermark(gif, await redWatermark(), LAYOUT),
    ).rejects.toBeInstanceOf(UnsupportedWatermarkTargetError);
  });
});
