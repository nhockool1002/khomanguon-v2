"use client";

import { THEME_EFFECTS } from "@/themes/effects.generated";
import { useTheme } from "@/lib/use-theme";

export function ThemeEffects() {
  const theme = useTheme();
  const Effect = THEME_EFFECTS[theme];
  return Effect ? <Effect /> : null;
}
