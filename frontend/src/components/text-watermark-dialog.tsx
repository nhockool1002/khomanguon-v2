"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import type { WatermarkAsset } from "@/lib/types";
import { ErrorBanner } from "@/components/ui";

// Watermark dạng CHỮ — vẽ bằng <canvas> ngay trên trình duyệt rồi tải lên như 1 ảnh watermark PNG
// bình thường (POST /media/watermarks). Cố ý KHÔNG render chữ ở backend: image backend (alpine) không
// cài font nào, sharp/librsvg sẽ ra ô vuông thay cho chữ tiếng Việt có dấu. Trình duyệt luôn có font
// hiển thị đúng, và mọi thứ phía sau (xem trước, mẫu, chạy hàng loạt, tự chèn) dùng lại nguyên vẹn.

const FONTS = [
  { label: "Sans-serif", value: "Arial, Helvetica, sans-serif" },
  { label: "Serif", value: "Georgia, 'Times New Roman', serif" },
  { label: "Đậm nét", value: "Impact, 'Arial Black', sans-serif" },
  { label: "Monospace", value: "'Courier New', monospace" },
];

// Vẽ ở cỡ lớn để watermark còn nét khi được phóng to lên ảnh 1920px.
const RENDER_FONT_PX = 160;

interface TextStyle {
  text: string;
  font: string;
  bold: boolean;
  italic: boolean;
  color: string;
  outline: boolean;
  outlineColor: string;
  shadow: boolean;
}

function drawText(canvas: HTMLCanvasElement, style: TextStyle) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const fontSpec = `${style.italic ? "italic " : ""}${style.bold ? "700 " : "400 "}${RENDER_FONT_PX}px ${style.font}`;
  ctx.font = fontSpec;
  const lines = style.text.split("\n").map((l) => l || " ");
  const lineHeight = RENDER_FONT_PX * 1.2;
  const width = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const pad = Math.round(RENDER_FONT_PX * 0.25);
  canvas.width = Math.ceil(width + pad * 2);
  canvas.height = Math.ceil(lineHeight * lines.length + pad * 2);

  // Đổi kích thước canvas reset toàn bộ state — đặt lại font sau khi resize.
  ctx.font = fontSpec;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  lines.forEach((line, i) => {
    const x = canvas.width / 2;
    const y = pad + lineHeight * i + lineHeight / 2;
    if (style.shadow) {
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = RENDER_FONT_PX * 0.08;
      ctx.shadowOffsetX = RENDER_FONT_PX * 0.03;
      ctx.shadowOffsetY = RENDER_FONT_PX * 0.03;
    }
    if (style.outline) {
      ctx.strokeStyle = style.outlineColor;
      ctx.lineWidth = RENDER_FONT_PX * 0.08;
      ctx.strokeText(line, x, y);
      ctx.shadowColor = "transparent";
    }
    ctx.fillStyle = style.color;
    ctx.fillText(line, x, y);
    ctx.shadowColor = "transparent";
  });
}

export function TextWatermarkDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (asset: WatermarkAsset) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [style, setStyle] = useState<TextStyle>({
    text: "khomanguon.org",
    font: FONTS[0].value,
    bold: true,
    italic: false,
    color: "#ffffff",
    outline: true,
    outlineColor: "#000000",
    shadow: true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (canvasRef.current) drawText(canvasRef.current, style);
  }, [style]);

  async function handleSave() {
    const canvas = canvasRef.current;
    if (!canvas || !style.text.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("Không tạo được ảnh từ chữ");
      if (blob.size > 2 * 1024 * 1024) throw new Error("Ảnh chữ quá lớn (>2MB) — rút ngắn nội dung");
      const formData = new FormData();
      formData.append("file", new File([blob], "text-watermark.png", { type: "image/png" }));
      const asset = await apiFetch<WatermarkAsset>("/media/watermarks", { method: "POST", body: formData });
      onCreated(asset);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Tạo watermark thất bại");
    } finally {
      setSaving(false);
    }
  }

  const set = <K extends keyof TextStyle>(key: K, value: TextStyle[K]) => setStyle((s) => ({ ...s, [key]: value }));

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        // stopPropagation: hộp thoại này nằm BÊN TRONG overlay của WatermarkModal — để sự kiện nổi lên
        // thì bấm ra ngoài sẽ đóng luôn cả modal watermark phía sau.
        e.stopPropagation();
        if (!saving) onClose();
      }}
    >
      <div className="flex w-full max-w-lg flex-col gap-3 rounded-lg bg-white p-4" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-base font-semibold text-zinc-900">Tạo watermark dạng chữ</h3>
        <ErrorBanner message={error} />
        <div className="flex min-h-24 items-center justify-center rounded-md bg-[repeating-conic-gradient(#d4d4d8_0_25%,#a1a1aa_0_50%)] bg-[length:16px_16px] p-3">
          <canvas ref={canvasRef} className="max-h-32 max-w-full" />
        </div>
        <textarea
          value={style.text}
          onChange={(e) => set("text", e.target.value)}
          rows={2}
          maxLength={120}
          placeholder="Nội dung watermark (xuống dòng để tách dòng)"
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-[#1d3557]"
        />
        <div className="grid grid-cols-2 gap-3 text-sm text-zinc-700">
          <label className="flex flex-col gap-1">
            Font chữ
            <select
              value={style.font}
              onChange={(e) => set("font", e.target.value)}
              className="rounded-md border border-zinc-300 px-2 py-1.5"
            >
              {FONTS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-col gap-1">
            Kiểu
            <div className="flex gap-3 py-1.5">
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={style.bold} onChange={(e) => set("bold", e.target.checked)} /> Đậm
              </label>
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={style.italic} onChange={(e) => set("italic", e.target.checked)} /> Nghiêng
              </label>
            </div>
          </div>
          <label className="flex items-center gap-2">
            Màu chữ
            <input type="color" value={style.color} onChange={(e) => set("color", e.target.value)} />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={style.outline} onChange={(e) => set("outline", e.target.checked)} />
            Viền
            <input
              type="color"
              value={style.outlineColor}
              disabled={!style.outline}
              onChange={(e) => set("outlineColor", e.target.value)}
            />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={style.shadow} onChange={(e) => set("shadow", e.target.checked)} />
            Đổ bóng
          </label>
        </div>
        <p className="text-xs text-zinc-400">
          Kích thước, vị trí và độ đậm trên ảnh chỉnh ở bước sau, giống watermark ảnh.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-md px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100"
          >
            Huỷ
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !style.text.trim()}
            className="rounded-md bg-[#1d3557] px-4 py-2 text-sm font-medium text-white hover:bg-[#16294a] disabled:opacity-40"
          >
            {saving ? "Đang lưu..." : "Lưu watermark chữ"}
          </button>
        </div>
      </div>
    </div>
  );
}
