"use client";

import { useTheme } from "@/lib/use-theme";
import { setTheme, THEMES, type ThemeId } from "@/lib/theme";

export function ThemeSwitcher({ className = "" }: { className?: string }) {
  const theme = useTheme();
  return (
    <select
      value={theme}
      onChange={(e) => setTheme(e.target.value as ThemeId)}
      aria-label="Chọn giao diện"
      title="Chọn giao diện"
      className={`cursor-pointer rounded-md border border-white/15 bg-white/10 px-2 py-1 text-xs text-zinc-100 outline-none hover:bg-white/20 focus:border-white/40 ${className}`}
    >
      {THEMES.map((t) => (
        <option key={t.id} value={t.id} className="text-zinc-900">
          {t.label}
        </option>
      ))}
    </select>
  );
}
