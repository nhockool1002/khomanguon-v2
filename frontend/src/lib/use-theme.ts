"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_THEME, getTheme, subscribeTheme, type ThemeId } from "./theme";

export function useTheme(): ThemeId {
  return useSyncExternalStore(subscribeTheme, getTheme, () => DEFAULT_THEME);
}
