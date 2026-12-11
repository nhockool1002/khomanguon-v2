import sharp from 'sharp';
import { ConflictException } from '@nestjs/common';
import {
  WatermarkConfigService,
  type WatermarkConfig,
  type WatermarkPreset,
} from './watermark-config.service';
import type { PrismaService } from '../prisma/prisma.service';

const WM_ID = '00000000-0000-4000-8000-000000000000.png';
const PRESET: WatermarkPreset = {
  id: 'logo',
  name: 'Logo góc phải',
  watermarkId: WM_ID,
  x: 1,
  y: 1,
  scale: 0.3,
  opacity: 1,
  margin: 0,
};

function makeService(stored: WatermarkConfig | null) {
  const upsert = jest.fn().mockResolvedValue(undefined);
  const prisma = {
    siteSetting: {
      findUnique: jest
        .fn()
        .mockResolvedValue(stored ? { value: stored } : null),
      upsert,
    },
  } as unknown as PrismaService;
  const service = new WatermarkConfigService(prisma);
  jest.spyOn(service, 'readWatermark').mockImplementation(async (id) => {
    if (id !== WM_ID) throw new Error('not found');
    return sharp({
      create: {
        width: 40,
        height: 20,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
  });
  return { service, upsert };
}

function blackWebp(): Promise<Buffer> {
  return sharp({
    create: { width: 200, height: 100, channels: 3, background: '#000' },
  })
    .webp()
    .toBuffer();
}

describe('WatermarkConfigService.autoWatermark', () => {
  it('không làm gì khi chưa bật', async () => {
    const { service } = makeService(null);
    const input = await blackWebp();
    const out = await service.autoWatermark(input, 'image/webp');
    expect(out.applied).toBe(false);
    expect(out.buffer).toBe(input);
  });

  it('chèn đúng mẫu đang chọn khi bật', async () => {
    const { service } = makeService({
      presets: [PRESET],
      autoApply: { enabled: true, presetId: 'logo' },
    });
    const out = await service.autoWatermark(await blackWebp(), 'image/webp');
    expect(out.applied).toBe(true);
    const meta = await sharp(out.buffer).metadata();
    expect(meta.format).toBe('webp');
    // Góc dưới-phải (vùng watermark 60x30) phải đỏ.
    const { data } = await sharp(out.buffer)
      .extract({ left: 185, top: 90, width: 1, height: 1 })
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(data[0]).toBeGreaterThan(200);
  });

  it('bỏ qua GIF và không throw khi ảnh watermark đã mất', async () => {
    const { service } = makeService({
      presets: [{ ...PRESET, watermarkId: 'missing' }],
      autoApply: { enabled: true, presetId: 'logo' },
    });
    const gif = Buffer.from('GIF89a');
    expect((await service.autoWatermark(gif, 'image/gif')).applied).toBe(false);
    const webp = await blackWebp();
    const out = await service.autoWatermark(webp, 'image/webp');
    expect(out).toEqual({ buffer: webp, applied: false });
  });
});

describe('WatermarkConfigService.updateConfig', () => {
  it('bỏ chọn mẫu đã bị xoá và từ chối bật khi không có mẫu', async () => {
    const { service } = makeService(null);
    await expect(
      service.updateConfig({
        presets: [],
        autoApply: { enabled: true, presetId: 'logo' },
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('lưu mẫu hợp lệ', async () => {
    const { service, upsert } = makeService(null);
    const saved = await service.updateConfig({
      presets: [PRESET],
      autoApply: { enabled: true, presetId: 'logo' },
    });
    expect(saved.autoApply).toEqual({ enabled: true, presetId: 'logo' });
    expect(upsert).toHaveBeenCalledTimes(1);
  });
});
