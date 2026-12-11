"use client";

import { useEffect, useRef, useState } from "react";
import { type Editor, useEditorState } from "@tiptap/react";

// Bảng màu chọn nhanh cho trình soạn bài viết (rich-text-editor.tsx) — thay cho <input type="color">
// ẩn đè lên nút trước đây. Lý do bỏ cách cũ (bấm chọn màu nhưng chữ không đổi màu):
//  - Bảng màu native (trên macOS Chrome là NSColorPanel, 1 cửa sổ riêng) lấy mất focus của cửa sổ
//    trình duyệt — editor bị blur giữa chừng nên vùng chọn có thể bị mất/lệch trước khi màu được áp.
//  - Màu nền dùng toggleHighlight(): mỗi sự kiện "input" lại bật/tắt mark — chọn trùng màu đang có thì
//    màu bị GỠ thay vì áp.
// Ô màu ở đây là <button> chặn mousedown (giống ToolbarButton) nên editor không bao giờ mất focus/vùng
// chọn. Ô "Màu khác" (vẫn là picker native) tự lưu vùng chọn lúc mở và khôi phục trước khi áp màu.

const TEXT_COLORS = [
  "#000000",
  "#495057",
  "#868e96",
  "#e03131",
  "#f76707",
  "#f59f00",
  "#2f9e44",
  "#0c8599",
  "#1971c2",
  "#1d3557",
  "#7048e8",
  "#c2255c",
];

const BACKGROUND_COLORS = [
  "#fff3bf",
  "#ffe066",
  "#ffd8a8",
  "#ffc9c9",
  "#fcc2d7",
  "#e5dbff",
  "#d0ebff",
  "#c5f6fa",
  "#d3f9d8",
  "#e9ecef",
  "#1d3557",
  "#000000",
];

type Kind = "text" | "background";

function applyColor(editor: Editor, kind: Kind, color: string, range?: { from: number; to: number }) {
  let chain = editor.chain().focus();
  if (range) chain = chain.setTextSelection(range);
  if (kind === "text") chain.setColor(color).run();
  // setHighlight (KHÔNG phải toggleHighlight) — luôn áp đúng màu vừa chọn, kể cả khi trùng màu cũ.
  else chain.setHighlight({ color }).run();
}

function clearColor(editor: Editor, kind: Kind) {
  if (kind === "text") editor.chain().focus().unsetColor().run();
  // Gỡ cả highlight lẫn background-color của textStyle (nội dung nhập từ Word/HTML hay mang kiểu này).
  else editor.chain().focus().unsetHighlight().unsetBackgroundColor().run();
}

export function EditorColorPicker({ editor, kind }: { editor: Editor; kind: Kind }) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  // Vùng chọn lúc bấm "Màu khác" — picker native làm editor mất focus, khôi phục lại trước khi áp.
  const savedRange = useRef<{ from: number; to: number } | null>(null);

  // useEditor của RichTextEditor không re-render theo mỗi transaction (mặc định Tiptap v3), nên
  // tự đăng ký đọc màu hiện tại để biểu tượng nút luôn đúng với vị trí con trỏ.
  const currentColor = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      kind === "text"
        ? ((e.getAttributes("textStyle").color as string | undefined) ?? null)
        : ((e.getAttributes("highlight").color as string | undefined) ??
          (e.getAttributes("textStyle").backgroundColor as string | undefined) ??
          null),
  });

  useEffect(() => {
    if (!open) return;
    function handleMouseDown(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setOpen(false);
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const title = kind === "text" ? "Màu chữ" : "Màu nền chữ";
  const palette = kind === "text" ? TEXT_COLORS : BACKGROUND_COLORS;

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        title={title}
        aria-label={title}
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
        className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${
          open ? "bg-zinc-200" : "hover:bg-zinc-100"
        }`}
      >
        {kind === "text" ? (
          <span className="flex flex-col items-center leading-none">
            <span className="text-sm font-bold text-zinc-700">A</span>
            <span className="mt-0.5 h-1 w-4 rounded-sm" style={{ backgroundColor: currentColor ?? "#e03131" }} />
          </span>
        ) : (
          <span
            className="flex h-5 w-5 items-center justify-center rounded-sm border border-zinc-300 text-[11px] font-bold text-zinc-700"
            style={{ backgroundColor: currentColor ?? "#fff3bf" }}
          >
            A
          </span>
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-48 rounded-md border border-zinc-200 bg-white p-2 shadow-lg">
          <p className="mb-1.5 text-xs font-medium text-zinc-500">{title}</p>
          <div className="grid grid-cols-6 gap-1.5">
            {palette.map((color) => (
              <button
                key={color}
                type="button"
                title={color}
                aria-label={`${title} ${color}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  applyColor(editor, kind, color);
                  setOpen(false);
                }}
                className={`h-6 w-6 rounded border transition-transform hover:scale-110 ${
                  currentColor?.toLowerCase() === color ? "border-[#1d3557] ring-2 ring-[#1d3557]/40" : "border-zinc-300"
                }`}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2 border-t border-zinc-100 pt-2">
            <label
              className="flex flex-1 cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-xs text-zinc-700 hover:bg-zinc-100"
              onMouseDown={() => {
                const { from, to } = editor.state.selection;
                savedRange.current = { from, to };
              }}
            >
              <span className="h-4 w-4 rounded-sm border border-zinc-300 bg-[conic-gradient(red,yellow,lime,aqua,blue,magenta,red)]" />
              Màu khác
              <input
                type="color"
                className="sr-only"
                defaultValue={currentColor ?? "#000000"}
                // onChange (React = sự kiện "input" native) chạy liên tục khi kéo trong picker — luôn
                // áp lại trên đúng vùng chọn đã lưu, setColor/setHighlight ghi đè nên không bị bật/tắt.
                onChange={(e) => applyColor(editor, kind, e.target.value, savedRange.current ?? undefined)}
              />
            </label>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                clearColor(editor, kind);
                setOpen(false);
              }}
              className="rounded px-1.5 py-1 text-xs text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
            >
              Bỏ màu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
