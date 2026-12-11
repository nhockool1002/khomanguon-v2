// Cấu hình Sentry dùng chung cho cả 3 runtime của Next.js (trình duyệt, Node server, Edge) — xem
// instrumentation.ts + instrumentation-client.ts. Chỉ bật khi có NEXT_PUBLIC_SENTRY_DSN (Vercel
// Environment Variables); local dev không đặt biến này nên không gửi gì ra ngoài.
//
// SDK v11 MẶC ĐỊNH thu cả body request, cookie, query string và thông tin user — tắt hết để không
// bao giờ gửi mật khẩu (form đăng nhập/đổi mật khẩu), token xác minh email/đặt lại mật khẩu (nằm
// trên query string) hay refresh token (cookie) lên Sentry.
import type { init } from "@sentry/nextjs";

export const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;

export const sentrySharedOptions: NonNullable<Parameters<typeof init>[0]> = {
  dsn: SENTRY_DSN,
  enabled: Boolean(SENTRY_DSN),
  environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
  // 0 = chỉ bắt lỗi, không lấy trace hiệu năng (tránh tốn quota gói miễn phí). Tăng qua env nếu cần.
  tracesSampleRate: Number(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE ?? 0),
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpBodies: [],
    urlQueryParams: false,
    httpHeaders: { deny: ["authorization", "cookie", "set-cookie", "x-api-key"] },
  },
};
