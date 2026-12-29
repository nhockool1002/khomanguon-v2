import type { Request, Response } from 'express';
import { proxyClientIp } from './proxy-client-ip';

function run(secret: string | undefined, headers: Record<string, string>) {
  const req = { headers, ip: '10.0.0.1' } as unknown as Request;
  const next = jest.fn();
  proxyClientIp(secret)(req, {} as Response, next);
  expect(next).toHaveBeenCalled();
  return req.ip;
}

describe('proxyClientIp', () => {
  const headers = { 'x-proxy-secret': 's3cret', 'x-proxy-client-ip': '1.2.3.4' };

  it('dùng IP người xem khi đúng bí mật', () => {
    expect(run('s3cret', headers)).toBe('1.2.3.4');
  });

  it('bỏ qua khi sai bí mật, chưa đặt bí mật, hoặc IP không hợp lệ', () => {
    expect(run('khac12', headers)).toBe('10.0.0.1');
    expect(run('dai-hon-nhieu', headers)).toBe('10.0.0.1');
    expect(run(undefined, headers)).toBe('10.0.0.1');
    expect(run('s3cret', { ...headers, 'x-proxy-client-ip': 'abc' })).toBe('10.0.0.1');
  });
});
