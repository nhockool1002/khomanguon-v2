// Hợp đồng của thư mục theme — chạy: pnpm test
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { readThemes, render, THEMES_DIR } from "../scripts/generate-themes.mjs";
import { resolveThemes } from "../src/themes/resolve.ts";

const ROOT = path.join(import.meta.dirname, "..");
const read = (p) => readFileSync(p, "utf8");
const themes = readThemes();
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

// Tách selector của mọi rule, bỏ qua các bước bên trong @keyframes.
function selectors(css) {
  const out = [];
  const stack = [];
  let buf = "";
  for (const ch of stripComments(css)) {
    if (ch === "{") {
      const head = buf.trim();
      if (!head.startsWith("@") && !stack.some((s) => s.startsWith("@keyframes"))) out.push(head);
      stack.push(head);
      buf = "";
    } else if (ch === "}") {
      stack.pop();
      buf = "";
    } else if (ch === ";") buf = "";
    else buf += ch;
  }
  return out;
}

// Tách "a, b:is(c, d)" theo dấu phẩy ngoài ngoặc.
function splitList(selector) {
  const parts = [""];
  let depth = 0;
  for (const ch of selector) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) parts.push("");
    else parts[parts.length - 1] += ch;
  }
  return parts.map((p) => p.trim());
}

function checkCss(id) {
  const css = read(path.join(THEMES_DIR, id, "theme.css"));
  for (const selector of selectors(css).flatMap(splitList)) {
    assert.ok(selector.startsWith(`[data-theme="${id}"]`), `${id}: selector không khoanh vùng theme: ${selector}`);
  }
  for (const [, name] of stripComments(css).matchAll(/@keyframes\s+([\w-]+)/g)) {
    assert.ok(name.startsWith(`${id}-`), `${id}: keyframes "${name}" phải bắt đầu bằng "${id}-"`);
  }
  for (const [, url] of stripComments(css).matchAll(/url\("([^"]+)"\)/g)) {
    assert.ok(url.startsWith(`/themes/${id}/`), `${id}: ảnh phải nằm trong thư mục của theme: ${url}`);
    assert.ok(existsSync(path.join(ROOT, "public", url)), `${id}: thiếu file ${url}`);
  }
}

describe("thư mục theme", () => {
  it("có đủ các theme đang phát hành", () => {
    assert.deepEqual(themes.map((t) => t.id), ["christmas", "default", "tet"]);
  });

  for (const { id } of themes) {
    it(`${id}: CSS khoanh vùng đúng, ảnh tồn tại`, () => checkCss(id));
  }

  it("thư mục mẫu cũng đúng quy tắc và không bị đưa vào danh sách", () => {
    checkCss("_mau");
    assert.ok(!themes.some((t) => t.id === "_mau"));
  });

  it("file *.generated.ts khớp với thư mục hiện có", () => {
    for (const [name, content] of Object.entries(render(themes))) {
      assert.equal(read(path.join(THEMES_DIR, name)), content, `${name} cũ — chạy node scripts/generate-themes.mjs`);
    }
  });
});

describe("resolveThemes", () => {
  const all = [{ id: "christmas" }, { id: "default" }, { id: "tet" }];
  const ids = (r) => r.themes.map((t) => t.id);

  it("chỉ trả theme CMS đang bật, ưu tiên theme mặc định", () => {
    const r = resolveThemes(all, ["default", "christmas"], "christmas");
    assert.deepEqual(ids(r), ["christmas", "default"]);
    assert.equal(r.fallback, "christmas");
  });

  it("theme mặc định bị tắt thì lấy theme đầu tiên còn bật", () => {
    assert.equal(resolveThemes(all, ["tet"], "christmas").fallback, "tet");
  });

  it("chưa cấu hình hoặc chỉ còn id lạ thì bật hết", () => {
    for (const enabled of [undefined, [], ["da-xoa"]]) {
      assert.deepEqual(ids(resolveThemes(all, enabled, "christmas")), ["christmas", "default", "tet"]);
    }
  });
});

describe("mã nguồn chung không phụ thuộc theme cụ thể", () => {
  const files = readdirSync(path.join(ROOT, "src"), { recursive: true })
    .filter((f) => /\.tsx?$/.test(f) && !f.startsWith("themes"))
    .map((f) => [f, read(path.join(ROOT, "src", f))]);

  it("không viết cứng màu thương hiệu trong class", () => {
    const bad = files.filter(([, s]) => /-\[#(1d3557|16294a|2b3f5c|ff5da2|ffcf3f|16181d|5c6370)\]/i.test(s));
    assert.deepEqual(bad.map(([f]) => f), [], "dùng token brand-* thay cho mã màu");
  });

  it("không còn móc riêng cho một theme", () => {
    const bad = files.filter(([, s]) => /xmas-|theme === "(christmas|tet)"/.test(s));
    assert.deepEqual(bad.map(([f]) => f), []);
  });
});
