import { CloudFilesService } from './cloud-files.service';
import { PrismaService } from '../prisma/prisma.service';
import { R2ClientService } from '../storage/r2-client.service';

describe('CloudFilesService — thư mục khi upload', () => {
  const r2 = {
    folderExists: jest.fn(),
    getPresignedUploadUrl: jest.fn().mockResolvedValue('https://signed/put'),
  };
  const service = new CloudFilesService(
    {} as PrismaService,
    r2 as unknown as R2ClientService,
  );

  async function keyFor(folder: string | undefined, exists: boolean) {
    r2.folderExists.mockResolvedValue(exists);
    const { key } = await service.presignUpload('sp-1', 'a.zip', folder);
    return key;
  }

  it('thư mục đã có -> giữ nguyên tên', async () => {
    expect(await keyFor('Game Cũ/2020', true)).toBe('Game Cũ/2020/a.zip');
  });

  it('thư mục mới -> sanitize', async () => {
    expect(await keyFor('Game Mới', false)).toBe('Game-Moi/a.zip');
  });

  it('để trống -> gốc bucket', async () => {
    expect(await keyFor(undefined, false)).toBe('a.zip');
  });
});
