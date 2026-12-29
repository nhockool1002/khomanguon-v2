import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  // Trình duyệt chỉ cần biết có bật chuyển tiếp /auth hay không (xem src/proxy.ts) — không lộ bí mật.
  env: { NEXT_PUBLIC_AUTH_SAME_ORIGIN: process.env.AUTH_PROXY_SECRET ? "1" : "" },
};

// Sentry: bắt lỗi frontend (xem src/instrumentation*.ts). Upload source map chỉ chạy khi có
// SENTRY_AUTH_TOKEN + SENTRY_ORG + SENTRY_PROJECT (đặt trên Vercel, KHÔNG có tiền tố NEXT_PUBLIC_) —
// thiếu thì build vẫn chạy bình thường, chỉ là stack trace trên Sentry sẽ là code đã minify.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  // Gửi sự kiện qua chính domain frontend (/monitoring) thay vì gọi thẳng sentry.io — trình chặn
  // quảng cáo thường chặn domain sentry.io, mất luôn báo lỗi của đúng nhóm người dùng hay gặp lỗi lạ.
  tunnelRoute: "/monitoring",
  // Không để source map công khai trên Vercel sau khi đã upload lên Sentry.
  sourcemaps: { deleteSourcemapsAfterUpload: true },
});
