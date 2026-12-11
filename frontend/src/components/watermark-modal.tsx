"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import { formatFileSize } from "@/lib/format";
import { toAbsoluteUploadUrl as absoluteUrl } from "@/lib/upload";
import {
  DEFAULT_WATERMARK_LAYOUT,
  WATERMARK_PRESETS,
  clamp,
  computeWatermarkBox,
  isWatermarkable,
  pointerToLayoutXY,
  type WatermarkLayout,
} from "@/lib/watermark-layout";
import type {
  ApplyWatermarkResponse,
  MediaFile,
  WatermarkAsset,
  WatermarkItemResult,
  WatermarkConfig,
  WatermarkMode,
  WatermarkPreset,
} from "@/lib/types";
import { ErrorBanner } from "@/components/ui";
import { TextWatermarkDialog } from "@/components/text-watermark-dialog";

// Khớp WATERMARK_MAX_ITEMS_PER_REQUEST (backend, tối đa 20) — lô nhỏ hơn để thanh tiến độ mượt.
const BATCH_SIZE = 5;
const STORAGE_KEY = "khomanguon.watermark.settings";

interface SavedSettings {
  layout: WatermarkLayout;
  watermarkId: string | null;
  mode: WatermarkMode;
}

function loadSettings(): SavedSettings {
  const fallback: SavedSettings = {
    layout: DEFAULT_WATERMARK_LAYOUT,
    watermarkId: null,
    mode: "copy",
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SavedSettings>;
    return {
      layout: { ...DEFAULT_WATERMARK_LAYOUT, ...parsed.layout },
      watermarkId: parsed.watermarkId ?? null,
      // Không nhớ "overwrite" giữa các lần mở — luôn bắt đầu ở chế độ an toàn (tạo bản sao).
      mode: "copy",
    };
  } catch {
    return fallback;
  }
}

interface Props {
  files: MediaFile[];
  // undefined = Local, có giá trị = id StorageProvider R2/S3 (tab đang mở ở Thư viện Media).
  storageProviderId?: string;
  onClose: () => void;
  // Gọi sau khi chạy xong (kể cả có lỗi lẻ) để trang cha tải lại danh sách + phá cache ảnh.
  onDone: (results: WatermarkItemResult[], mode: WatermarkMode) => void;
}

export function WatermarkModal({ files, storageProviderId, onClose, onDone }: Props) {
  const [initial] = useState(loadSettings);
  const [layout, setLayout] = useState<WatermarkLayout>(initial.layout);
  const [mode, setMode] = useState<WatermarkMode>(initial.mode);
  const [watermarkId, setWatermarkId] = useState<string | null>(initial.watermarkId);
  const [watermarks, setWatermarks] = useState<WatermarkAsset[]>([]);
  const [loadingWm, setLoadingWm] = useState(true);
  const [uploadingWm, setUploadingWm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [previewIndex, setPreviewIndex] = useState(0);
  const [baseSize, setBaseSize] = useState<{ w: number; h: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [results, setResults] = useState<WatermarkItemResult[] | null>(null);

  // Mẫu watermark đã lưu (GET/PUT /media/watermark-config) + hộp thoại tạo watermark chữ.
  const [config, setConfig] = useState<WatermarkConfig | null>(null);
  const [savingPreset, setSavingPreset] = useState(false);
  const [textDialogOpen, setTextDialogOpen] = useState(false);

  const eligible = useMemo(() => files.filter((f) => isWatermarkable(f.mimeType)), [files]);
  const ineligibleCount = files.length - eligible.length;
  const previewFile = eligible[clamp(previewIndex, 0, Math.max(eligible.length - 1, 0))];
  const activeWm = watermarks.find((w) => w.id === watermarkId) ?? null;

  // Chỉ tải 1 lần khi mở modal — loadingWm khởi tạo true nên không cần setState đồng bộ trong effect.
  useEffect(() => {
    apiFetch<WatermarkAsset[]>("/media/watermarks")
      .then((res) => {
        setWatermarks(res);
        // Watermark đã nhớ có thể đã bị xoá — tự chọn cái mới nhất.
        setWatermarkId((cur) => (cur && res.some((w) => w.id === cur) ? cur : (res[0]?.id ?? null)));
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Không tải được danh sách watermark"))
      .finally(() => setLoadingWm(false));
  }, []);

  useEffect(() => {
    apiFetch<WatermarkConfig>("/media/watermark-config")
      .then(setConfig)
      .catch(() => setConfig(null));
  }, []);

  function applyPreset(preset: WatermarkPreset) {
    setWatermarkId(preset.watermarkId);
    setLayout({ x: preset.x, y: preset.y, scale: preset.scale, opacity: preset.opacity, margin: preset.margin });
  }

  // Mẫu đang khớp đúng watermark + bộ thông số hiện tại (để dropdown hiện đúng tên mẫu đang dùng).
  const matchingPreset =
    config?.presets.find(
      (p) =>
        p.watermarkId === watermarkId &&
        Math.abs(p.x - layout.x) < 1e-6 &&
        Math.abs(p.y - layout.y) < 1e-6 &&
        Math.abs(p.scale - layout.scale) < 1e-6 &&
        Math.abs(p.opacity - layout.opacity) < 1e-6 &&
        Math.abs(p.margin - layout.margin) < 1e-6,
    ) ?? null;

  async function handleSavePreset() {
    if (!config || !watermarkId) return;
    const name = window.prompt("Tên mẫu watermark:", matchingPreset?.name ?? "");
    if (!name?.trim()) return;
    const preset: WatermarkPreset = {
      id: `p${Date.now().toString(36)}`,
      name: name.trim().slice(0, 60),
      watermarkId,
      ...layout,
    };
    setSavingPreset(true);
    setError(null);
    try {
      const saved = await apiFetch<WatermarkConfig>("/media/watermark-config", {
        method: "PUT",
        body: JSON.stringify({ ...config, presets: [...config.presets, preset] }),
      });
      setConfig(saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Lưu mẫu thất bại");
    } finally {
      setSavingPreset(false);
    }
  }

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ layout, watermarkId, mode }));
  }, [layout, watermarkId, mode]);

  // Esc đóng modal (trừ lúc đang chạy — tránh người dùng tưởng đã huỷ trong khi server vẫn xử lý).
  useEffect(() => {
    // Hộp thoại watermark chữ đang mở thì Esc chỉ để đóng nó (tự xử lý), không đóng cả modal này.
    if (textDialogOpen) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !running) onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [running, onClose, textDialogOpen]);

  async function handleUploadWatermark(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setUploadingWm(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const asset = await apiFetch<WatermarkAsset>("/media/watermarks", { method: "POST", body: formData });
      setWatermarks((prev) => [asset, ...prev]);
      setWatermarkId(asset.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Tải watermark lên thất bại");
    } finally {
      setUploadingWm(false);
    }
  }

  async function handleDeleteWatermark(asset: WatermarkAsset) {
    if (!confirm("Xoá ảnh watermark này? (Ảnh đã chèn trước đó không bị ảnh hưởng)")) return;
    setError(null);
    try {
      await apiFetch(`/media/watermarks/${encodeURIComponent(asset.id)}`, { method: "DELETE" });
      const next = watermarks.filter((w) => w.id !== asset.id);
      setWatermarks(next);
      if (watermarkId === asset.id) setWatermarkId(next[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Xoá watermark thất bại");
    }
  }

  const box =
    baseSize && activeWm && activeWm.width > 0
      ? computeWatermarkBox(baseSize.w, baseSize.h, activeWm.width, activeWm.height, layout)
      : null;

  function updateFromPointer(e: React.PointerEvent<HTMLDivElement>) {
    if (!previewRef.current || !baseSize || !box) return;
    const rect = previewRef.current.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * baseSize.w;
    const py = ((e.clientY - rect.top) / rect.height) * baseSize.h;
    const { x, y } = pointerToLayoutXY(px, py, baseSize.w, baseSize.h, box, layout.margin);
    setLayout((l) => ({ ...l, x, y }));
  }

  async function handleRun() {
    if (!activeWm || eligible.length === 0) return;
    if (
      mode === "overwrite" &&
      !confirm(
        `Ghi đè watermark lên ${eligible.length} ảnh GỐC? Thao tác này KHÔNG thể hoàn tác.\n\n` +
          "Lưu ý: ảnh /uploads được cache dài hạn — khách đã xem trước đó (hoặc CDN) có thể vẫn thấy ảnh cũ " +
          "cho tới khi cache hết hạn/được purge.",
      )
    ) {
      return;
    }
    setError(null);
    setResults(null);
    setRunning(true);
    setProgress({ done: 0, total: eligible.length });
    const all: WatermarkItemResult[] = [];
    try {
      for (let i = 0; i < eligible.length; i += BATCH_SIZE) {
        const chunk = eligible.slice(i, i + BATCH_SIZE);
        try {
          const res = await apiFetch<ApplyWatermarkResponse>("/media/watermark", {
            method: "POST",
            body: JSON.stringify({
              paths: chunk.map((f) => f.path),
              storageProviderId,
              watermarkId: activeWm.id,
              mode,
              ...layout,
            }),
          });
          all.push(...res.results);
        } catch (err) {
          // Lỗi cả lô (mạng/hết phiên...) — ghi nhận lỗi cho từng ảnh trong lô rồi chạy tiếp lô sau.
          const message = err instanceof ApiError ? err.message : "Lỗi kết nối";
          all.push(...chunk.map((f) => ({ path: f.path, ok: false, error: message })));
        }
        setProgress({ done: Math.min(i + BATCH_SIZE, eligible.length), total: eligible.length });
      }
    } finally {
      setRunning(false);
      setResults(all);
      onDone(all, mode);
    }
  }

  const okCount = results?.filter((r) => r.ok).length ?? 0;
  const failed = results?.filter((r) => !r.ok) ?? [];
  const nameByPath = new Map(files.map((f) => [f.path, f.fileName]));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => !running && onClose()}>
      <div
        className="flex max-h-[95vh] w-full max-w-5xl flex-col gap-4 overflow-y-auto rounded-lg bg-white p-4 sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900">Chèn watermark</h2>
            <p className="text-sm text-zinc-500">
              {eligible.length} ảnh sẽ được xử lý
              {ineligibleCount > 0 && ` · bỏ qua ${ineligibleCount} ảnh GIF/không hỗ trợ`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={running}
            aria-label="Đóng"
            className="rounded px-1.5 py-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-40"
          >
            ✕
          </button>
        </div>

        <ErrorBanner message={error} />

        <div className="flex flex-col gap-5 lg:flex-row">
          {/* ── Xem trước + kéo thả vị trí ── */}
          <div className="flex flex-1 flex-col items-center gap-2">
            <div className="flex w-full items-center justify-center rounded-md bg-[repeating-conic-gradient(#e4e4e7_0_25%,#f4f4f5_0_50%)] bg-[length:16px_16px] p-2">
              {previewFile ? (
                <div
                  ref={previewRef}
                  className={`relative inline-block touch-none select-none ${box ? (dragging ? "cursor-grabbing" : "cursor-grab") : ""}`}
                  onPointerDown={(e) => {
                    if (!box || running) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDragging(true);
                    updateFromPointer(e);
                  }}
                  onPointerMove={(e) => dragging && updateFromPointer(e)}
                  onPointerUp={() => setDragging(false)}
                  onPointerCancel={() => setDragging(false)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    key={previewFile.path}
                    src={absoluteUrl(previewFile.url)}
                    alt={previewFile.fileName}
                    draggable={false}
                    onLoad={(e) =>
                      setBaseSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
                    }
                    className="block max-h-[55vh] max-w-full"
                  />
                  {box && baseSize && activeWm && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={absoluteUrl(activeWm.url)}
                      alt=""
                      draggable={false}
                      className="pointer-events-none absolute outline-1 outline-dashed outline-sky-400/80"
                      style={{
                        left: `${(box.left / baseSize.w) * 100}%`,
                        top: `${(box.top / baseSize.h) * 100}%`,
                        width: `${(box.width / baseSize.w) * 100}%`,
                        height: `${(box.height / baseSize.h) * 100}%`,
                        opacity: layout.opacity,
                      }}
                    />
                  )}
                </div>
              ) : (
                <p className="px-4 py-16 text-sm text-zinc-500">Không có ảnh nào hỗ trợ chèn watermark.</p>
              )}
            </div>
            {eligible.length > 1 && (
              <div className="flex items-center gap-3 text-sm text-zinc-600">
                <button
                  type="button"
                  onClick={() => {
                    setBaseSize(null);
                    setPreviewIndex((i) => Math.max(i - 1, 0));
                  }}
                  disabled={previewIndex <= 0}
                  className="rounded px-2 py-1 hover:bg-zinc-100 disabled:opacity-40"
                >
                  ‹
                </button>
                <span>
                  Xem trước ảnh {previewIndex + 1} / {eligible.length}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setBaseSize(null);
                    setPreviewIndex((i) => Math.min(i + 1, eligible.length - 1));
                  }}
                  disabled={previewIndex >= eligible.length - 1}
                  className="rounded px-2 py-1 hover:bg-zinc-100 disabled:opacity-40"
                >
                  ›
                </button>
              </div>
            )}
            <p className="text-center text-xs text-zinc-400">
              Kéo thả trên ảnh để đặt vị trí tuỳ ý. Vị trí được tính theo tỉ lệ nên áp đúng cho mọi ảnh khác kích thước.
            </p>
          </div>

          {/* ── Bảng tuỳ chọn ── */}
          <div className="flex w-full flex-col gap-4 lg:w-80">
            {config && (
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-medium text-zinc-800">Mẫu đã lưu</h3>
                <div className="flex gap-2">
                  <select
                    value={matchingPreset?.id ?? ""}
                    onChange={(e) => {
                      const preset = config.presets.find((p) => p.id === e.target.value);
                      if (preset) applyPreset(preset);
                    }}
                    disabled={running || config.presets.length === 0}
                    className="min-w-0 flex-1 rounded-md border border-zinc-300 px-2 py-1.5 text-sm disabled:opacity-50"
                  >
                    <option value="">{config.presets.length ? "— Chọn mẫu —" : "Chưa có mẫu nào"}</option>
                    {config.presets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleSavePreset}
                    disabled={running || savingPreset || !watermarkId || Boolean(matchingPreset)}
                    title={matchingPreset ? "Cấu hình hiện tại đã là mẫu này" : "Lưu watermark + vị trí hiện tại thành mẫu"}
                    className="rounded-md border border-zinc-300 px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40"
                  >
                    {savingPreset ? "Đang lưu..." : "Lưu thành mẫu"}
                  </button>
                </div>
              </section>
            )}

            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-zinc-800">Ảnh watermark</h3>
                <button
                  type="button"
                  onClick={() => setTextDialogOpen(true)}
                  disabled={running}
                  className="ml-auto rounded-md border border-zinc-300 px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40"
                >
                  ✎ Chữ
                </button>
                <label className="cursor-pointer rounded-md border border-zinc-300 px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50">
                  {uploadingWm ? "Đang tải..." : "＋ Tải lên"}
                  <input
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    onChange={handleUploadWatermark}
                    disabled={uploadingWm || running}
                    className="hidden"
                  />
                </label>
              </div>
              {loadingWm ? (
                <p className="text-xs text-zinc-400">Đang tải...</p>
              ) : watermarks.length === 0 ? (
                <p className="rounded-md border border-dashed border-zinc-300 px-3 py-4 text-center text-xs text-zinc-500">
                  Chưa có watermark — tải lên 1 ảnh PNG nền trong suốt (tối đa 2MB).
                </p>
              ) : (
                <div className="grid grid-cols-4 gap-2">
                  {watermarks.map((w) => (
                    <div key={w.id} className="group relative">
                      <button
                        type="button"
                        onClick={() => setWatermarkId(w.id)}
                        title={`${w.width}×${w.height} · ${formatFileSize(w.sizeBytes)}`}
                        className={`flex aspect-square w-full items-center justify-center overflow-hidden rounded-md border-2 bg-[repeating-conic-gradient(#e4e4e7_0_25%,#fff_0_50%)] bg-[length:10px_10px] p-1 ${
                          w.id === watermarkId ? "border-[#1d3557]" : "border-transparent hover:border-zinc-300"
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={absoluteUrl(w.url)} alt="" className="max-h-full max-w-full object-contain" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteWatermark(w)}
                        disabled={running}
                        aria-label="Xoá watermark"
                        className="absolute -right-1.5 -top-1.5 hidden h-5 w-5 items-center justify-center rounded-full bg-red-600 text-[10px] text-white group-hover:flex"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium text-zinc-800">Vị trí</h3>
              <div className="grid w-32 grid-cols-3 gap-1">
                {WATERMARK_PRESETS.map((p) => {
                  const active = Math.abs(layout.x - p.x) < 0.001 && Math.abs(layout.y - p.y) < 0.001;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      title={p.label}
                      aria-label={p.label}
                      onClick={() => setLayout((l) => ({ ...l, x: p.x, y: p.y }))}
                      className={`h-9 rounded border ${
                        active ? "border-[#1d3557] bg-[#1d3557]" : "border-zinc-300 bg-zinc-50 hover:bg-zinc-200"
                      }`}
                    />
                  );
                })}
              </div>
              <p className="text-xs text-zinc-400">
                {WATERMARK_PRESETS.find((p) => Math.abs(layout.x - p.x) < 0.001 && Math.abs(layout.y - p.y) < 0.001)
                  ?.label ?? `Tuỳ chỉnh (${Math.round(layout.x * 100)}%, ${Math.round(layout.y * 100)}%)`}
              </p>
            </section>

            <section className="flex flex-col gap-3">
              <Slider
                label="Kích thước"
                value={layout.scale}
                min={0.05}
                max={0.8}
                step={0.01}
                format={(v) => `${Math.round(v * 100)}% chiều rộng ảnh`}
                onChange={(scale) => setLayout((l) => ({ ...l, scale }))}
              />
              <Slider
                label="Độ đậm"
                value={layout.opacity}
                min={0.1}
                max={1}
                step={0.05}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(opacity) => setLayout((l) => ({ ...l, opacity }))}
              />
              <Slider
                label="Lề"
                value={layout.margin}
                min={0}
                max={0.1}
                step={0.005}
                format={(v) => `${(v * 100).toFixed(1)}%`}
                onChange={(margin) => setLayout((l) => ({ ...l, margin }))}
              />
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium text-zinc-800">Cách lưu</h3>
              <label className="flex cursor-pointer items-start gap-2 text-sm text-zinc-700">
                <input
                  type="radio"
                  name="wm-mode"
                  checked={mode === "copy"}
                  onChange={() => setMode("copy")}
                  className="mt-0.5"
                />
                <span>
                  Tạo bản sao
                  <span className="block text-xs text-zinc-400">Giữ nguyên ảnh gốc, lưu ảnh mới có hậu tố “-watermark”.</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2 text-sm text-zinc-700">
                <input
                  type="radio"
                  name="wm-mode"
                  checked={mode === "overwrite"}
                  onChange={() => setMode("overwrite")}
                  className="mt-0.5"
                />
                <span>
                  Ghi đè lên ảnh gốc
                  <span className="block text-xs text-zinc-400">Giữ nguyên URL — bài viết đang dùng ảnh sẽ có watermark.</span>
                </span>
              </label>
              {mode === "overwrite" && (
                <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Không thể hoàn tác. Ảnh /uploads được cache dài hạn (trình duyệt/CDN) nên khách cũ có thể vẫn thấy ảnh
                  chưa có watermark cho tới khi purge cache.
                </p>
              )}
            </section>
          </div>
        </div>

        {(running || results) && (
          <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3">
            <div className="h-2 w-full overflow-hidden rounded bg-zinc-100">
              <div
                className="h-full bg-[#1d3557] transition-all"
                style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
              />
            </div>
            <p className="text-sm text-zinc-600">
              {running
                ? `Đang xử lý ${progress.done} / ${progress.total} ảnh...`
                : `Hoàn tất: ${okCount} thành công${failed.length ? `, ${failed.length} lỗi/bỏ qua` : ""}.`}
            </p>
            {failed.length > 0 && (
              <ul className="max-h-32 overflow-y-auto text-xs text-red-600">
                {failed.map((r) => (
                  <li key={r.path}>
                    {nameByPath.get(r.path) ?? r.path}: {r.error}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={running}
            className="rounded-md px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-40"
          >
            {results ? "Đóng" : "Huỷ"}
          </button>
          <button
            type="button"
            onClick={handleRun}
            disabled={running || !activeWm || eligible.length === 0}
            className={`rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-40 ${
              mode === "overwrite" ? "bg-red-600 hover:bg-red-700" : "bg-[#1d3557] hover:bg-[#16294a]"
            }`}
          >
            {running
              ? "Đang chạy..."
              : `${mode === "overwrite" ? "Ghi đè" : "Tạo bản sao"} cho ${eligible.length} ảnh`}
          </button>
        </div>
      </div>
      {textDialogOpen && (
        <TextWatermarkDialog
          onClose={() => setTextDialogOpen(false)}
          onCreated={(asset) => {
            setWatermarks((prev) => [asset, ...prev]);
            setWatermarkId(asset.id);
            setTextDialogOpen(false);
          }}
        />
      )}
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm text-zinc-700">
      <span className="flex justify-between">
        <span className="font-medium text-zinc-800">{label}</span>
        <span className="text-xs text-zinc-500">{format(value)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="accent-[#1d3557]"
      />
    </label>
  );
}
