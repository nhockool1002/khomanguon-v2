"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

const GAME_URL = "https://moto-brawl-hightway-chaos-dist.vercel.app";

export const MOTO_GAME_LABEL = "Moto 3D BRAWL";

// Modal nhúng game Moto 3D BRAWL — cùng pattern modal khác trong repo (feedback-modal.tsx):
// open/onClose điều khiển hiển thị, backdrop click + Escape để đóng. iframe chỉ được render khi
// open (return null khi đóng) nên đóng modal là game và âm thanh dừng hẳn, không chạy ngầm.
export function MotoGameModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    // Khoá cuộn trang nền khi đang chơi — phím mũi tên/space trong game không kéo trang phía sau.
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={MOTO_GAME_LABEL}
        // Rộng tối đa 1100px nhưng không vượt quá chiều cao màn hình (giữ 16:9 + chừa thanh tiêu đề).
        className="w-full max-w-[min(1100px,calc((100vh-90px)*16/9))] overflow-hidden rounded-lg bg-brand-dark shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 py-1.5 pl-4 pr-1.5">
          <h2 className="text-sm font-semibold text-white">🏍️ {MOTO_GAME_LABEL}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <X size={18} strokeWidth={2} aria-hidden />
          </button>
        </div>
        <iframe
          src={GAME_URL}
          title={MOTO_GAME_LABEL}
          allow="fullscreen; autoplay; gamepad"
          allowFullScreen
          className="block aspect-video w-full border-0 bg-black"
        />
      </div>
    </div>
  );
}
