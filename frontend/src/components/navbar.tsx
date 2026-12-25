"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Bookmark, LogOut, Menu, MessageSquareText, Wallet as WalletIcon, X } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import type { MenuItem } from "@/lib/types";
import { LogoMark } from "./logo-mark";
import { ThemeSwitcher } from "./theme-switcher";
import { NotificationBell } from "./notification-bell";
import { FeedbackModal } from "./feedback-modal";
import { MOTO_GAME_LABEL, MotoGameModal } from "./moto-game-modal";

// Mobile = màn hình hẹp hoặc thiết bị cảm ứng: không hiện modal game lẫn nút trên thanh menu.
const MOBILE_QUERY = "(max-width: 767px), (pointer: coarse)";

function subscribeMobile(onChange: () => void) {
  const mq = window.matchMedia(MOBILE_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

export function Navbar({
  menus = [],
  enabledThemes,
}: {
  menus?: MenuItem[];
  enabledThemes: string[];
}) {
  // Chỉ hiển thị mục gốc, công khai (roleSlugs rỗng) — lọc theo vai trò user cụ thể
  // cần AuthUser có roles (chưa có ở context hiện tại), để dành bản sau.
  const publicRootMenus = menus
    .filter((m) => !m.parentId && m.roleSlugs.length === 0)
    .sort((a, b) => a.order - b.order);
  const { user, loading, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  // Cụm hành động (chuông/Nạp $P/tên/đăng xuất) không đủ chỗ dưới ~640px — ẩn hẳn sau sm:flex,
  // gộp vào 1 panel dọc mở/đóng bằng nút hamburger thay vì để tràn/vỡ layout.
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // Nút Feedback hoạt động cả khi chưa đăng nhập/đang loading — đặt ngoài mọi nhánh loading/user ở
  // dưới, không phụ thuộc trạng thái auth.
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  // Modal game Moto 3D BRAWL: tự mở 1 lần khi người xem vào thẳng trang chủ (giá trị khởi tạo —
  // Navbar không unmount khi chuyển trang nên quay lại "/" bằng điều hướng nội bộ không mở lại),
  // và mở lại bất cứ lúc nào bằng nút đứng đầu thanh menu.
  const pathname = usePathname();
  const [motoOpen, setMotoOpen] = useState(() => pathname === "/");
  // Snapshot phía server = true (coi như mobile): HTML render sẵn không chứa nút/iframe game, chỉ
  // desktop mới thêm vào sau khi hydrate — mobile không bao giờ tải game dù chỉ trong chốc lát.
  const isMobile = useSyncExternalStore(
    subscribeMobile,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => true,
  );

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
      setMobileMenuOpen(false);
    }
  }

  return (
    <>
      <header className="site-header bg-[#16181d] text-white">
        <div className="flex items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" className="site-brand flex items-center gap-2" onClick={() => setMobileMenuOpen(false)}>
            <LogoMark size={30} />
            <span className="font-mono text-sm font-semibold tracking-tight">
              khomanguon
            </span>
          </Link>

          <ThemeSwitcher className="ml-auto mr-2 sm:mr-3" enabledThemes={enabledThemes} />

          <nav className="hidden items-center gap-3 sm:flex">
            <button
              type="button"
              onClick={() => setFeedbackOpen(true)}
              title="Gửi góp ý"
              aria-label="Gửi góp ý"
              className="flex items-center rounded-md px-2.5 py-1.5 text-zinc-300 hover:bg-white/10"
            >
              <MessageSquareText className="xmas-icon xmas-icon-mail" size={18} strokeWidth={1.75} aria-hidden />
            </button>
            {loading ? null : user ? (
              <>
                <NotificationBell enabled={!!user} />
                <Link
                  href="/bai-viet-da-luu"
                  title="Bài viết đã lưu"
                  aria-label="Bài viết đã lưu"
                  className="flex items-center rounded-md px-2.5 py-1.5 text-zinc-300 hover:bg-white/10"
                >
                  <Bookmark className="xmas-icon xmas-icon-star" size={18} strokeWidth={1.75} aria-hidden />
                </Link>
                <Link
                  href="/tai-khoan/vi"
                  className="xmas-topup flex items-center gap-1.5 rounded-md bg-gradient-to-r from-[#ff5da2] to-[#ffcf3f] px-3 py-1.5 text-sm font-semibold text-[#1d3557] hover:opacity-90"
                >
                  <WalletIcon className="xmas-icon xmas-icon-gift" size={16} strokeWidth={1.75} aria-hidden />
                  Nạp $P
                </Link>
                <Link
                  href="/tai-khoan"
                  className="flex items-center gap-2 rounded-full px-3 py-1.5 text-sm text-zinc-200 hover:bg-white/10"
                >
                  <span className="xmas-hat flex h-6 w-6 items-center justify-center rounded-full bg-[#2b3f5c] font-mono text-xs uppercase">
                    {user.displayName.charAt(0)}
                  </span>
                  {user.displayName}
                </Link>
                <button
                  onClick={handleLogout}
                  disabled={loggingOut}
                  title="Đăng xuất"
                  aria-label="Đăng xuất"
                  className="flex items-center rounded-md px-2.5 py-1.5 text-zinc-300 hover:bg-white/10 disabled:opacity-50"
                >
                  <LogOut className="xmas-icon xmas-icon-door" size={18} strokeWidth={1.75} aria-hidden />
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/dang-nhap"
                  className="rounded-md px-3 py-1.5 text-sm text-zinc-200 hover:bg-white/10"
                >
                  Đăng nhập
                </Link>
                <Link
                  href="/dang-ky"
                  className="rounded-md bg-white/10 px-3 py-1.5 text-sm font-medium hover:bg-white/20"
                >
                  Đăng ký
                </Link>
              </>
            )}
          </nav>

          {!loading && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Đóng menu" : "Mở menu"}
              aria-expanded={mobileMenuOpen}
              className="flex items-center rounded-md p-2 text-zinc-200 hover:bg-white/10 sm:hidden"
            >
              {mobileMenuOpen ? (
                <X size={20} strokeWidth={1.75} aria-hidden />
              ) : (
                <Menu size={20} strokeWidth={1.75} aria-hidden />
              )}
            </button>
          )}
        </div>

        {mobileMenuOpen && !loading && (
          <div className="flex flex-col gap-2 border-t border-white/10 px-4 py-3 sm:hidden">
            <button
              type="button"
              onClick={() => {
                setFeedbackOpen(true);
                setMobileMenuOpen(false);
              }}
              className="flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm text-zinc-300 hover:bg-white/10"
            >
              <MessageSquareText className="xmas-icon xmas-icon-mail" size={18} strokeWidth={1.75} aria-hidden />
              Gửi góp ý
            </button>
            {user ? (
              <>
                <div className="flex items-center justify-between">
                  <Link
                    href="/tai-khoan"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2 rounded-full px-3 py-1.5 text-sm text-zinc-200 hover:bg-white/10"
                  >
                    <span className="xmas-hat flex h-6 w-6 items-center justify-center rounded-full bg-[#2b3f5c] font-mono text-xs uppercase">
                      {user.displayName.charAt(0)}
                    </span>
                    {user.displayName}
                  </Link>
                  <NotificationBell enabled={!!user} />
                </div>
                <Link
                  href="/bai-viet-da-luu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm text-zinc-300 hover:bg-white/10"
                >
                  <Bookmark className="xmas-icon xmas-icon-star" size={16} strokeWidth={1.75} aria-hidden />
                  Bài viết đã lưu
                </Link>
                <Link
                  href="/tai-khoan/vi"
                  onClick={() => setMobileMenuOpen(false)}
                  className="xmas-topup flex items-center justify-center gap-1.5 rounded-md bg-gradient-to-r from-[#ff5da2] to-[#ffcf3f] px-3 py-2 text-sm font-semibold text-[#1d3557] hover:opacity-90"
                >
                  <WalletIcon className="xmas-icon xmas-icon-gift" size={16} strokeWidth={1.75} aria-hidden />
                  Nạp $P
                </Link>
                <button
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm text-zinc-300 hover:bg-white/10 disabled:opacity-50"
                >
                  <LogOut className="xmas-icon xmas-icon-door" size={18} strokeWidth={1.75} aria-hidden />
                  Đăng xuất
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/dang-nhap"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-md px-3 py-2 text-center text-sm text-zinc-200 hover:bg-white/10"
                >
                  Đăng nhập
                </Link>
                <Link
                  href="/dang-ky"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-md bg-white/10 px-3 py-2 text-center text-sm font-medium hover:bg-white/20"
                >
                  Đăng ký
                </Link>
              </>
            )}
          </div>
        )}

        {(publicRootMenus.length > 0 || !isMobile) && (
          <div className="flex items-center gap-1 overflow-x-auto border-t border-white/10 px-6 py-2">
            {!isMobile && (
              <button
                type="button"
                onClick={() => setMotoOpen(true)}
                aria-haspopup="dialog"
                className="mr-1 whitespace-nowrap rounded-md bg-gradient-to-r from-[#ff5da2] to-[#ffcf3f] px-2.5 py-1 text-xs font-semibold text-[#1d3557] hover:opacity-90"
              >
                🏍️ {MOTO_GAME_LABEL}
              </button>
            )}
            {publicRootMenus.map((m) => (
              <Link
                key={m.id}
                href={m.url}
                target={m.openInNewTab ? "_blank" : undefined}
                rel={m.openInNewTab ? "noopener noreferrer" : undefined}
                className="whitespace-nowrap rounded-md px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"
              >
                {m.icon && <span aria-hidden>{m.icon} </span>}
                {m.label}
              </Link>
            ))}
          </div>
        )}
        {/* Chuông lắc + ông già Noel treo dưới dây đèn — chỉ hiện ở theme Giáng Sinh. */}
        <div className="xmas-decor xmas-header-decor" aria-hidden>
          <span className="xmas-bell" />
          <span className="xmas-bell" />
          <span className="xmas-santa" />
          <span className="xmas-bell" />
          <span className="xmas-bell" />
        </div>
      </header>
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
      <MotoGameModal open={motoOpen && !isMobile} onClose={() => setMotoOpen(false)} />
    </>
  );
}
