"use client";

import { useEffect, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import { formatFileSize } from "@/lib/format";
import { toAbsoluteUploadUrl as absoluteUrl } from "@/lib/upload";
import type { MediaBulkDeleteResult, MediaUnusedScan } from "@/lib/types";
import { ErrorBanner } from "@/components/ui";

// Dọn ảnh không còn nơi nào dùng (bài viết mọi trạng thái, slider, widget, cài đặt, avatar, bình
// luận...) — xem backend media-usage.service.ts. Chỉ quét ảnh cũ hơn N ngày: ảnh vừa tải cho bài
// đang soạn chưa lưu (bản nháp nằm trong trình duyệt) chưa có trong DB, không có mốc này sẽ bị xoá nhầm.
// Server kiểm tra lại từng ảnh ngay trước khi xoá nên ảnh vừa được chèn sau lúc quét vẫn an toàn.

const AGE_OPTIONS = [
  { days: 1, label: "Cũ hơn 1 ngày" },
  { days: 7, label: "Cũ hơn 7 ngày" },
  { days: 30, label: "Cũ hơn 30 ngày" },
  { days: 90, label: "Cũ hơn 90 ngày" },
];
const DELETE_CHUNK = 100; // khớp ArrayMaxSize của BulkDeleteMediaDto

export function MediaCleanupModal({
  storageProviderId,
  onClose,
  onDeleted,
}: {
  storageProviderId?: string;
  onClose: () => void;
  onDeleted: (count: number) => void;
}) {
  const [days, setDays] = useState(7);
  const [scan, setScan] = useState<MediaUnusedScan | null>(null);
  const [scanning, setScanning] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState<MediaBulkDeleteResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !deleting) onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [deleting, onClose]);

  async function runScan() {
    setScanning(true);
    setError(null);
    setResult(null);
    try {
      const query = new URLSearchParams({ olderThanDays: String(days) });
      if (storageProviderId) query.set("storageProviderId", storageProviderId);
      const res = await apiFetch<MediaUnusedScan>(`/media/unused?${query.toString()}`);
      setScan(res);
      setPicked(new Set(res.items.map((i) => i.path)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Quét thất bại");
    } finally {
      setScanning(false);
    }
  }

  async function runDelete() {
    if (!scan) return;
    const paths = scan.items.filter((i) => picked.has(i.path)).map((i) => i.path);
    if (paths.length === 0) return;
    if (!confirm(`Xoá vĩnh viễn ${paths.length} ảnh không dùng? Không thể hoàn tác.`)) return;
    setDeleting(true);
    setError(null);
    setProgress({ done: 0, total: paths.length });
    const total: MediaBulkDeleteResult = { deleted: [], skippedInUse: [], failed: [] };
    try {
      for (let i = 0; i < paths.length; i += DELETE_CHUNK) {
        const chunk = paths.slice(i, i + DELETE_CHUNK);
        try {
          const res = await apiFetch<MediaBulkDeleteResult>("/media/bulk-delete", {
            method: "POST",
            body: JSON.stringify({ paths: chunk, storageProviderId }),
          });
          total.deleted.push(...res.deleted);
          total.skippedInUse.push(...res.skippedInUse);
          total.failed.push(...res.failed);
        } catch {
          total.failed.push(...chunk);
        }
        setProgress({ done: Math.min(i + DELETE_CHUNK, paths.length), total: paths.length });
      }
    } finally {
      setDeleting(false);
      setResult(total);
      const gone = new Set(total.deleted);
      setScan((prev) => (prev ? { ...prev, items: prev.items.filter((it) => !gone.has(it.path)) } : prev));
      setPicked(new Set());
      if (total.deleted.length) onDeleted(total.deleted.length);
    }
  }

  const pickedItems = scan?.items.filter((i) => picked.has(i.path)) ?? [];
  const pickedBytes = pickedItems.reduce((s, i) => s + i.sizeBytes, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => !deleting && onClose()}>
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col gap-4 overflow-hidden rounded-lg bg-white p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900">Dọn ảnh không dùng</h2>
            <p className="text-sm text-zinc-500">
              Tìm ảnh không còn xuất hiện trong bài viết (mọi trạng thái), slider, widget, cài đặt, avatar, bình luận.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            aria-label="Đóng"
            className="rounded px-1.5 py-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            ✕
          </button>
        </div>
        <ErrorBanner message={error} />

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            disabled={scanning || deleting}
            className="rounded-md border border-zinc-300 px-2 py-1.5 text-sm"
          >
            {AGE_OPTIONS.map((o) => (
              <option key={o.days} value={o.days}>
                {o.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={runScan}
            disabled={scanning || deleting}
            className="rounded-md bg-[#1d3557] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#16294a] disabled:opacity-40"
          >
            {scanning ? "Đang quét..." : scan ? "Quét lại" : "Quét"}
          </button>
          <span className="text-xs text-zinc-400">
            Ảnh mới tải gần đây được giữ lại vì có thể đang dùng trong bài chưa lưu.
          </span>
        </div>

        {scan && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="text-zinc-700">
                Đã quét {scan.scanned.toLocaleString("vi-VN")} ảnh — <strong>{scan.items.length}</strong> ảnh không dùng (
                {formatFileSize(scan.totalBytes)})
              </span>
              {scan.items.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setPicked(new Set(scan.items.map((i) => i.path)))}
                    className="rounded px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-100"
                  >
                    Chọn tất cả
                  </button>
                  <button
                    type="button"
                    onClick={() => setPicked(new Set())}
                    className="rounded px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-100"
                  >
                    Bỏ chọn
                  </button>
                </>
              )}
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5 md:grid-cols-7">
              {scan.items.map((file) => {
                const on = picked.has(file.path);
                return (
                  <button
                    key={file.path}
                    type="button"
                    title={`${file.fileName} · ${formatFileSize(file.sizeBytes)}`}
                    onClick={() =>
                      setPicked((prev) => {
                        const next = new Set(prev);
                        if (next.has(file.path)) next.delete(file.path);
                        else next.add(file.path);
                        return next;
                      })
                    }
                    className={`relative aspect-square overflow-hidden rounded border bg-zinc-100 ${
                      on ? "border-red-500 ring-2 ring-red-400" : "border-zinc-200 opacity-60"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={absoluteUrl(file.url)} alt={file.fileName} loading="lazy" className="h-full w-full object-cover" />
                    {on && (
                      <span className="absolute left-1 top-1 flex h-4 w-4 items-center justify-center rounded bg-red-600 text-[10px] text-white">
                        ✓
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {(deleting || result) && (
          <div className="flex flex-col gap-1 rounded-md border border-zinc-200 p-3 text-sm">
            <div className="h-2 w-full overflow-hidden rounded bg-zinc-100">
              <div
                className="h-full bg-red-600 transition-all"
                style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
              />
            </div>
            <p className="text-zinc-600">
              {deleting
                ? `Đang xoá ${progress.done} / ${progress.total}...`
                : `Đã xoá ${result?.deleted.length ?? 0} ảnh` +
                  (result?.skippedInUse.length ? `, giữ lại ${result.skippedInUse.length} ảnh vừa được dùng` : "") +
                  (result?.failed.length ? `, ${result.failed.length} lỗi` : "") +
                  "."}
            </p>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="rounded-md px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={runDelete}
            disabled={deleting || pickedItems.length === 0}
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-40"
          >
            {deleting ? "Đang xoá..." : `Xoá ${pickedItems.length} ảnh (${formatFileSize(pickedBytes)})`}
          </button>
        </div>
      </div>
    </div>
  );
}
