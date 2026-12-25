import { THEMES } from "@/themes/registry.generated";
import { resolveThemes as pickThemes } from "@/themes/resolve";

// Theme giao diện người xem tự chọn, lưu trong localStorage. Theme đang dùng nằm ở
// <html data-theme="..."> — CSS của từng theme bám theo thuộc tính này (xem app/theme-christmas.css).
// Danh sách theme sinh từ thư mục src/themes/ (xem themes/README.md).
export { THEMES };
export type ThemeId = string;

// Theme cho người chưa từng chọn (nếu CMS đang tắt theme này thì dùng theme đầu tiên còn bật).
export const DEFAULT_THEME: ThemeId = "christmas";

const STORAGE_KEY = "kmn-theme";
const CHANGE_EVENT = "kmn-theme-change";

// Danh sách theme người xem được chọn theo cấu hình CMS.
export function resolveThemes(enabled: readonly string[] | undefined) {
  return pickThemes(THEMES, enabled, DEFAULT_THEME);
}

// Chạy đồng bộ trong <head> trước lần vẽ đầu tiên để không nháy theme (xem layout.tsx).
export function themeInitScript(enabledIds: ThemeId[]) {
  return `(function(){try{var t=localStorage.getItem("${STORAGE_KEY}");if(${JSON.stringify(
    enabledIds,
  )}.indexOf(t)>-1)document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
}

// Theme đang bật được layout.tsx ghi vào <html data-themes="a,b">.
function toThemeId(value: string | null | undefined): ThemeId {
  const { themes, fallback } = resolveThemes(document.documentElement.dataset.themes?.split(","));
  return themes.find((t) => t.id === value)?.id ?? fallback;
}

export function getTheme(): ThemeId {
  return toThemeId(document.documentElement.dataset.theme);
}

export function setTheme(theme: ThemeId) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Trình duyệt chặn localStorage — vẫn đổi được theme cho lần xem này.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

// Trang 404 (notFound) được React dựng lại cả <html> ở phía trình duyệt, ghi đè data-theme mà
// script trong <head> đã đặt — áp lại lựa chọn đã lưu sau khi mount.
export function restoreTheme() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return;
    const theme = toThemeId(stored);
    if (document.documentElement.dataset.theme === theme) return;
    document.documentElement.dataset.theme = theme;
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Trình duyệt chặn localStorage — giữ theme mặc định.
  }
}

// Danh sách theme đang bật lấy trực tiếp từ API (HTML có thể là bản cache cũ, và tab đang mở không
// tự tải lại layout sau khi Admin đổi cài đặt).
export function applyEnabledThemes(enabled: readonly string[]) {
  const root = document.documentElement;
  root.dataset.themes = resolveThemes(enabled)
    .themes.map((t) => t.id)
    .join(",");
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Trình duyệt chặn localStorage — dựa theo theme đang hiển thị.
  }
  root.dataset.theme = toThemeId(stored ?? root.dataset.theme);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeTheme(onChange: () => void) {
  // Đổi theme ở tab khác thì tab này đổi theo.
  function onStorage(e: StorageEvent) {
    if (e.key !== STORAGE_KEY) return;
    document.documentElement.dataset.theme = toThemeId(e.newValue);
    onChange();
  }
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}
