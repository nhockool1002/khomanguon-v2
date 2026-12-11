import * as Sentry from '@sentry/nestjs';

// Khởi tạo Sentry — PHẢI được import ĐẦU TIÊN trong main.ts (trước NestFactory/AppModule) để SDK kịp
// gắn instrumentation vào http/express/prisma trước khi các module đó được nạp.
//
// Chỉ bật khi có SENTRY_DSN: local dev/test/CI không đặt biến này nên không gửi gì ra ngoài.
// Không gửi dữ liệu nhạy cảm: SDK v11 MẶC ĐỊNH thu cả body request/response (vd mật khẩu trong POST
// /auth/login, nội dung ví $P...), cookie (refresh token), query string (token xác minh email/đặt lại
// mật khẩu) và thông tin user — tắt hết qua dataCollection, chỉ giữ header không nhạy cảm. beforeSend
// xoá thêm Authorization/Cookie lần nữa phòng khi integration nào đó vẫn gắn vào.
const dsn = process.env.SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment:
      process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
    release: process.env.SENTRY_RELEASE || undefined,
    // Mặc định KHÔNG lấy trace hiệu năng (0) — chỉ bắt lỗi. Bật dần (vd 0.1) qua env nếu cần, tránh
    // đốt quota gói miễn phí của Sentry.
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0),
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpBodies: [],
      urlQueryParams: false,
      httpHeaders: {
        deny: ['authorization', 'cookie', 'set-cookie', 'x-api-key'],
      },
    },
    beforeSend(event) {
      const headers = event.request?.headers;
      if (headers) {
        for (const key of Object.keys(headers)) {
          if (
            ['authorization', 'cookie', 'set-cookie'].includes(
              key.toLowerCase(),
            )
          ) {
            delete headers[key];
          }
        }
      }
      if (event.request) delete event.request.cookies;
      return event;
    },
  });
}
