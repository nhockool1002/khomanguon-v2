import { basename } from 'path';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MediaService, type MediaFileEntry } from './media.service';

// "Ảnh này đang được dùng ở đâu?" + dọn ảnh không còn nơi nào dùng.
//
// Ảnh trong thư viện (uploads/posts/... hoặc key posts/... trên R2/S3) có thể được tham chiếu từ RẤT
// nhiều chỗ, không chỉ nội dung bài viết — bỏ sót 1 nguồn là "dọn ảnh" xoá nhầm, vỡ ảnh trên site:
//  - Post: contentHtml, thumbnailUrl, ogImageUrl (MỌI trạng thái, kể cả nháp/ẩn/chờ duyệt)
//  - SliderSlide.imageUrl
//  - Widget.config (widget HTML) và SiteSetting.value (logo/banner/ảnh trong template email...) — Json
//  - User.avatarUrl — avatar tải qua /uploads cũng nằm chung thư mục uploads/posts (dated-upload.util.ts)
//  - Comment.content, ProfileMessage.content — phòng trường hợp có chèn ảnh
// So khớp theo TÊN FILE (phần cuối đường dẫn) thay vì cả URL: URL lưu trong DB có thể là tuyệt đối
// (https://api.../uploads/...), tương đối (/uploads/...), domain R2 public, hoặc đã qua CDN — tên file
// (uuid.ext) là phần duy nhất luôn giữ nguyên.

export interface MediaUsage {
  posts: { id: string; title: string; slug: string; status: string }[];
  sliders: { id: string; title: string }[];
  widgets: { id: string; title: string }[];
  settings: string[];
  users: { id: string; displayName: string }[];
  comments: number;
  profileMessages: number;
}

// Tên file ảnh bất kỳ xuất hiện trong văn bản (src="...", url(...), JSON...): cụm ký tự không chứa
// dấu phân cách đường dẫn/HTML kết thúc bằng đuôi ảnh.
const IMAGE_TOKEN_REGEX =
  /[^/\\"'\s()<>?#=,]+\.(?:webp|jpe?g|png|gif|avif|svg)/gi;

function likePattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export function extractImageTokens(text: string, into: Set<string>): void {
  for (const match of text.matchAll(IMAGE_TOKEN_REGEX)) {
    const token = match[0].toLowerCase();
    into.add(token);
    try {
      into.add(decodeURIComponent(token));
    } catch {
      // token có % lẻ không phải URL-encode — giữ bản gốc là đủ
    }
  }
}

@Injectable()
export class MediaUsageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mediaService: MediaService,
  ) {}

  async findUsage(path: string): Promise<MediaUsage & { used: boolean }> {
    const name = basename(path);
    const like = likePattern(name);
    const [posts, slides, widgets, settings, users, comments, profileMessages] =
      await Promise.all([
        this.prisma.post.findMany({
          where: {
            OR: [
              { contentHtml: { contains: name } },
              { thumbnailUrl: { contains: name } },
              { ogImageUrl: { contains: name } },
            ],
          },
          select: { id: true, title: true, slug: true, status: true },
          orderBy: { updatedAt: 'desc' },
          take: 50,
        }),
        this.prisma.sliderSlide.findMany({
          where: { imageUrl: { contains: name } },
          select: { slider: { select: { id: true, title: true } } },
        }),
        this.prisma.$queryRaw<{ id: string; title: string }[]>`
          SELECT id, title FROM widgets WHERE config::text LIKE ${like}`,
        this.prisma.$queryRaw<{ key: string }[]>`
          SELECT key FROM site_settings WHERE value::text LIKE ${like}`,
        this.prisma.user.findMany({
          where: { avatarUrl: { contains: name } },
          select: { id: true, displayName: true },
          take: 20,
        }),
        this.prisma.comment.count({ where: { content: { contains: name } } }),
        this.prisma.profileMessage.count({
          where: { content: { contains: name } },
        }),
      ]);

    const sliderMap = new Map(slides.map((s) => [s.slider.id, s.slider]));
    const usage: MediaUsage = {
      posts: posts.map((p) => ({ ...p, status: String(p.status) })),
      sliders: [...sliderMap.values()],
      widgets,
      settings: settings.map((s) => s.key),
      users,
      comments,
      profileMessages,
    };
    const used =
      usage.posts.length +
        usage.sliders.length +
        usage.widgets.length +
        usage.settings.length +
        usage.users.length +
        usage.comments +
        usage.profileMessages >
      0;
    return { ...usage, used };
  }

  // Tập tên file ảnh được tham chiếu ở BẤT KỲ đâu — đọc 1 lần mọi nguồn rồi so khớp trong bộ nhớ
  // (nhanh hơn hẳn chạy findUsage() cho từng ảnh khi thư viện có hàng nghìn ảnh).
  async referencedImageNames(): Promise<Set<string>> {
    const names = new Set<string>();
    const [posts, slides, widgets, settings, users, comments, profileMessages] =
      await Promise.all([
        this.prisma.post.findMany({
          select: { contentHtml: true, thumbnailUrl: true, ogImageUrl: true },
        }),
        this.prisma.sliderSlide.findMany({ select: { imageUrl: true } }),
        this.prisma.$queryRaw<{ text: string | null }[]>`
          SELECT config::text AS text FROM widgets`,
        this.prisma.$queryRaw<{ text: string | null }[]>`
          SELECT value::text AS text FROM site_settings`,
        this.prisma.user.findMany({
          where: { avatarUrl: { not: null } },
          select: { avatarUrl: true },
        }),
        this.prisma.comment.findMany({
          where: { content: { contains: '.' } },
          select: { content: true },
        }),
        this.prisma.profileMessage.findMany({ select: { content: true } }),
      ]);
    for (const p of posts) {
      extractImageTokens(
        `${p.contentHtml} ${p.thumbnailUrl ?? ''} ${p.ogImageUrl ?? ''}`,
        names,
      );
    }
    for (const s of slides) extractImageTokens(s.imageUrl, names);
    for (const row of [...widgets, ...settings]) {
      if (row.text) extractImageTokens(row.text, names);
    }
    for (const u of users) extractImageTokens(u.avatarUrl ?? '', names);
    for (const c of comments) extractImageTokens(c.content, names);
    for (const m of profileMessages) extractImageTokens(m.content, names);
    return names;
  }

  // Ảnh không còn nơi nào dùng VÀ cũ hơn olderThanDays ngày. Mốc thời gian bắt buộc: ảnh vừa tải lên
  // cho bài đang soạn chưa lưu (bản nháp chỉ nằm trong localStorage của người viết, xem
  // use-post-autosave.ts) chưa xuất hiện trong DB — không có mốc này là xoá mất ảnh của bài đang viết.
  async scanUnused(
    storageProviderId: string | undefined,
    olderThanDays: number,
  ): Promise<{ items: MediaFileEntry[]; totalBytes: number; scanned: number }> {
    const [entries, referenced] = await Promise.all([
      this.mediaService.allEntries(storageProviderId),
      this.referencedImageNames(),
    ]);
    const cutoff = Date.now() - olderThanDays * 24 * 60 * 60 * 1000;
    const items = entries
      .filter(
        (e) =>
          new Date(e.createdAt).getTime() < cutoff &&
          !referenced.has(basename(e.path).toLowerCase()),
      )
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      .map(({ month, ...entry }) => entry);
    return {
      items,
      totalBytes: items.reduce((sum, e) => sum + e.sizeBytes, 0),
      scanned: entries.length,
    };
  }

  // Xoá hàng loạt — KIỂM TRA LẠI từng ảnh ngay trước khi xoá (không tin danh sách client gửi lên: từ
  // lúc quét tới lúc bấm xoá có thể ai đó vừa chèn ảnh vào bài). Ảnh đang được dùng thì bỏ qua.
  async bulkDelete(
    paths: string[],
    storageProviderId: string | undefined,
  ): Promise<{ deleted: string[]; skippedInUse: string[]; failed: string[] }> {
    const referenced = await this.referencedImageNames();
    const deleted: string[] = [];
    const skippedInUse: string[] = [];
    const failed: string[] = [];
    for (const path of paths) {
      if (referenced.has(basename(path).toLowerCase())) {
        skippedInUse.push(path);
        continue;
      }
      try {
        await this.mediaService.remove(path, storageProviderId);
        deleted.push(path);
      } catch {
        failed.push(path);
      }
    }
    return { deleted, skippedInUse, failed };
  }
}
