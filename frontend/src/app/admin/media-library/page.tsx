"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { apiFetch, ApiError } from "@/lib/api";
import { PERMISSIONS } from "@/lib/permissions";
import { formatFileSize } from "@/lib/format";
import { toAbsoluteUploadUrl as absoluteUrl } from "@/lib/upload";
import { LOCAL_SOURCE, useMediaStorageTargets } from "@/lib/use-media-storage-targets";
import type {
  MediaFile,
  MediaFileListResponse,
  MediaFilterOptions,
  MediaUsage,
  WatermarkAutoStatus,
  WatermarkItemResult,
  WatermarkMode,
} from "@/lib/types";
import { WatermarkModal } from "@/components/watermark-modal";
import { WatermarkSettingsModal } from "@/components/watermark-settings-modal";
import { MediaCleanupModal } from "@/components/media-cleanup-modal";
import { isWatermarkable } from "@/lib/watermark-layout";
import { ErrorBanner, SuccessBanner } from "@/components/ui";
import { ForbiddenPage } from "@/components/forbidden-page";

const PAGE_SIZE = 24;
// Trần limit của GET /media (media.service.ts) — dùng khi "Chọn tất cả kết quả" gom mọi trang.
const MAX_LIST_LIMIT = 60;

export default function MediaLibraryPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [items, setItems] = useState<MediaFile[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [fetching, setFetching] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [selected, setSelected] = useState<MediaFile | null>(null);
  const { targets, activeSource, setActiveSource } = useMediaStorageTargets();
  // Chọn nhiều ảnh để chèn watermark hàng loạt — Map path->MediaFile để giữ lựa chọn khi chuyển trang.
  const [selectMode, setSelectMode] = useState(false);
  const [picked, setPicked] = useState<Map<string, MediaFile>>(new Map());
  const [selectingAll, setSelectingAll] = useState(false);
  const [watermarkFiles, setWatermarkFiles] = useState<MediaFile[] | null>(null);
  // Ảnh /uploads cache "1y, immutable" — sau khi GHI ĐÈ watermark, URL không đổi nên phải thêm
  // ?v= để trình duyệt admin tải lại ảnh mới thay vì hiện bản cache cũ.
  const [cacheBust, setCacheBust] = useState(0);
  // "Tự chèn watermark khi tải lên" (Cài đặt watermark) — hiện trạng thái cạnh nút tải lên + cho bỏ
  // qua riêng lần tải này.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [autoWm, setAutoWm] = useState<WatermarkAutoStatus | null>(null);
  const [skipWatermark, setSkipWatermark] = useState(false);
  const loadAutoWm = useCallback(() => {
    apiFetch<WatermarkAutoStatus>("/media/watermark-auto")
      .then(setAutoWm)
      .catch(() => setAutoWm(null));
  }, []);
  useEffect(() => {
    loadAutoWm();
  }, [loadAutoWm]);
  // Lọc theo tháng / loại file / người tải (GET /media?month=&type=&uploadedById=).
  const [filters, setFilters] = useState({ month: "", type: "", uploadedById: "" });
  const [filterOptions, setFilterOptions] = useState<MediaFilterOptions | null>(null);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  // "Đang dùng ở đâu" của ảnh đang mở chi tiết — gắn kèm path để biết dữ liệu thuộc ảnh nào.
  const [usage, setUsage] = useState<{ path: string; data: MediaUsage | null } | null>(null);

  const loadFilterOptions = useCallback(() => {
    const query = new URLSearchParams();
    if (activeSource !== LOCAL_SOURCE) query.set("storageProviderId", activeSource);
    apiFetch<MediaFilterOptions>(`/media/filter-options?${query.toString()}`)
      .then(setFilterOptions)
      .catch(() => setFilterOptions(null));
  }, [activeSource]);
  useEffect(() => {
    if (user) loadFilterOptions();
  }, [user, loadFilterOptions]);

  function setListQuery(query: URLSearchParams) {
    if (q) query.set("q", q);
    if (activeSource !== LOCAL_SOURCE) query.set("storageProviderId", activeSource);
    if (filters.month) query.set("month", filters.month);
    if (filters.type) query.set("type", filters.type);
    if (filters.uploadedById) query.set("uploadedById", filters.uploadedById);
  }

  function updateFilter(key: keyof typeof filters, value: string) {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  }

  useEffect(() => {
    if (!selected) return;
    const path = selected.path;
    apiFetch<MediaUsage>(`/media/usage?${new URLSearchParams({ path }).toString()}`)
      .then((data) => setUsage({ path, data }))
      .catch(() => setUsage({ path, data: null }));
  }, [selected]);
  const selectedUsage = selected && usage?.path === selected.path ? usage : null;

  const imgSrc = (file: MediaFile) => {
    const url = absoluteUrl(file.url);
    return cacheBust ? `${url}${url.includes("?") ? "&" : "?"}v=${cacheBust}` : url;
  };

  useEffect(() => {
    if (!loading && !user) router.replace("/dang-nhap");
  }, [loading, user, router]);

  const loadFiles = useCallback(() => {
    setFetching(true);
    setError(null);
    const query = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
    setListQuery(query);
    apiFetch<MediaFileListResponse>(`/media?${query.toString()}`)
      .then((res) => {
        setItems(res.items);
        setTotal(res.total);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Có lỗi xảy ra"))
      .finally(() => setFetching(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setListQuery đọc đúng các deps dưới đây
  }, [page, q, activeSource, filters]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loadFiles đặt cờ loading đồng bộ trước khi gọi API, đúng chủ đích (giống tep-cloud/page.tsx)
    if (user) loadFiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, page, q, activeSource, filters]);

  function handleTabChange(source: string) {
    setActiveSource(source);
    setPage(1);
    setSelected(null);
    // Tháng/người tải khác nhau giữa các nguồn — đổi tab thì bỏ lọc.
    setFilters({ month: "", type: "", uploadedById: "" });
    // Lựa chọn gắn với 1 nguồn lưu trữ (path Local khác key Cloud) — đổi tab thì bỏ chọn.
    setPicked(new Map());
  }

  // Đóng modal xem chi tiết bằng phím Esc.
  useEffect(() => {
    // Modal watermark đang mở (mở từ modal chi tiết) tự xử lý Esc riêng — không đóng luôn modal chi tiết.
    if (!selected || watermarkFiles) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSelected(null);
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [selected, watermarkFiles]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setQ(searchInput.trim());
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    setError(null);
    setMessage(null);
    setUploading(true);
    try {
      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        if (activeSource !== LOCAL_SOURCE) formData.append("storageProviderId", activeSource);
        if (skipWatermark) formData.append("skipWatermark", "1");
        await apiFetch("/media", { method: "POST", body: formData });
      }
      setMessage(`Đã tải lên ${files.length} tệp.`);
      setPage(1);
      setQ("");
      setSearchInput("");
      loadFiles();
      loadFilterOptions();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Tải lên thất bại");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(file: MediaFile) {
    // Kiểm tra ảnh đang được dùng ở đâu TRƯỚC khi hỏi xác nhận — xoá ảnh đang dùng làm vỡ ảnh trên site.
    let used: MediaUsage | null = null;
    try {
      used = await apiFetch<MediaUsage>(`/media/usage?${new URLSearchParams({ path: file.path }).toString()}`);
    } catch {
      used = null;
    }
    const warning = used?.used
      ? `⚠️ ẢNH ĐANG ĐƯỢC DÙNG — xoá sẽ làm vỡ ảnh ở:\n${describeUsage(used).map((l) => `• ${l}`).join("\n")}\n\n`
      : used
        ? ""
        : "(Không kiểm tra được ảnh có đang được dùng hay không.)\n\n";
    if (!confirm(`${warning}Xoá "${file.fileName}"? Không thể hoàn tác.`)) return;
    setError(null);
    try {
      const query = new URLSearchParams({ path: file.path });
      if (activeSource !== LOCAL_SOURCE) query.set("storageProviderId", activeSource);
      await apiFetch(`/media?${query.toString()}`, { method: "DELETE" });
      if (selected?.path === file.path) setSelected(null);
      loadFiles();
      loadFilterOptions();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Có lỗi xảy ra");
    }
  }

  function togglePick(file: MediaFile) {
    setPicked((prev) => {
      const next = new Map(prev);
      if (next.has(file.path)) next.delete(file.path);
      else next.set(file.path, file);
      return next;
    });
  }

  function pickCurrentPage() {
    setPicked((prev) => {
      const next = new Map(prev);
      for (const f of items) if (isWatermarkable(f.mimeType)) next.set(f.path, f);
      return next;
    });
  }

  // Gom mọi trang của kết quả hiện tại (theo bộ lọc q + tab nguồn) — phục vụ "chèn watermark toàn bộ".
  async function pickAllResults() {
    setSelectingAll(true);
    setError(null);
    try {
      const all: MediaFile[] = [];
      for (let p = 1; ; p++) {
        const query = new URLSearchParams({ page: String(p), limit: String(MAX_LIST_LIMIT) });
        setListQuery(query);
        const res = await apiFetch<MediaFileListResponse>(`/media?${query.toString()}`);
        all.push(...res.items);
        if (res.items.length < MAX_LIST_LIMIT || all.length >= res.total) break;
      }
      setPicked(new Map(all.filter((f) => isWatermarkable(f.mimeType)).map((f) => [f.path, f])));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không tải được danh sách");
    } finally {
      setSelectingAll(false);
    }
  }

  function exitSelectMode() {
    setSelectMode(false);
    setPicked(new Map());
  }

  function handleWatermarkDone(results: WatermarkItemResult[], mode: WatermarkMode) {
    const ok = results.filter((r) => r.ok).length;
    const failed = results.length - ok;
    setMessage(
      `${mode === "overwrite" ? "Đã ghi đè watermark" : "Đã tạo bản sao có watermark"} cho ${ok} ảnh` +
        (failed ? ` (${failed} lỗi/bỏ qua)` : "") +
        ".",
    );
    if (mode === "overwrite") setCacheBust(Date.now());
    else setPage(1);
    setSelected(null);
    setPicked(new Map());
    loadFiles();
  }

  async function handleCopyUrl(file: MediaFile) {
    await navigator.clipboard.writeText(absoluteUrl(file.url));
    setMessage(`Đã copy URL: ${file.fileName}`);
    setTimeout(() => setMessage(null), 2000);
  }

  const totalPages = Math.max(Math.ceil(total / PAGE_SIZE), 1);

  if (loading || !user) {
    return <div className="px-8 py-16 text-center text-sm text-zinc-400">Đang tải...</div>;
  }
  if (!user.permissionKeys?.includes(PERMISSIONS.MEDIA_MANAGE)) {
    return <ForbiddenPage />;
  }

  return (
    <div className="flex w-full flex-col gap-4 px-4 py-6 sm:px-8 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">Thư viện Media</h1>
          <p className="text-sm text-zinc-500">
            Quản lý ảnh đã tải lên (uploads/posts/yyyy/mm/dd) — tương tự Media Library của WordPress.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
        >
          ⚙ Cài đặt watermark
        </button>
        <button
          type="button"
          onClick={() => setCleanupOpen(true)}
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
        >
          🧹 Dọn ảnh không dùng
        </button>
        <button
          type="button"
          onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
        >
          {selectMode ? "Thoát chọn nhiều" : "☑ Chọn nhiều / Watermark"}
        </button>
        <label className="w-fit cursor-pointer rounded-md bg-[#1d3557] px-4 py-2 text-sm font-medium text-white hover:bg-[#16294a]">
          {uploading ? "Đang tải lên..." : "＋ Tải tệp lên"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            onChange={handleUpload}
            disabled={uploading}
            className="hidden"
          />
        </label>
        {autoWm?.enabled && (
          <label className="flex w-full items-center justify-end gap-1.5 text-xs text-zinc-500">
            <span className="rounded bg-[#1d3557]/10 px-1.5 py-0.5 text-[#1d3557]">
              Tự chèn watermark: {autoWm.presetName}
            </span>
            <input type="checkbox" checked={skipWatermark} onChange={(e) => setSkipWatermark(e.target.checked)} />
            Không chèn cho lần tải này
          </label>
        )}
        </div>
      </div>

      <ErrorBanner message={error} />
      <SuccessBanner message={message} />

      {selectMode && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-[#1d3557]/30 bg-[#1d3557]/5 px-3 py-2 text-sm">
          <span className="font-medium text-[#1d3557]">Đã chọn {picked.size} ảnh</span>
          <button type="button" onClick={pickCurrentPage} className="rounded px-2 py-1 text-zinc-700 hover:bg-white">
            Chọn cả trang này
          </button>
          <button
            type="button"
            onClick={pickAllResults}
            disabled={selectingAll}
            className="rounded px-2 py-1 text-zinc-700 hover:bg-white disabled:opacity-50"
          >
            {selectingAll ? "Đang gom..." : `Chọn tất cả kết quả (${total})`}
          </button>
          {picked.size > 0 && (
            <button type="button" onClick={() => setPicked(new Map())} className="rounded px-2 py-1 text-zinc-500 hover:bg-white">
              Bỏ chọn
            </button>
          )}
          <button
            type="button"
            onClick={() => setWatermarkFiles(Array.from(picked.values()))}
            disabled={picked.size === 0}
            className="ml-auto rounded-md bg-[#1d3557] px-3 py-1.5 font-medium text-white hover:bg-[#16294a] disabled:opacity-40"
          >
            Chèn watermark ({picked.size})
          </button>
          <span className="w-full text-xs text-zinc-500">Ảnh GIF không hỗ trợ watermark nên không chọn được.</span>
        </div>
      )}

      <div className="flex gap-1 border-b border-zinc-200">
        <button
          type="button"
          onClick={() => handleTabChange(LOCAL_SOURCE)}
          className={`px-3 py-1.5 text-sm font-medium ${
            activeSource === LOCAL_SOURCE
              ? "border-b-2 border-[#1d3557] text-[#1d3557]"
              : "text-zinc-500 hover:text-zinc-700"
          }`}
        >
          Local
        </button>
        {targets.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => handleTabChange(t.id)}
            className={`px-3 py-1.5 text-sm font-medium ${
              activeSource === t.id
                ? "border-b-2 border-[#1d3557] text-[#1d3557]"
                : "text-zinc-500 hover:text-zinc-700"
            }`}
          >
            {t.type}
          </button>
        ))}
      </div>

      <form onSubmit={handleSearch} className="flex gap-2">
        <input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Tìm theo tên tệp..."
          className="flex-1 max-w-sm rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-[#1d3557] focus:ring-1 focus:ring-[#1d3557]"
        />
        <button
          type="submit"
          className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
        >
          Tìm
        </button>
        {q && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              setSearchInput("");
              setPage(1);
            }}
            className="rounded-md px-3 py-2 text-sm text-zinc-500 hover:bg-zinc-100"
          >
            Xoá lọc
          </button>
        )}
      </form>

      {filterOptions && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select
            value={filters.month}
            onChange={(e) => updateFilter("month", e.target.value)}
            className="rounded-md border border-zinc-300 px-2 py-1.5"
          >
            <option value="">Mọi tháng</option>
            {filterOptions.months.map((m) => (
              <option key={m.value} value={m.value}>
                Tháng {m.value.slice(5)}/{m.value.slice(0, 4)} ({m.count})
              </option>
            ))}
          </select>
          <select
            value={filters.type}
            onChange={(e) => updateFilter("type", e.target.value)}
            className="rounded-md border border-zinc-300 px-2 py-1.5"
          >
            <option value="">Mọi loại file</option>
            {filterOptions.types.map((t) => (
              <option key={t.value} value={t.value}>
                {t.value.toUpperCase()} ({t.count})
              </option>
            ))}
          </select>
          <select
            value={filters.uploadedById}
            onChange={(e) => updateFilter("uploadedById", e.target.value)}
            className="rounded-md border border-zinc-300 px-2 py-1.5"
          >
            <option value="">Mọi người tải lên</option>
            {filterOptions.uploaders.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName} ({u.count})
              </option>
            ))}
            {filterOptions.noUploaderCount > 0 && (
              <option value="none">Không rõ người tải ({filterOptions.noUploaderCount})</option>
            )}
          </select>
          {(filters.month || filters.type || filters.uploadedById) && (
            <button
              type="button"
              onClick={() => {
                setFilters({ month: "", type: "", uploadedById: "" });
                setPage(1);
              }}
              className="rounded-md px-3 py-1.5 text-zinc-500 hover:bg-zinc-100"
            >
              Bỏ lọc
            </button>
          )}
          <span className="text-zinc-400">{total.toLocaleString("vi-VN")} ảnh</span>
        </div>
      )}

      {fetching ? (
        <p className="px-4 py-10 text-center text-sm text-zinc-400">Đang tải...</p>
      ) : items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 px-4 py-10 text-center text-sm text-zinc-400">
          {q ? "Không tìm thấy tệp nào khớp." : 'Chưa có tệp media nào — bấm "Tải tệp lên" để bắt đầu.'}
        </p>
      ) : (
        // Grid ảnh thumbnail cùng kích thước (aspect-square + object-cover) kiểu WordPress —
        // bấm vào mở modal xem chi tiết thay vì panel bên cạnh.
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {items.map((file) => (
            <button
              key={file.path}
              type="button"
              onClick={() => {
                if (!selectMode) setSelected(file);
                else if (isWatermarkable(file.mimeType)) togglePick(file);
              }}
              className={`group relative flex aspect-square overflow-hidden rounded-md border bg-zinc-100 transition-colors hover:border-[#1d3557] ${
                picked.has(file.path) ? "border-[#1d3557] ring-2 ring-[#1d3557]" : "border-zinc-200"
              } ${selectMode && !isWatermarkable(file.mimeType) ? "cursor-not-allowed opacity-40" : ""}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imgSrc(file)}
                alt={file.fileName}
                className="h-full w-full object-cover transition-transform group-hover:scale-105"
              />
              {selectMode && isWatermarkable(file.mimeType) && (
                <span
                  className={`absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded border text-xs font-bold ${
                    picked.has(file.path)
                      ? "border-[#1d3557] bg-[#1d3557] text-white"
                      : "border-zinc-400 bg-white/90 text-transparent"
                  }`}
                >
                  ✓
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 py-2 text-sm">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(p - 1, 1))}
            disabled={page <= 1}
            className="rounded-md px-3 py-1.5 text-zinc-600 hover:bg-zinc-100 disabled:opacity-40"
          >
            ‹ Trước
          </button>
          <span className="text-zinc-500">
            Trang {page} / {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
            disabled={page >= totalPages}
            className="rounded-md px-3 py-1.5 text-zinc-600 hover:bg-zinc-100 disabled:opacity-40"
          >
            Sau ›
          </button>
        </div>
      )}

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="flex w-full max-w-3xl flex-col gap-4 overflow-hidden rounded-lg bg-white p-4 sm:flex-row"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-1 items-center justify-center overflow-hidden rounded-md bg-zinc-100 sm:max-w-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imgSrc(selected)}
                alt={selected.fileName}
                className="max-h-[70vh] w-full object-contain"
              />
            </div>
            <div className="flex w-full flex-col gap-3 sm:w-64">
              <div className="flex items-start justify-between gap-2">
                <p className="break-words text-sm font-medium text-zinc-900">{selected.fileName}</p>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Đóng"
                  className="flex-none rounded px-1.5 py-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                >
                  ✕
                </button>
              </div>
              <dl className="flex flex-col gap-1 text-xs text-zinc-500">
                <div className="flex justify-between">
                  <dt>Dung lượng</dt>
                  <dd>{formatFileSize(selected.sizeBytes)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Loại</dt>
                  <dd>{selected.mimeType}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Ngày tải lên</dt>
                  <dd>{new Date(selected.createdAt).toLocaleString("vi-VN")}</dd>
                </div>
                {selected.uploadedBy && (
                  <div className="flex justify-between">
                    <dt>Người tải</dt>
                    <dd>{selected.uploadedBy.displayName}</dd>
                  </div>
                )}
              </dl>
              <p className="break-all text-xs text-zinc-400">{selected.path}</p>
              <div className="flex flex-col gap-1 rounded-md bg-zinc-50 p-2 text-xs">
                <span className="font-medium text-zinc-700">Đang dùng ở</span>
                {!selectedUsage ? (
                  <span className="text-zinc-400">Đang kiểm tra...</span>
                ) : !selectedUsage.data ? (
                  <span className="text-zinc-400">Không kiểm tra được.</span>
                ) : !selectedUsage.data.used ? (
                  <span className="text-emerald-700">Không nơi nào dùng ảnh này.</span>
                ) : (
                  <ul className="flex max-h-32 flex-col gap-0.5 overflow-y-auto text-zinc-600">
                    {selectedUsage.data.posts.map((p) => (
                      <li key={p.id}>
                        <a href={`/admin/posts/${p.id}`} className="text-[#1d3557] hover:underline">
                          {p.title}
                        </a>{" "}
                        <span className="text-zinc-400">({p.status})</span>
                      </li>
                    ))}
                    {describeUsage({ ...selectedUsage.data, posts: [] }).map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                )}
              </div>
              {isWatermarkable(selected.mimeType) && (
                <button
                  type="button"
                  onClick={() => setWatermarkFiles([selected])}
                  className="mt-auto rounded-md bg-[#1d3557] px-2 py-1.5 text-xs font-medium text-white hover:bg-[#16294a]"
                >
                  Chèn watermark
                </button>
              )}
              <div className={`${isWatermarkable(selected.mimeType) ? "" : "mt-auto "}flex gap-2`}>
                <button
                  type="button"
                  onClick={() => handleCopyUrl(selected)}
                  className="flex-1 rounded-md border border-zinc-300 px-2 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                >
                  Copy URL
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(selected)}
                  className="flex-1 rounded-md border border-red-200 px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                >
                  Xoá
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {cleanupOpen && (
        <MediaCleanupModal
          storageProviderId={activeSource !== LOCAL_SOURCE ? activeSource : undefined}
          onClose={() => setCleanupOpen(false)}
          onDeleted={(count) => {
            setMessage(`Đã dọn ${count} ảnh không dùng.`);
            setPage(1);
            loadFiles();
            loadFilterOptions();
          }}
        />
      )}

      {settingsOpen && (
        <WatermarkSettingsModal onClose={() => setSettingsOpen(false)} onSaved={loadAutoWm} />
      )}

      {watermarkFiles && (
        <WatermarkModal
          files={watermarkFiles}
          storageProviderId={activeSource !== LOCAL_SOURCE ? activeSource : undefined}
          onClose={() => setWatermarkFiles(null)}
          onDone={handleWatermarkDone}
        />
      )}
    </div>
  );
}

// Mô tả nơi đang dùng ảnh (trừ bài viết — hiện riêng dạng link) cho modal chi tiết + hộp xác nhận xoá.
function describeUsage(u: MediaUsage): string[] {
  const lines: string[] = [];
  if (u.posts.length) lines.push(`Bài viết: ${u.posts.map((p) => p.title).join(", ")}`);
  if (u.sliders.length) lines.push(`Slider: ${u.sliders.map((s) => s.title).join(", ")}`);
  if (u.widgets.length) lines.push(`Widget: ${u.widgets.map((w) => w.title || "(không tiêu đề)").join(", ")}`);
  if (u.settings.length) lines.push(`Cài đặt: ${u.settings.join(", ")}`);
  if (u.users.length) lines.push(`Avatar của: ${u.users.map((x) => x.displayName).join(", ")}`);
  if (u.comments) lines.push(`${u.comments} bình luận`);
  if (u.profileMessages) lines.push(`${u.profileMessages} lời nhắn hồ sơ`);
  return lines;
}
