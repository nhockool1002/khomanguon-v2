import { promises as fs } from 'fs';
import { randomUUID } from 'crypto';
import { basename, dirname, join, normalize, sep } from 'path';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../prisma/prisma.service';
import { R2ClientService } from '../storage/r2-client.service';
import {
  MEDIA_KEY_PREFIX,
  MEDIA_ROOT,
  UPLOAD_ROOT,
  buildDatedKey,
} from '../common/dated-upload.util';
import { MediaService } from './media.service';
import {
  UnsupportedWatermarkTargetError,
  applyWatermark,
  type WatermarkLayout,
} from './watermark.util';
import type { ApplyWatermarkDto } from './dto/apply-watermark.dto';

// Ảnh watermark lưu ở uploads/watermarks — CỐ Ý nằm ngoài uploads/posts (MEDIA_ROOT) để không lẫn
// vào lưới Thư viện Media, nhưng vẫn trong /uploads để được phục vụ tĩnh (xem trước trên admin).
// Luôn lưu local kể cả khi đang thao tác tab R2/S3: watermark là "công cụ" của admin, không phải
// nội dung công khai, và chỉ backend cần đọc nó lúc xử lý.
export const WATERMARK_ROOT = join(UPLOAD_ROOT, 'watermarks');
const WATERMARK_ID_PATTERN = /^[0-9a-f-]{36}\.png$/;
// Giới hạn cạnh dài của ảnh watermark lưu trữ — đủ nét cho ảnh 1920px (pipeline upload Media resize
// về tối đa 1920px), tránh giữ file PNG khổng lồ chỉ để thu nhỏ lại mỗi lần chạy.
const WATERMARK_MAX_EDGE = 2000;

export interface WatermarkAsset {
  id: string;
  url: string;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
}

export interface WatermarkItemResult {
  path: string;
  ok: boolean;
  skipped?: boolean;
  error?: string;
  // Chế độ copy: path/url của ảnh mới. Chế độ overwrite: trùng path gốc.
  newPath?: string;
  url?: string;
}

@Injectable()
export class MediaWatermarkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly r2Client: R2ClientService,
    private readonly mediaService: MediaService,
  ) {}

  // ───────────────────────── Quản lý ảnh watermark ─────────────────────────

  async listWatermarks(): Promise<WatermarkAsset[]> {
    let names: string[];
    try {
      names = await fs.readdir(WATERMARK_ROOT);
    } catch {
      return [];
    }
    const assets = await Promise.all(
      names
        .filter((n) => WATERMARK_ID_PATTERN.test(n))
        .map(async (id) => {
          const full = join(WATERMARK_ROOT, id);
          const [stat, meta] = await Promise.all([
            fs.stat(full),
            sharp(full).metadata(),
          ]);
          return {
            id,
            url: `/uploads/watermarks/${id}`,
            width: meta.width ?? 0,
            height: meta.height ?? 0,
            sizeBytes: stat.size,
            createdAt: stat.mtime.toISOString(),
          };
        }),
    );
    return assets.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  // Luôn chuẩn hoá về PNG để giữ kênh trong suốt (logo/chữ ký nền trong suốt là trường hợp chính),
  // dù người dùng tải lên JPG/WebP.
  async saveWatermark(buffer: Buffer): Promise<WatermarkAsset> {
    let png: Buffer;
    try {
      png = await sharp(buffer)
        .rotate()
        .resize({
          width: WATERMARK_MAX_EDGE,
          height: WATERMARK_MAX_EDGE,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .png({ compressionLevel: 9 })
        .toBuffer();
    } catch {
      throw new BadRequestException('File không phải ảnh hợp lệ');
    }
    await fs.mkdir(WATERMARK_ROOT, { recursive: true });
    const id = `${randomUUID()}.png`;
    await fs.writeFile(join(WATERMARK_ROOT, id), png);
    const meta = await sharp(png).metadata();
    return {
      id,
      url: `/uploads/watermarks/${id}`,
      width: meta.width ?? 0,
      height: meta.height ?? 0,
      sizeBytes: png.length,
      createdAt: new Date().toISOString(),
    };
  }

  async removeWatermark(id: string): Promise<void> {
    if (!WATERMARK_ID_PATTERN.test(id)) {
      throw new NotFoundException('Watermark không hợp lệ');
    }
    await fs.rm(join(WATERMARK_ROOT, id), { force: true });
  }

  private async readWatermark(id: string): Promise<Buffer> {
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

  // ───────────────────────── Chèn watermark hàng loạt ─────────────────────────

  // Xử lý tuần tự từng ảnh (không Promise.all) — sharp đã tự dùng đa luồng cho mỗi ảnh, chạy song
  // song nhiều ảnh lớn cùng lúc chỉ làm tăng đột biến RAM của container backend. Lỗi ở 1 ảnh KHÔNG
  // dừng cả lô: mỗi ảnh có kết quả riêng để frontend báo rõ ảnh nào lỗi/bỏ qua.
  async apply(
    dto: ApplyWatermarkDto,
    uploadedById: string,
  ): Promise<{ results: WatermarkItemResult[] }> {
    const watermark = await this.readWatermark(dto.watermarkId);
    const layout: WatermarkLayout = {
      x: dto.x,
      y: dto.y,
      scale: dto.scale,
      opacity: dto.opacity,
      margin: dto.margin,
    };
    const storageProviderId = dto.storageProviderId || undefined;

    const results: WatermarkItemResult[] = [];
    for (const path of dto.paths) {
      try {
        results.push(
          await this.applyOne(
            path,
            storageProviderId,
            watermark,
            layout,
            dto.mode,
            uploadedById,
          ),
        );
      } catch (err) {
        results.push({
          path,
          ok: false,
          skipped: err instanceof UnsupportedWatermarkTargetError,
          error: err instanceof Error ? err.message : 'Lỗi không xác định',
        });
      }
    }
    return { results };
  }

  private async applyOne(
    path: string,
    storageProviderId: string | undefined,
    watermark: Buffer,
    layout: WatermarkLayout,
    mode: 'overwrite' | 'copy',
    uploadedById: string,
  ): Promise<WatermarkItemResult> {
    const original = storageProviderId
      ? await this.r2Client.getObjectBuffer(
          storageProviderId,
          this.assertCloudKey(path),
        )
      : await fs.readFile(this.resolveLocalPath(path));

    const { buffer, mimetype, ext } = await applyWatermark(
      original,
      watermark,
      layout,
    );

    if (mode === 'overwrite') {
      if (storageProviderId) {
        await this.r2Client.putObject(
          storageProviderId,
          path,
          buffer,
          mimetype,
        );
        this.mediaService.invalidateCloudList(storageProviderId);
        await this.prisma.mediaFile.updateMany({
          where: { storageProviderId, fileName: basename(path) },
          data: { sizeBytes: buffer.length },
        });
        const url = await this.cloudUrl(storageProviderId, path);
        return { path, ok: true, newPath: path, url };
      }
      // Ghi ra file tạm rồi rename — rename trong cùng thư mục là thao tác nguyên tử, tránh trường
      // hợp tiến trình chết giữa chừng để lại ảnh gốc bị ghi dở (hỏng hẳn, không còn bản nào).
      const target = this.resolveLocalPath(path);
      const tmp = join(dirname(target), `.${randomUUID()}.tmp`);
      await fs.writeFile(tmp, buffer);
      await fs.rename(tmp, target);
      await this.prisma.mediaFile.updateMany({
        where: { url: `/uploads/${path}` },
        data: { sizeBytes: buffer.length },
      });
      return { path, ok: true, newPath: path, url: `/uploads/${path}` };
    }

    // mode === 'copy' — ghi ảnh mới theo đúng convention posts/yyyy/mm/dd/<uuid>.ext + bảng
    // MediaFile (giống uploadBuffer) nhưng KHÔNG chạy lại resizeToWebpBuffer: ảnh trong thư viện đã
    // qua pipeline lúc tải lên, nén lại lần nữa chỉ làm giảm chất lượng.
    const key = buildDatedKey(ext);
    if (storageProviderId) {
      await this.mediaService.putCloudObject(
        storageProviderId,
        key,
        buffer,
        mimetype,
      );
    } else {
      const dest = join(UPLOAD_ROOT, key);
      await fs.mkdir(dirname(dest), { recursive: true });
      await fs.writeFile(dest, buffer);
    }
    const originalName = await this.lookupOriginalName(path, storageProviderId);
    const { url } = await this.mediaService.record({
      key,
      originalName: withWatermarkSuffix(originalName, ext),
      mimeType: mimetype,
      sizeBytes: buffer.length,
      uploadedById,
      storageProviderId,
    });
    return { path, ok: true, newPath: key, url };
  }

  // Chặn path traversal (vd "../../etc/passwd") — chỉ cho đụng file thật sự nằm trong uploads/posts,
  // cùng quy tắc với MediaService.remove().
  private resolveLocalPath(path: string): string {
    const target = normalize(join(UPLOAD_ROOT, path));
    if (!target.startsWith(MEDIA_ROOT + sep)) {
      throw new NotFoundException('Đường dẫn không hợp lệ');
    }
    return target;
  }

  private assertCloudKey(path: string): string {
    if (!path.startsWith(MEDIA_KEY_PREFIX) || path.split('/').includes('..')) {
      throw new NotFoundException('Đường dẫn không hợp lệ');
    }
    return path;
  }

  private async cloudUrl(storageProviderId: string, key: string) {
    const provider = await this.prisma.storageProvider.findUnique({
      where: { id: storageProviderId },
      select: { publicBaseUrl: true },
    });
    const publicBase = provider?.publicBaseUrl?.replace(/\/+$/, '') ?? '';
    return `${publicBase}/${key}`;
  }

  private async lookupOriginalName(
    path: string,
    storageProviderId: string | undefined,
  ): Promise<string> {
    const row = await this.prisma.mediaFile.findFirst({
      where: storageProviderId
        ? { storageProviderId, fileName: basename(path) }
        : { url: `/uploads/${path}` },
      select: { originalName: true },
    });
    return row?.originalName ?? basename(path);
  }
}

// "logo.png" + ".webp" -> "logo-watermark.webp" — tên hiển thị dễ nhận ra trong thư viện.
function withWatermarkSuffix(name: string, ext: string): string {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  return `${stem}-watermark${ext}`;
}
