import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { MediaService } from './media.service';
import { MediaWatermarkService } from './media-watermark.service';
import { ApplyWatermarkDto } from './dto/apply-watermark.dto';
import { UpdateWatermarkConfigDto } from './dto/update-watermark-config.dto';
import { BulkDeleteMediaDto } from './dto/bulk-delete-media.dto';
import { MediaUsageService } from './media-usage.service';
import { WatermarkConfigService } from './watermark-config.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../roles/guards/permissions.guard';
import { Permissions } from '../roles/decorators/permissions.decorator';
import { PERMISSIONS } from '../roles/permissions.constant';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

interface AuthUser {
  id: string;
  email: string;
}

const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];
const MAX_FILE_SIZE = 5 * 1024 * 1024;
// Ảnh watermark (logo/chữ ký) — PNG/WebP nền trong suốt là chính, vẫn nhận JPEG.
const WATERMARK_MIME_TYPES = ['image/png', 'image/webp', 'image/jpeg'];
const WATERMARK_MAX_FILE_SIZE = 2 * 1024 * 1024;

@Controller('media')
export class MediaController {
  constructor(
    private readonly mediaService: MediaService,
    private readonly watermarkService: MediaWatermarkService,
    private readonly watermarkConfig: WatermarkConfigService,
    private readonly mediaUsage: MediaUsageService,
    private readonly prisma: PrismaService,
  ) {}

  // POST_CREATE (không phải MEDIA_MANAGE) — endpoint này còn được gọi từ MediaPickerModal trong
  // trình soạn bài viết (chèn ảnh nội dung/chọn Ảnh đại diện/Ảnh OG), ai viết được bài (post.create)
  // cũng cần duyệt/tải lên thư viện, đúng bar quyền /uploads đã dùng cho upload ảnh nội dung. Trang
  // quản trị "Thư viện Media" (toàn quyền, gồm cả xoá) vẫn chỉ Admin/role có media.manage vào được
  // (chặn ở frontend admin-nav.ts + media-library/page.tsx) — DELETE bên dưới vẫn giữ MEDIA_MANAGE.
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.POST_CREATE)
  @Get()
  list(
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('storageProviderId') storageProviderId?: string,
    @Query('month') month?: string,
    @Query('type') type?: string,
    @Query('uploadedById') uploadedById?: string,
  ) {
    return this.mediaService.list({
      q,
      page: Number(page) || 1,
      limit: Number(limit) || 24,
      storageProviderId: storageProviderId || undefined,
      month: month && /^\d{4}-\d{2}$/.test(month) ? month : undefined,
      type: type || undefined,
      uploadedById: uploadedById || undefined,
    });
  }

  // Giá trị cho các ô lọc tháng/loại/người tải ở Thư viện Media (kèm số lượng ảnh mỗi giá trị).
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.POST_CREATE)
  @Get('filter-options')
  filterOptions(@Query('storageProviderId') storageProviderId?: string) {
    return this.mediaService.filterOptions(storageProviderId || undefined);
  }

  // Ảnh đang được dùng ở đâu (bài viết/slider/widget/cài đặt/avatar...) — hiện trước khi xoá.
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.MEDIA_MANAGE)
  @Get('usage')
  usage(@Query('path') path: string) {
    if (!path) throw new BadRequestException('Thiếu path');
    return this.mediaUsage.findUsage(path);
  }

  // Quét ảnh không còn nơi nào dùng và cũ hơn olderThanDays ngày (mặc định 7, tối thiểu 1).
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.MEDIA_MANAGE)
  @Get('unused')
  unused(
    @Query('storageProviderId') storageProviderId?: string,
    @Query('olderThanDays') olderThanDays?: string,
  ) {
    const days = Math.min(Math.max(Number(olderThanDays) || 7, 1), 3650);
    return this.mediaUsage.scanUnused(storageProviderId || undefined, days);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.MEDIA_MANAGE)
  @Post('bulk-delete')
  bulkDelete(@Body() dto: BulkDeleteMediaDto) {
    return this.mediaUsage.bulkDelete(
      dto.paths,
      dto.storageProviderId || undefined,
    );
  }

  // Danh sách nguồn khả dụng cho tab Local/R2/S3 (media-picker-modal.tsx, admin/media-library) —
  // cùng bar quyền post.create với list()/upload() ở trên vì mọi tác giả bài viết cần biết tab nào
  // dùng được. Chỉ trả Provider đang isDefault + đã cấu hình publicBaseUrl (Provider thiếu domain
  // public thì không dùng được cho Media — ảnh sẽ không có URL vĩnh viễn để hiển thị), và chỉ 3
  // field cần cho UI tab, không lộ endpoint/accessKeyId như GET /storage-providers (quyền cao hơn).
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.POST_CREATE)
  @Get('storage-targets')
  async storageTargets() {
    const providers = await this.prisma.storageProvider.findMany({
      where: {
        isDefault: true,
        publicBaseUrl: { not: null },
        type: { in: ['R2', 'S3'] },
      },
      select: { id: true, type: true, label: true },
    });
    return providers;
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.POST_CREATE)
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_FILE_SIZE },
      fileFilter: (_req, file, callback) => {
        if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
          callback(
            new BadRequestException('Chỉ chấp nhận ảnh JPEG/PNG/WebP/GIF'),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
  )
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Body('storageProviderId') storageProviderId: string | undefined,
    // "1" = bỏ qua tự chèn watermark cho lần tải này (ô "Không chèn watermark" ở trang Thư viện).
    @Body('skipWatermark') skipWatermark: string | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    if (!file) throw new BadRequestException('Thiếu file');

    // Trả url — trình soạn bài (dán ảnh từ clipboard, rich-text-editor.tsx) cần url để chèn ngay.
    const { url, watermarked } = await this.mediaService.uploadBuffer({
      buffer: file.buffer,
      mimetype: file.mimetype,
      originalName: file.originalname,
      uploadedById: user.id,
      storageProviderId: storageProviderId || undefined,
      skipAutoWatermark: skipWatermark === '1',
    });
    return { ok: true, url, watermarked };
  }

  // Trạng thái "tự chèn watermark" cho UI tải lên (trang Thư viện + MediaPickerModal trong trình
  // soạn) — cùng bar quyền post.create với upload(); chỉ trả bật/tắt + tên mẫu, không lộ cấu hình.
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.POST_CREATE)
  @Get('watermark-auto')
  async watermarkAutoStatus() {
    const config = await this.watermarkConfig.getConfig();
    const preset = config.presets.find(
      (p) => p.id === config.autoApply.presetId,
    );
    return {
      enabled: config.autoApply.enabled && Boolean(preset),
      presetName: preset?.name ?? null,
    };
  }

  // path (không phải id DB) — Thư viện Media liệt kê trực tiếp từ nơi lưu trữ thật (đĩa hoặc bucket)
  // nên định danh 1 file là key/đường dẫn tương đối của nó, giống cách cloud-files dùng ?key= (xem
  // cloud-files.controller.ts).
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.MEDIA_MANAGE)
  @Delete()
  remove(
    @Query('path') path: string,
    @Query('storageProviderId') storageProviderId?: string,
  ) {
    if (!path) throw new BadRequestException('Thiếu path');
    return this.mediaService.remove(path, storageProviderId || undefined);
  }

  // ───────────────────────── Watermark (chỉ trang Thư viện Media, quyền media.manage) ─────────
  // Không mở cho post.create như list()/upload(): chèn watermark (nhất là chế độ ghi đè) sửa ảnh
  // đang được nhiều bài viết dùng chung — cùng mức rủi ro với xoá ảnh, nên cùng bar quyền với DELETE.

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.MEDIA_MANAGE)
  @Get('watermark-config')
  getWatermarkConfig() {
    return this.watermarkConfig.getConfig();
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.MEDIA_MANAGE)
  @Put('watermark-config')
  updateWatermarkConfig(@Body() dto: UpdateWatermarkConfigDto) {
    return this.watermarkConfig.updateConfig(dto);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.MEDIA_MANAGE)
  @Get('watermarks')
  listWatermarks() {
    return this.watermarkService.listWatermarks();
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.MEDIA_MANAGE)
  @Post('watermarks')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: WATERMARK_MAX_FILE_SIZE },
      fileFilter: (_req, file, callback) => {
        if (!WATERMARK_MIME_TYPES.includes(file.mimetype)) {
          callback(
            new BadRequestException('Watermark chỉ nhận ảnh PNG/WebP/JPEG'),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
  )
  uploadWatermark(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Thiếu file');
    return this.watermarkService.saveWatermark(file.buffer);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.MEDIA_MANAGE)
  @Delete('watermarks/:id')
  async removeWatermark(@Param('id') id: string) {
    await this.watermarkService.removeWatermark(id);
    return { ok: true };
  }

  // Chèn watermark cho 1 lô ảnh (tối đa WATERMARK_MAX_ITEMS_PER_REQUEST/lần — frontend tự chia lô
  // khi chạy hàng loạt). Luôn trả 200 kèm kết quả từng ảnh, lỗi riêng lẻ không làm hỏng cả lô.
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @Permissions(PERMISSIONS.MEDIA_MANAGE)
  @Post('watermark')
  applyWatermark(
    @Body() dto: ApplyWatermarkDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.watermarkService.apply(dto, user.id);
  }
}
