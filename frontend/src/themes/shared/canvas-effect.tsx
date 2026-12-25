"use client";

import { useEffect, useRef } from "react";

// Hiệu ứng vẽ trên canvas phủ màn hình, không chặn click. start() trả về hàm dừng. Tắt khi người
// dùng bật "giảm chuyển động" trong hệ điều hành.
export function CanvasEffect({ start }: { start: (canvas: HTMLCanvasElement) => () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    return start(ref.current);
  }, [start]);

  return (
    <canvas ref={ref} aria-hidden className="theme-effect pointer-events-none fixed inset-0 z-[60] h-full w-full" />
  );
}
