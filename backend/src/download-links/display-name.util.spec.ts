import { downloadDisplayName } from './display-name.util';

describe('downloadDisplayName', () => {
  const objectKey = 'HKGHClient/RXJH_Client_V24000.exe';

  it('có Tên hiển thị -> dùng tên đó', () => {
    expect(
      downloadDisplayName({ label: 'Client HKGH V24 (Tiếng Anh)', objectKey }),
    ).toBe('Client HKGH V24 (Tiếng Anh)');
  });

  it('để trống (label = objectKey hoặc rỗng) -> chỉ hiện tên file', () => {
    expect(downloadDisplayName({ label: objectKey, objectKey })).toBe(
      'RXJH_Client_V24000.exe',
    );
    expect(downloadDisplayName({ label: '  ', objectKey })).toBe(
      'RXJH_Client_V24000.exe',
    );
  });
});
