"use client";

import { useEffect, useRef } from "react";
import { startSnow } from "@/lib/snow";
import { useTheme } from "@/lib/use-theme";

export function Snowfall() {
  const theme = useTheme();
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (theme !== "christmas" || !ref.current) return;
    // Người bật "giảm chuyển động" trong hệ điều hành thì không thả tuyết.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    return startSnow(ref.current);
  }, [theme]);

  if (theme !== "christmas") return null;
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-[60] h-full w-full" />;
}
