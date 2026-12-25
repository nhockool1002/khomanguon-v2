import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateGeneralSettingsDto } from './update-general-settings.dto';

const errorsFor = async (enabledThemes: unknown) =>
  (await validate(plainToInstance(UpdateGeneralSettingsDto, { enabledThemes })))
    .length;

describe('UpdateGeneralSettingsDto.enabledThemes', () => {
  it('nhận id theme bất kỳ đúng dạng, kể cả theme thêm sau này', async () => {
    expect(await errorsFor(['christmas', 'tet', 'trung-thu-2027'])).toBe(0);
  });

  it.each([[[]], ['tet'], [['Tet']], [['a b']], [['<script>']], [[1]]])(
    'từ chối %j',
    async (value) => {
      expect(await errorsFor(value)).toBeGreaterThan(0);
    },
  );
});
