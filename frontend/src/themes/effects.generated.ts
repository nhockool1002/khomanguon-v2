// FILE TỰ SINH — không sửa tay. Chạy: node scripts/generate-themes.mjs
import type { ComponentType } from "react";
import christmas from "./christmas/effects";
import tet from "./tet/effects";

export const THEME_EFFECTS: Record<string, ComponentType> = {
  "christmas": christmas,
  "tet": tet,
};
