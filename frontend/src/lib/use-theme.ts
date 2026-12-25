"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_THEME, getTheme, subscribeTheme, type ThemeId } from "./theme";

// Id các theme đang bật (chuỗi "a,b") — serverValue là giá trị lúc render trên server.
export function useEnabledThemes(serverValue: string[]): string[] {
  const server = serverValue.join(",");
  return useSyncExternalStore(
    subscribeTheme,
    () => document.documentElement.dataset.themes ?? server,
    () => server,
  ).split(",");
}

export function useTheme(): ThemeId {
  return useSyncExternalStore(subscribeTheme, getTheme, () => DEFAULT_THEME);
}
