// Quét src/themes/<id>/theme.json và sinh danh sách theme. Chạy tự động trước dev/build.
// Thư mục bắt đầu bằng "_" (mẫu) hoặc không có theme.json (shared) được bỏ qua.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const THEMES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "themes");
const HEADER = "// FILE TỰ SINH — không sửa tay. Chạy: node scripts/generate-themes.mjs\n";

export function readThemes(dir = THEMES_DIR) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith("_"))
    .filter((e) => existsSync(path.join(dir, e.name, "theme.json")))
    .map((e) => {
      const meta = JSON.parse(readFileSync(path.join(dir, e.name, "theme.json"), "utf8"));
      if (meta.id !== e.name || !/^[a-z][a-z0-9-]*$/.test(e.name)) {
        throw new Error(`themes/${e.name}: "id" phải trùng tên thư mục, chỉ gồm a-z, 0-9, dấu -`);
      }
      if (!meta.name || !meta.icon) throw new Error(`themes/${e.name}: thiếu "name" hoặc "icon"`);
      return { ...meta, order: meta.order ?? 99, hasEffects: existsSync(path.join(dir, e.name, "effects.tsx")) };
    })
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

const camel = (id) => id.replace(/-(\w)/g, (_, c) => c.toUpperCase());

export function render(themes) {
  const list = themes
    .map((t) => `  { id: ${JSON.stringify(t.id)}, label: ${JSON.stringify(`${t.icon} ${t.name}`)} },`)
    .join("\n");
  const effects = themes.filter((t) => t.hasEffects);
  return {
    "registry.generated.ts": `${HEADER}export const THEMES = [\n${list}\n] as const;\n`,
    "styles.generated.ts": `${HEADER}${themes.map((t) => `import "./${t.id}/theme.css";`).join("\n")}\n`,
    "effects.generated.ts": `${HEADER}import type { ComponentType } from "react";\n${effects
      .map((t) => `import ${camel(t.id)} from "./${t.id}/effects";`)
      .join("\n")}\n\nexport const THEME_EFFECTS: Record<string, ComponentType> = {\n${effects
      .map((t) => `  ${JSON.stringify(t.id)}: ${camel(t.id)},`)
      .join("\n")}\n};\n`,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const [name, content] of Object.entries(render(readThemes()))) {
    writeFileSync(path.join(THEMES_DIR, name), content);
  }
}
