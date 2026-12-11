import { promises as fs } from 'fs';
import { dirname, basename, join, relative, sep } from 'path';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  type CloudObjectSummary,
  R2ClientService,
} from '../storage/r2-client.service';
import {
  MEDIA_KEY_PREFIX,
  MEDIA_ROOT,
  UPLOAD_ROOT,
  buildDatedKey,
} from '../common/dated-upload.util';
import { resizeToWebpBuffer } from '../common/image-pipeline.util';
import { guessImageMimeType } from '../common/mime-by-ext.util';
import { WatermarkConfigService } from './watermark-config.service';

export interface MediaFileEntry {
  // Local: đường dẫn tương đối (từ /uploads). Cloud: object key thật trên bucket (luôn bắt đầu
  // "posts/..."). Dùng làm id vì cả 2 nguồn đều liệt kê trực tiếp từ nơi lưu trữ thật, không phải
  // từ 1 bảng có primary key riêng (xem lý do quét đĩa/bucket ở list() bên dưới).
  path: string;
  url: string;
  fileName: string;
  sizeBytes: number;
  mimeType: string;
  createdAt: string;
  uploadedBy: { id: string; displayName: string } | null;
}

// Bản đầy đủ dùng nội bộ (lọc/thống kê/dọn ảnh) — thêm khoá tháng để lọc theo tháng.
export interface MediaEntryInternal extends MediaFileEntry {
  // "yyyy-mm" — lấy từ đường dẫn posts/yyyy/mm/dd/... (đúng tháng tải lên kể cả khi file bị copy lại
  // làm đổi mtime), không có thì theo ngày sửa file/object.
  month: string;
}

export const MEDIA_TYPE_FILTERS: Record<string, string> = {
  webp: 'image/webp',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
};

export interface ListMediaParams {
  q?: string;
  page?: number;
  limit?: number;
  // Không truyền/rỗng = Local (hành vi gốc, quét đĩa). Có giá trị = id 1 StorageProvider R2/S3.
  storageProviderId?: string;
  month?: string; // "yyyy-mm"
  type?: string; // khoá của MEDIA_TYPE_FILTERS
  // id người tải lên, hoặc "none" = ảnh không có bản ghi người tải (tải qua /uploads, avatar, ảnh cũ).
  uploadedById?: string;
}

function monthOf(path: string, fallback: Date): string {
  const m = /(?:^|\/)posts\/(\d{4})\/(\d{2})\//.exec(path);
  if (m) return `${m[1]}-${m[2]}`;
  return fallback.toISOString().slice(0, 7);
}

function toRelPath(absolutePath: string): string {
  return relative(UPLOAD_ROOT, absolutePath).split(sep).join('/');
}

// Thư viện Media (kiểu WordPress) — Local quét trực tiếp cây thư mục đĩa uploads/posts/yyyy/mm/dd
// thay vì dựa vào 1 bảng DB để liệt kê: ảnh có thể tới từ nhiều nguồn khác nhau cùng ghi vào cây
// thư mục này (trình soạn bài viết/avatar/banner qua UploadsController, hoặc chính thư viện Media
// này) nên quét đĩa là cách duy nhất đảm bảo luôn thấy đủ. Cloud (R2/S3) áp dụng đúng triết lý này —
// liệt kê object THẬT trong bucket (r2Client.listObjects) thay vì tin vào 1 bảng DB có thể lệch nếu
// object bị xoá/thêm ngoài luồng app. Bảng MediaFile ở cả 2 trường hợp chỉ dùng để bổ sung tên
// gốc/người tải lên khi ảnh được tải qua chính endpoint /media, không phải nguồn liệt kê chính.
// Liệt kê đủ bucket giờ có thể là nhiều lượt ListObjectsV2 (1000 object/lượt) — mỗi lần chuyển
// trang/tìm kiếm trong Thư viện Media mà liệt kê lại từ đầu sẽ chậm và tốn request R2. Cache ngắn
// theo provider, xoá ngay khi chính app thêm/xoá object (putCloudObject/remove) nên thao tác của
// admin luôn thấy kết quả tức thì; chỉ thay đổi NGOÀI app mới trễ tối đa TTL.
const CLOUD_LIST_CACHE_TTL_MS = 60_000;

@Injectable()
export class MediaService {
  private readonly cloudListCache = new Map<
    string,
    { expiresAt: number; objects: CloudObjectSummary[] }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly r2Client: R2ClientService,
    private readonly watermarkConfig: WatermarkConfigService,
  ) {}

  private async walk(dir: string): Promise<string[]> {
    let entries: import('fs').Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return [];
    }
    const files: string[] = [];
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...(await this.walk(full)));
      } else if (
        guessImageMimeType(entry.name) !== 'application/octet-stream'
      ) {
        files.push(full);
      }
    }
    return files;
  }

  async list(
    params: ListMediaParams,
  ): Promise<{ items: MediaFileEntry[]; total: number }> {
    const all = await this.allEntries(params.storageProviderId);
    const q = params.q?.trim().toLowerCase();
    const mime = params.type ? MEDIA_TYPE_FILTERS[params.type] : undefined;
    const filtered = all.filter(
      (e) =>
        (!q || e.fileName.toLowerCase().includes(q)) &&
        (!params.month || e.month === params.month) &&
        (!mime || e.mimeType === mime) &&
        (!params.uploadedById ||
          (params.uploadedById === 'none'
            ? !e.uploadedBy
            : e.uploadedBy?.id === params.uploadedById)),
    );

    const total = filtered.length;
    const take = Math.min(Math.max(params.limit ?? 24, 1), 60);
    const skip = (Math.max(params.page ?? 1, 1) - 1) * take;
    const items = filtered
      .slice(skip, skip + take)
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      .map(({ month, ...entry }) => entry);
    return { items, total };
  }

  // Giá trị cho các ô lọc (tháng/loại/người tải) kèm số lượng — tính trên toàn bộ nguồn đang chọn.
  async filterOptions(storageProviderId?: string): Promise<{
    months: { value: string; count: number }[];
    types: { value: string; count: number }[];
    uploaders: { id: string; displayName: string; count: number }[];
    noUploaderCount: number;
  }> {
    const all = await this.allEntries(storageProviderId);
    const months = new Map<string, number>();
    const types = new Map<string, number>();
    const uploaders = new Map<string, { displayName: string; count: number }>();
    let noUploaderCount = 0;
    const typeByMime = new Map(
      Object.entries(MEDIA_TYPE_FILTERS).map(([k, v]) => [v, k]),
    );
    for (const e of all) {
      months.set(e.month, (months.get(e.month) ?? 0) + 1);
      const type = typeByMime.get(e.mimeType);
      if (type) types.set(type, (types.get(type) ?? 0) + 1);
      if (e.uploadedBy) {
        const cur = uploaders.get(e.uploadedBy.id);
        uploaders.set(e.uploadedBy.id, {
          displayName: e.uploadedBy.displayName,
          count: (cur?.count ?? 0) + 1,
        });
      } else {
        noUploaderCount++;
      }
    }
    return {
      months: [...months.entries()]
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([value, count]) => ({ value, count })),
      types: [...types.entries()].map(([value, count]) => ({ value, count })),
      uploaders: [...uploaders.entries()]
        .map(([id, u]) => ({ id, ...u }))
        .sort((a, b) => b.count - a.count),
      noUploaderCount,
    };
  }

  // Toàn bộ ảnh của 1 nguồn (đã sắp mới nhất trước) — nền chung cho list/filterOptions/dọn ảnh.
  async allEntries(storageProviderId?: string): Promise<MediaEntryInternal[]> {
    return storageProviderId
      ? this.allCloudEntries(storageProviderId)
      : this.allLocalEntries();
  }

  private async allLocalEntries(): Promise<MediaEntryInternal[]> {
    const absolutePaths = await this.walk(MEDIA_ROOT);
    const relPaths = absolutePaths.map(toRelPath);

    // Metadata DB (originalName/uploadedBy) cho TOÀN BỘ file — cần để lọc/tìm theo tên hiển thị và
    // người tải, không chỉ cho 1 trang.
    const allUrls = relPaths.map((p) => `/uploads/${p}`);
    const dbRows = allUrls.length
      ? await this.prisma.mediaFile.findMany({
          where: { url: { in: allUrls } },
          select: {
            url: true,
            originalName: true,
            uploadedBy: { select: { id: true, displayName: true } },
          },
        })
      : [];
    const dbByUrl = new Map(dbRows.map((r) => [r.url, r]));

    const withStats = await Promise.all(
      relPaths.map(async (relPath) => ({
        relPath,
        stat: await fs.stat(join(UPLOAD_ROOT, relPath)),
      })),
    );
    withStats.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);

    return withStats.map(({ relPath, stat }) => {
      const url = `/uploads/${relPath}`;
      const dbRow = dbByUrl.get(url);
      return {
        path: relPath,
        url,
        fileName: dbRow?.originalName ?? basename(relPath),
        sizeBytes: stat.size,
        mimeType: guessImageMimeType(relPath),
        createdAt: stat.mtime.toISOString(),
        uploadedBy: dbRow?.uploadedBy ?? null,
        month: monthOf(relPath, stat.mtime),
      };
    });
  }

  private async allCloudEntries(
    storageProviderId: string,
  ): Promise<MediaEntryInternal[]> {
    const provider = await this.prisma.storageProvider.findUnique({
      where: { id: storageProviderId },
      select: { publicBaseUrl: true },
    });
    if (!provider?.publicBaseUrl) {
      throw new NotFoundException(
        'Storage provider chưa cấu hình publicBaseUrl — không dùng được cho Thư viện Media',
      );
    }
    const publicBase = provider.publicBaseUrl.replace(/\/+$/, '');

    const objects = [...(await this.listCloudObjectsCached(storageProviderId))];

    const fileNames = objects.map((o) => basename(o.key));
    const dbRows = fileNames.length
      ? await this.prisma.mediaFile.findMany({
          where: { storageProviderId, fileName: { in: fileNames } },
          select: {
            fileName: true,
            originalName: true,
            uploadedBy: { select: { id: true, displayName: true } },
          },
        })
      : [];
    const dbByFileName = new Map(dbRows.map((r) => [r.fileName, r]));

    objects.sort(
      (a, b) =>
        (b.lastModified?.getTime() ?? 0) - (a.lastModified?.getTime() ?? 0),
    );

    return objects.map((obj) => {
      const fileName = basename(obj.key);
      const dbRow = dbByFileName.get(fileName);
      const modified = obj.lastModified ?? new Date();
      return {
        path: obj.key,
        url: `${publicBase}/${obj.key}`,
        fileName: dbRow?.originalName ?? fileName,
        sizeBytes: obj.sizeBytes,
        mimeType: guessImageMimeType(obj.key),
        createdAt: modified.toISOString(),
        uploadedBy: dbRow?.uploadedBy ?? null,
        month: monthOf(obj.key, modified),
      };
    });
  }

  private async listCloudObjectsCached(
    storageProviderId: string,
  ): Promise<CloudObjectSummary[]> {
    const cached = this.cloudListCache.get(storageProviderId);
    if (cached && cached.expiresAt > Date.now()) return cached.objects;
    const objects = await this.r2Client.listObjects(
      storageProviderId,
      MEDIA_KEY_PREFIX,
    );
    this.cloudListCache.set(storageProviderId, {
      expiresAt: Date.now() + CLOUD_LIST_CACHE_TTL_MS,
      objects,
    });
    return objects;
  }

  invalidateCloudList(storageProviderId: string): void {
    this.cloudListCache.delete(storageProviderId);
  }

  // "key" luôn theo cấu trúc "posts/yyyy/mm/dd/<uuid>.ext" (xem buildDatedKey trong
  // dated-upload.util.ts) dù Local hay Cloud — Local ghi vào UPLOAD_ROOT/<key> trên đĩa, Cloud ghi
  // lên bucket đúng key đó, chỉ khác cách tính "url" cuối cùng.
  async record(params: {
    key: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    uploadedById: string;
    storageProviderId?: string;
  }): Promise<{ url: string }> {
    const {
      key,
      originalName,
      mimeType,
      sizeBytes,
      uploadedById,
      storageProviderId,
    } = params;
    let url: string;
    if (storageProviderId) {
      const provider = await this.prisma.storageProvider.findUnique({
        where: { id: storageProviderId },
        select: { publicBaseUrl: true },
      });
      const publicBase = provider?.publicBaseUrl?.replace(/\/+$/, '') ?? '';
      url = `${publicBase}/${key}`;
    } else {
      url = `/uploads/${key}`;
    }

    await this.prisma.mediaFile.create({
      data: {
        fileName: basename(key),
        originalName,
        mimeType,
        sizeBytes,
        url,
        uploadedById,
        storageProviderId,
      },
    });
    return { url };
  }

  // Upload 1 ảnh từ Buffer (không qua multipart HTTP) — dùng bởi MediaController.upload() và các
  // nơi tự tạo ảnh trong lúc xử lý (vd content-import: ảnh trích từ docx/html/pdf). Gộp lại logic
  // resize→chọn nơi ghi (đĩa hay cloud)→ghi bảng MediaFile từng bị lặp lại giữa các chỗ gọi.
  async uploadBuffer(params: {
    buffer: Buffer;
    mimetype: string;
    originalName: string;
    uploadedById: string;
    storageProviderId?: string;
    // Bỏ qua "tự chèn watermark" (Cài đặt watermark) cho riêng lần tải này — vd admin tải lên ảnh
    // logo/ảnh minh hoạ không muốn có watermark.
    skipAutoWatermark?: boolean;
  }): Promise<{ url: string; watermarked: boolean }> {
    const resized = await resizeToWebpBuffer(params.buffer, params.mimetype);
    const { mimetype, ext } = resized;
    // Sau resize (watermark tính theo kích thước ảnh CUỐI CÙNG) — định dạng giữ nguyên nên
    // mimetype/ext không đổi.
    const { buffer, applied: watermarked } = params.skipAutoWatermark
      ? { buffer: resized.buffer, applied: false }
      : await this.watermarkConfig.autoWatermark(resized.buffer, mimetype);
    const key = buildDatedKey(ext || '.bin');

    if (params.storageProviderId) {
      await this.putCloudObject(
        params.storageProviderId,
        key,
        buffer,
        mimetype,
      );
    } else {
      const dest = join(UPLOAD_ROOT, key);
      await fs.mkdir(dirname(dest), { recursive: true });
      await fs.writeFile(dest, buffer);
    }

    const { url } = await this.record({
      key,
      originalName: params.originalName,
      mimeType: mimetype,
      sizeBytes: buffer.length,
      uploadedById: params.uploadedById,
      storageProviderId: params.storageProviderId,
    });
    return { url, watermarked };
  }

  // Pass-through mỏng cho controller (giữ nguyên chỗ duy nhất gọi R2ClientService trong module này
  // là qua MediaService, không tiêm thẳng R2ClientService vào MediaController).
  async putCloudObject(
    storageProviderId: string,
    key: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<void> {
    await this.r2Client.putObject(storageProviderId, key, buffer, contentType);
    this.invalidateCloudList(storageProviderId);
  }

  async remove(path: string, storageProviderId?: string): Promise<void> {
    if (storageProviderId) {
      if (!path.startsWith(MEDIA_KEY_PREFIX)) {
        throw new NotFoundException('Đường dẫn không hợp lệ');
      }
      await this.r2Client.deleteObject(storageProviderId, path);
      this.invalidateCloudList(storageProviderId);
      await this.prisma.mediaFile.deleteMany({
        where: { storageProviderId, fileName: basename(path) },
      });
      return;
    }

    const target = join(UPLOAD_ROOT, path);
    // Chặn path traversal (vd "../../etc/passwd") — chỉ cho xoá file thật sự nằm trong uploads/posts.
    if (!target.startsWith(MEDIA_ROOT + sep)) {
      throw new NotFoundException('Đường dẫn không hợp lệ');
    }
    await fs.rm(target, { force: true });
    await this.prisma.mediaFile.deleteMany({
      where: { url: `/uploads/${path}` },
    });
  }
}
