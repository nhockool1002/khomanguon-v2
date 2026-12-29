import { timingSafeEqual } from 'crypto';
import { isIP } from 'net';
import type { NextFunction, Request, Response } from 'express';

// Frontend chuyển tiếp /auth/* qua chính domain của nó (để cookie không bị coi là bên thứ ba), nên
// req.ip lúc này là IP của Vercel. Proxy gửi kèm IP thật của người xem; chỉ tin khi đúng bí mật
// chung AUTH_PROXY_SECRET — không thì ai cũng tự khai IP để né giới hạn đăng nhập được.
export function proxyClientIp(secret: string | undefined) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const given = req.headers['x-proxy-secret'];
    const ip = req.headers['x-proxy-client-ip'];
    if (
      secret &&
      typeof given === 'string' &&
      typeof ip === 'string' &&
      isIP(ip) &&
      Buffer.byteLength(given) === Buffer.byteLength(secret) &&
      timingSafeEqual(Buffer.from(given), Buffer.from(secret))
    ) {
      Object.defineProperty(req, 'ip', { value: ip, configurable: true });
    }
    next();
  };
}
