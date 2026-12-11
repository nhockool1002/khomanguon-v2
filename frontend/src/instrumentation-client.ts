import * as Sentry from "@sentry/nextjs";
import { sentrySharedOptions } from "./sentry.shared";

// Chạy trên trình duyệt trước khi React hydrate (instrumentation-client.md trong docs Next.js).
// Không bật Session Replay — ghi lại màn hình người dùng (form đăng nhập, ví $P...) là quá mức cần
// thiết cho mục tiêu "biết khi nào có lỗi".
Sentry.init(sentrySharedOptions);

// Gắn điều hướng App Router vào trace (chỉ có tác dụng khi tracesSampleRate > 0).
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
