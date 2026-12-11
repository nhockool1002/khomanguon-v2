import { MediaUsageService, extractImageTokens } from './media-usage.service';
import type { MediaService, MediaEntryInternal } from './media.service';
import type { PrismaService } from '../prisma/prisma.service';

const USED = '11111111-1111-4111-8111-111111111111.webp';
const AVATAR = '22222222-2222-4222-8222-222222222222.webp';
const SETTING = '33333333-3333-4333-8333-333333333333.png';
const UNUSED = '44444444-4444-4444-8444-444444444444.webp';
const NEW_UNUSED = '55555555-5555-4555-8555-555555555555.webp';

const OLD = new Date(Date.now() - 30 * 86_400_000).toISOString();
const NOW = new Date().toISOString();

function entry(name: string, createdAt: string): MediaEntryInternal {
  return {
    path: `posts/2026/01/01/${name}`,
    url: `/uploads/posts/2026/01/01/${name}`,
    fileName: name,
    sizeBytes: 100,
    mimeType: 'image/webp',
    createdAt,
    uploadedBy: null,
    month: '2026-01',
  };
}

function makeService() {
  const prisma = {
    post: {
      findMany: jest.fn().mockResolvedValue([
        {
          contentHtml: `<p><img src="https://api.example.com/uploads/posts/2026/01/01/${USED}?v=2"></p>`,
          thumbnailUrl: null,
          ogImageUrl: null,
        },
      ]),
    },
    sliderSlide: { findMany: jest.fn().mockResolvedValue([]) },
    user: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { avatarUrl: `/uploads/posts/2025/12/01/${AVATAR}` },
        ]),
    },
    comment: { findMany: jest.fn().mockResolvedValue([]) },
    profileMessage: { findMany: jest.fn().mockResolvedValue([]) },
    // widgets, rồi site_settings (thứ tự gọi trong referencedImageNames)
    $queryRaw: jest
      .fn()
      .mockResolvedValueOnce([{ text: null }])
      .mockResolvedValueOnce([
        { text: JSON.stringify({ logoUrl: `https://cdn.x/posts/${SETTING}` }) },
      ]),
  } as unknown as PrismaService;
  const remove = jest.fn().mockResolvedValue(undefined);
  const mediaService = {
    allEntries: jest
      .fn()
      .mockResolvedValue([
        entry(USED, OLD),
        entry(AVATAR, OLD),
        entry(SETTING, OLD),
        entry(UNUSED, OLD),
        entry(NEW_UNUSED, NOW),
      ]),
    remove,
  } as unknown as MediaService;
  return { service: new MediaUsageService(prisma, mediaService), remove };
}

describe('extractImageTokens', () => {
  it('lấy tên file ảnh từ URL tuyệt đối/tương đối/JSON/query string', () => {
    const set = new Set<string>();
    extractImageTokens(
      `<img src="/uploads/a/B.WEBP"> url(https://x.y/c.png?x=1) {"u":"d%20e.jpg"}`,
      set,
    );
    expect(set.has('b.webp')).toBe(true);
    expect(set.has('c.png')).toBe(true);
    expect(set.has('d e.jpg')).toBe(true);
  });
});

describe('MediaUsageService.scanUnused', () => {
  it('chỉ trả ảnh không ai dùng VÀ đủ cũ (giữ avatar, ảnh trong cài đặt, ảnh mới tải)', async () => {
    const { service } = makeService();
    const result = await service.scanUnused(undefined, 7);
    expect(result.items.map((i) => i.fileName)).toEqual([UNUSED]);
    expect(result.scanned).toBe(5);
    expect(result.totalBytes).toBe(100);
  });
});

describe('MediaUsageService.bulkDelete', () => {
  it('kiểm tra lại trước khi xoá, bỏ qua ảnh đang dùng', async () => {
    const { service, remove } = makeService();
    const result = await service.bulkDelete(
      [`posts/2026/01/01/${USED}`, `posts/2026/01/01/${UNUSED}`],
      undefined,
    );
    expect(result.deleted).toEqual([`posts/2026/01/01/${UNUSED}`]);
    expect(result.skippedInUse).toEqual([`posts/2026/01/01/${USED}`]);
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
