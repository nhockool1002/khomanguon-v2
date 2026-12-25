// Theme giao diện người xem tự chọn, lưu trong localStorage. Theme đang dùng nằm ở
// <html data-theme="..."> — CSS của từng theme bám theo thuộc tính này (xem app/theme-christmas.css).
export const THEMES = [
  { id: "christmas", label: "🎄 Giáng Sinh" },
  { id: "default", label: "☀️ Mặc định" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

// Theme cho người chưa từng chọn (nếu CMS đang tắt theme này thì dùng theme đầu tiên còn bật).
export const DEFAULT_THEME: ThemeId = "christmas";

const STORAGE_KEY = "kmn-theme";
const CHANGE_EVENT = "kmn-theme-change";

// Danh sách theme CMS đang bật (bỏ id lạ; trống thì coi như bật hết).
export function resolveThemes(enabled: readonly string[] | undefined) {
  const list = THEMES.filter((t) => enabled?.includes(t.id));
  const themes = list.length > 0 ? list : [...THEMES];
  const fallback: ThemeId = themes.some((t) => t.id === DEFAULT_THEME)
    ? DEFAULT_THEME
    : themes[0].id;
  return { themes, fallback };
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
