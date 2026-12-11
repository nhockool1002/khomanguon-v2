import { ListObjectsV2Command } from '@aws-sdk/client-s3';
import { R2ClientService } from './r2-client.service';
import type { PrismaService } from '../prisma/prisma.service';

// Giả lập bucket có `total` object, trả từng trang 1000 như ListObjectsV2 thật.
function fakeBucket(total: number, uploadPrefix = 'site') {
  const keys = Array.from(
    { length: total },
    (_, i) =>
      `${uploadPrefix}/posts/2026/01/01/${String(i).padStart(6, '0')}.webp`,
  );
  const calls: (string | undefined)[] = [];
  const send = jest.fn((command: ListObjectsV2Command) => {
    const token = command.input.ContinuationToken;
    calls.push(token);
    const start = token ? Number(token) : 0;
    const pageKeys = keys.slice(start, start + 1000);
    const next = start + 1000;
    return Promise.resolve({
      Contents: pageKeys.map((Key) => ({
        Key,
        Size: 10,
        LastModified: new Date(),
      })),
      IsTruncated: next < keys.length,
      NextContinuationToken: next < keys.length ? String(next) : undefined,
    });
  });
  return { send, calls };
}

function makeService(send: jest.Mock) {
  const prisma = {
    storageProvider: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'p1',
        type: 'R2',
        bucket: 'b',
        uploadPrefix: 'site',
      }),
    },
  } as unknown as PrismaService;
  const service = new R2ClientService(prisma);
  jest
    .spyOn(service as unknown as { buildClient: () => unknown }, 'buildClient')
    .mockReturnValue({ send });
  return service;
}

describe('R2ClientService.listObjects', () => {
  it('lặp ContinuationToken để lấy đủ hơn 1000 object', async () => {
    const { send, calls } = fakeBucket(2500);
    const objects = await makeService(send).listObjects('p1', 'posts/');
    expect(objects).toHaveLength(2500);
    expect(calls).toEqual([undefined, '1000', '2000']);
    // Đã bỏ uploadPrefix của provider khỏi key trả về.
    expect(objects[0].key).toBe('posts/2026/01/01/000000.webp');
  });

  it('chỉ gọi 1 lần khi bucket nhỏ', async () => {
    const { send } = fakeBucket(10);
    const objects = await makeService(send).listObjects('p1', 'posts/');
    expect(objects).toHaveLength(10);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
