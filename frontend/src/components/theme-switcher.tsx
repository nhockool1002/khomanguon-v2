"use client";

import { useEnabledThemes, useTheme } from "@/lib/use-theme";
import { resolveThemes, setTheme, type ThemeId } from "@/lib/theme";

export function ThemeSwitcher({
  className = "",
  enabledThemes,
}: {
  className?: string;
  enabledThemes: string[];
}) {
  const theme = useTheme();
  const { themes } = resolveThemes(useEnabledThemes(enabledThemes));
  // Chỉ còn 1 theme thì không có gì để chọn — giữ khoảng trống để header không bị xô lệch.
  if (themes.length < 2) return <span className={className} />;
  return (
    <select
      value={theme}
      onChange={(e) => setTheme(e.target.value as ThemeId)}
      aria-label="Chọn giao diện"
      title="Chọn giao diện"
      className={`cursor-pointer rounded-md border border-white/15 bg-white/10 px-2 py-1 text-xs text-zinc-100 outline-none hover:bg-white/20 focus:border-white/40 ${className}`}
    >
      {themes.map((t) => (
        <option key={t.id} value={t.id} className="text-zinc-900">
          {t.label}
        </option>
      ))}
    </select>
  );
}
