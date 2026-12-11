import * as Sentry from "@sentry/nextjs";
import { sentrySharedOptions } from "./sentry.shared";

// Next.js gọi register() đúng 1 lần khi server khởi động (cả Node lẫn Edge runtime) — xem
// node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation.md.
export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" || process.env.NEXT_RUNTIME === "edge") {
    Sentry.init(sentrySharedOptions);
  }
}

// Bắt lỗi server (Server Components, Route Handlers, Server Actions, proxy) — hook chính thức của
// Next.js, Sentry cung cấp sẵn hàm xử lý.
export const onRequestError = Sentry.captureRequestError;
