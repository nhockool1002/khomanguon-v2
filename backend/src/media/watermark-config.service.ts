import { promises as fs } from 'fs';
import { join } from 'path';
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UPLOAD_ROOT } from '../common/dated-upload.util';
import { applyWatermark, type WatermarkLayout } from './watermark.util';

// Ảnh watermark lưu ở uploads/watermarks — CỐ Ý nằm ngoài uploads/posts (MEDIA_ROOT) để không lẫn
// vào lưới Thư viện Media, nhưng vẫn trong /uploads để được phục vụ tĩnh (xem trước trên admin).
export const WATERMARK_ROOT = join(UPLOAD_ROOT, 'watermarks');
export const WATERMARK_ID_PATTERN = /^[0-9a-f-]{36}\.png$/;

// "Mẫu watermark" = 1 ảnh watermark + bộ vị trí/kích thước/độ đậm đã chỉnh sẵn, đặt tên để dùng lại
// (chạy hàng loạt, hoặc tự chèn khi upload — autoApply bên dưới).
export interface WatermarkPreset extends WatermarkLayout {
  id: string;
  name: string;
  watermarkId: string;
}

export interface WatermarkConfig {
  presets: WatermarkPreset[];
  // Tự chèn watermark cho MỌI ảnh đi vào Thư viện Media qua MediaService.uploadBuffer (upload ở trang
  // Thư viện, upload/dán ảnh trong trình soạn bài, ảnh trích từ docx/html/pdf). KHÔNG áp cho
  // avatar/banner/ảnh cài đặt (đi qua UploadsController riêng, không qua uploadBuffer).
  autoApply: {
    enabled: boolean;
    presetId: string | null;
  };
}

// Lưu trong SiteSetting.value — cùng pattern key/value chung với member_digest_config/newsletter_config.
export const WATERMARK_CONFIG_KEY = 'watermark_config';

// Mặc định TẮT tự chèn — Admin phải chủ động tạo mẫu rồi bật.
export const DEFAULT_WATERMARK_CONFIG: WatermarkConfig = {
  presets: [],
  autoApply: { enabled: false, presetId: null },
};

function toJsonValue(config: WatermarkConfig): Prisma.InputJsonValue {
  return config as unknown as Prisma.InputJsonValue;
}

const AUTO_WATERMARK_MIME_TYPES = new Set([
  'image/webp',
  'image/jpeg',
  'image/png',
]);

// Tách riêng khỏi MediaWatermarkService để MediaService (uploadBuffer) dùng được mà không vòng phụ
// thuộc (MediaWatermarkService lại cần MediaService để ghi bản sao).
@Injectable()
export class WatermarkConfigService {
  private readonly logger = new Logger(WatermarkConfigService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getConfig(): Promise<WatermarkConfig> {
    const row = await this.prisma.siteSetting.findUnique({
      where: { key: WATERMARK_CONFIG_KEY },
    });
    if (!row) return DEFAULT_WATERMARK_CONFIG;
    const value = row.value as Partial<WatermarkConfig>;
    return {
      presets: Array.isArray(value.presets) ? value.presets : [],
      autoApply: {
        ...DEFAULT_WATERMARK_CONFIG.autoApply,
        ...(value.autoApply ?? {}),
      },
    };
  }

  async updateConfig(next: WatermarkConfig): Promise<WatermarkConfig> {
    const ids = new Set(next.presets.map((p) => p.id));
    if (ids.size !== next.presets.length) {
      throw new ConflictException('Trùng id mẫu watermark');
    }
    for (const preset of next.presets) {
      await this.readWatermark(preset.watermarkId).catch(() => {
        throw new NotFoundException(
          `Mẫu "${preset.name}" trỏ tới ảnh watermark không còn tồn tại`,
        );
      });
    }
    const autoApply = {
      enabled: next.autoApply.enabled,
      // Mẫu đang chọn đã bị xoá khỏi danh sách -> bỏ chọn luôn, và tắt nếu không còn mẫu nào.
      presetId:
        next.autoApply.presetId && ids.has(next.autoApply.presetId)
          ? next.autoApply.presetId
          : null,
    };
    if (autoApply.enabled && !autoApply.presetId) {
      throw new ConflictException(
        'Bật tự chèn watermark thì phải chọn 1 mẫu watermark',
      );
    }
    const config: WatermarkConfig = { presets: next.presets, autoApply };
    await this.prisma.siteSetting.upsert({
      where: { key: WATERMARK_CONFIG_KEY },
      update: { value: toJsonValue(config) },
      create: { key: WATERMARK_CONFIG_KEY, value: toJsonValue(config) },
    });
    return config;
  }

  async readWatermark(id: string): Promise<Buffer> {
    if (!WATERMARK_ID_PATTERN.test(id)) {
      throw new NotFoundException('Watermark không hợp lệ');
    }
    try {
      return await fs.readFile(join(WATERMARK_ROOT, id));
    } catch {
      throw new NotFoundException(
        'Không tìm thấy ảnh watermark — có thể đã bị xoá',
      );
    }
  }

  // Ảnh watermark đang được mẫu nào dùng — chặn xoá ảnh đó (MediaWatermarkService.removeWatermark)
  // để mẫu/tự chèn không âm thầm hỏng.
  async presetsUsingWatermark(watermarkId: string): Promise<WatermarkPreset[]> {
    const config = await this.getConfig();
    return config.presets.filter((p) => p.watermarkId === watermarkId);
  }

  // Gọi từ MediaService.uploadBuffer SAU khi resize. Không bao giờ throw: watermark lỗi (mẫu/ảnh
  // watermark bị xoá, ảnh động...) thì vẫn lưu ảnh gốc — mất watermark tốt hơn mất luôn ảnh upload.
  async autoWatermark(
    buffer: Buffer,
    mimetype: string,
  ): Promise<{ buffer: Buffer; applied: boolean }> {
    if (!AUTO_WATERMARK_MIME_TYPES.has(mimetype)) {
      return { buffer, applied: false };
    }
    try {
      const config = await this.getConfig();
      if (!config.autoApply.enabled || !config.autoApply.presetId) {
        return { buffer, applied: false };
      }
      const preset = config.presets.find(
        (p) => p.id === config.autoApply.presetId,
      );
      if (!preset) return { buffer, applied: false };
      const watermark = await this.readWatermark(preset.watermarkId);
      const result = await applyWatermark(buffer, watermark, preset);
      return { buffer: result.buffer, applied: true };
    } catch (err) {
      this.logger.warn(
        `Bỏ qua tự chèn watermark: ${err instanceof Error ? err.message : String(err)}`,
      );
      return { buffer, applied: false };
    }
  }
}
