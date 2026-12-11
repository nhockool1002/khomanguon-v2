"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

// Lỗi render lọt lên tận root layout (không error.tsx nào bắt) — gửi lên Sentry, hiện trang báo lỗi
// tối giản. global-error thay thế cả root layout nên phải tự có <html>/<body>.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="vi">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "4rem 1rem", textAlign: "center" }}>
        <h1 style={{ fontSize: "1.25rem", fontWeight: 600 }}>Đã có lỗi xảy ra</h1>
        <p style={{ color: "#71717a", fontSize: "0.875rem" }}>
          Lỗi đã được ghi nhận tự động. Bạn thử tải lại trang nhé.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          style={{ marginTop: "1rem", padding: "0.5rem 1rem", borderRadius: 6, background: "#1d3557", color: "#fff", border: 0, cursor: "pointer" }}
        >
          Thử lại
        </button>
      </body>
    </html>
  );
}
