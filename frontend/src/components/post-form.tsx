"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import type { Category, PostDetail, PostStatus, Tag } from "@/lib/types";
import { ErrorBanner, FormField, Skeleton, SuccessBanner } from "@/components/ui";
import { RichTextEditor } from "@/components/rich-text-editor";
import { ImageUploadField } from "@/components/image-upload-field";
import { SeoPanel } from "@/components/seo-panel";
import { DownloadConfigPanel } from "@/components/download-config-panel";
import { usePostAutosave } from "@/lib/use-post-autosave";

const STATUS_LABEL: Record<PostStatus, string> = {
  DRAFT: "Nháp",
  PENDING_REVIEW: "Chờ duyệt",
  PUBLISHED: "Xuất bản",
  HIDDEN: "Đã ẩn",
};

export interface PostFormValues {
  title: string;
  slug: string;
  excerpt: string;
  thumbnailUrl: string;
  categoryId: string;
  tagIds: string[];
  contentHtml: string;
  status: PostStatus;
  metaTitle: string;
  metaDescription: string;
  ogImageUrl: string;
  canonicalUrl: string;
  jsonLd: string;
}

// Các trường được tự lưu nháp (usePostAutosave) — không gồm status (đổi qua nút Lưu/Xuất bản).
type DraftValues = Omit<PostFormValues, "status">;

// Form CRUD bài viết dùng chung cho trang tạo mới và chỉnh sửa — WYSIWYG Tiptap + SEO panel (Phase 2.1).
export function PostForm({
  initial,
  onSubmit,
}: {
  initial?: Partial<PostDetail>;
  onSubmit: (values: PostFormValues) => Promise<void>;
}) {
  // null = đang tải — hiện Skeleton thay vì "— Không chọn —"/không có tag, tránh hiểu nhầm bài chưa có
  // danh mục/tag trong lúc chờ API.
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [tags, setTags] = useState<Tag[] | null>(null);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [excerpt, setExcerpt] = useState(initial?.excerpt ?? "");
  const [thumbnailUrl, setThumbnailUrl] = useState(initial?.thumbnailUrl ?? "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [tagIds, setTagIds] = useState<string[]>(
    initial?.tags?.map((t) => t.id) ?? [],
  );
  const [contentHtml, setContentHtml] = useState(initial?.contentHtml ?? "");
  const [status, setStatus] = useState<PostStatus>(initial?.status ?? "DRAFT");
  const [metaTitle, setMetaTitle] = useState(initial?.metaTitle ?? "");
  const [metaDescription, setMetaDescription] = useState(initial?.metaDescription ?? "");
  const [ogImageUrl, setOgImageUrl] = useState(initial?.ogImageUrl ?? "");
  const [canonicalUrl, setCanonicalUrl] = useState(initial?.canonicalUrl ?? "");
  const [jsonLd, setJsonLd] = useState(initial?.jsonLd ?? "");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [creatingTag, setCreatingTag] = useState(false);

  const draftValues: DraftValues = useMemo(
    () => ({
      title,
      slug,
      excerpt,
      thumbnailUrl,
      categoryId,
      tagIds,
      contentHtml,
      metaTitle,
      metaDescription,
      ogImageUrl,
      canonicalUrl,
      jsonLd,
    }),
    [title, slug, excerpt, thumbnailUrl, categoryId, tagIds, contentHtml, metaTitle, metaDescription, ogImageUrl, canonicalUrl, jsonLd],
  );
  // Bản đang có trên server — lúc mở form, cập nhật lại sau mỗi lần lưu thành công.
  const [baseline, setBaseline] = useState<DraftValues>(draftValues);
  const autosave = usePostAutosave({ postId: initial?.id, values: draftValues, baseline });
  // RichTextEditor chỉ đọc "value" lúc khởi tạo — đổi key để nạp lại nội dung khi khôi phục nháp.
  const [editorKey, setEditorKey] = useState(0);

  function restoreDraft() {
    const v = autosave.acceptDraft();
    if (!v) return;
    setTitle(v.title);
    setSlug(v.slug);
    setExcerpt(v.excerpt);
    setThumbnailUrl(v.thumbnailUrl);
    setCategoryId(v.categoryId);
    setTagIds(v.tagIds);
    setContentHtml(v.contentHtml);
    setMetaTitle(v.metaTitle);
    setMetaDescription(v.metaDescription);
    setOgImageUrl(v.ogImageUrl);
    setCanonicalUrl(v.canonicalUrl);
    setJsonLd(v.jsonLd);
    setEditorKey((k) => k + 1);
  }

  const draftOlderThanServer =
    autosave.pendingDraft && initial?.updatedAt
      ? new Date(autosave.pendingDraft.savedAt) < new Date(initial.updatedAt)
      : false;

  useEffect(() => {
    apiFetch<Category[]>("/categories").then(setCategories).catch(() => setCategories([]));
    apiFetch<Tag[]>("/tags").then(setTags).catch(() => setTags([]));
  }, []);

  function toggleTag(tagId: string) {
    setTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    );
  }

  // Nhập tên tag rồi Enter — nếu trùng tag có sẵn (không phân biệt hoa/thường) thì chọn luôn,
  // nếu chưa có thì tạo mới qua POST /tags (yêu cầu quyền post.publish, giống categories — tránh
  // spam taxonomy từ tài khoản chỉ có quyền post.create).
  async function handleAddTag() {
    const name = tagInput.trim();
    if (!name) return;
    const existing = tags?.find((t) => t.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      if (!tagIds.includes(existing.id)) setTagIds((prev) => [...prev, existing.id]);
      setTagInput("");
      return;
    }
    setCreatingTag(true);
    setError(null);
    try {
      const created = await apiFetch<Tag>("/tags", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      setTags((prev) => [...(prev ?? []), created]);
      setTagIds((prev) => [...prev, created.id]);
      setTagInput("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể tạo tag mới");
    } finally {
      setCreatingTag(false);
    }
  }

  async function submitWithStatus(targetStatus: PostStatus) {
    setError(null);
    setMessage(null);

    if (title.trim().length < 3) {
      setError("Tiêu đề phải có ít nhất 3 ký tự");
      return;
    }
    if (contentHtml.trim().length === 0) {
      setError("Nội dung không được để trống");
      return;
    }
    if (jsonLd.trim()) {
      try {
        JSON.parse(jsonLd);
      } catch {
        setError("JSON-LD tuỳ chỉnh không phải JSON hợp lệ — kiểm tra lại cú pháp.");
        return;
      }
    }

    setSaving(true);
    try {
      await onSubmit({
        title,
        slug,
        excerpt,
        thumbnailUrl,
        categoryId,
        tagIds,
        contentHtml,
        status: targetStatus,
        metaTitle,
        metaDescription,
        ogImageUrl,
        canonicalUrl,
        jsonLd,
      });
      setStatus(targetStatus);
      setBaseline(draftValues);
      autosave.clearDraft();
      setMessage("Đã lưu bài viết.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Có lỗi xảy ra");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ErrorBanner message={error} />
      <SuccessBanner message={message} />
      {autosave.pendingDraft && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span className="flex-1">
            Có bản nháp tự lưu lúc{" "}
            <strong>{new Date(autosave.pendingDraft.savedAt).toLocaleString("vi-VN")}</strong> chưa được lưu lên máy chủ.
            {draftOlderThanServer && " Lưu ý: bài trên máy chủ đã được cập nhật SAU thời điểm này."}
          </span>
          <button
            type="button"
            onClick={restoreDraft}
            className="rounded-md bg-amber-600 px-3 py-1 text-xs font-medium text-white hover:bg-amber-700"
          >
            Khôi phục
          </button>
          <button
            type="button"
            onClick={autosave.discardDraft}
            className="rounded-md px-3 py-1 text-xs text-amber-800 hover:bg-amber-100"
          >
            Bỏ bản nháp
          </button>
        </div>
      )}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="flex flex-1 flex-col gap-4">
          <FormField
            label="Tiêu đề"
            required
            minLength={3}
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <FormField
            label="Slug (để trống để tự sinh từ tiêu đề)"
            maxLength={220}
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />
          <label className="flex flex-col gap-1.5 text-sm text-zinc-700">
            Tóm tắt
            <textarea
              value={excerpt}
              maxLength={500}
              onChange={(e) => setExcerpt(e.target.value)}
              rows={2}
              className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1d3557] focus:ring-1 focus:ring-[#1d3557]"
            />
          </label>
          {/* KHÔNG dùng <label> bọc RichTextEditor — RichTextEditor chứa nhiều <input> thật (màu chữ,
              màu nền, nhập tài liệu). Nếu bọc trong <label>, trình duyệt tự coi input ĐẦU TIÊN trong
              cây DOM là "control được gán nhãn": bấm vào BẤT KỲ đâu trong vùng soạn thảo (kể cả không
              phải chính input đó) sẽ khiến trình duyệt tự chuyển focus sang input ẩn đó — rớt
              caret/selection khỏi editor ngay khi vừa bấm vào, người dùng thấy như bị "undo". Đã xác
              minh qua test độc lập: click vào <div contenteditable> trong <label> bao 1 <input> luôn
              kích hoạt "focusin" sang input dù không click trực tiếp vào nó. */}
          <div className="flex flex-col gap-1.5 text-sm text-zinc-700">
            <span className="flex items-center justify-between">
              Nội dung
              {autosave.lastSavedAt && autosave.dirty && (
                <span className="text-xs text-zinc-400">
                  Đã tự lưu nháp trên máy lúc {autosave.lastSavedAt.toLocaleTimeString("vi-VN")}
                </span>
              )}
            </span>
            <RichTextEditor key={editorKey} value={contentHtml} onChange={setContentHtml} />
          </div>
        </div>

        <div className="flex w-full flex-col gap-4 lg:w-80 lg:flex-none">
          <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Xuất bản
            </p>
            <p className="text-sm text-zinc-600">
              Trạng thái hiện tại: <span className="font-medium">{STATUS_LABEL[status]}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => submitWithStatus("DRAFT")}
                disabled={saving}
                className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
              >
                Lưu nháp
              </button>
              <button
                type="button"
                onClick={() => submitWithStatus("PENDING_REVIEW")}
                disabled={saving}
                className="rounded-md border border-[#1d3557] px-3 py-1.5 text-sm font-medium text-[#1d3557] hover:bg-[#1d3557]/5 disabled:opacity-50"
              >
                Gửi duyệt
              </button>
              <button
                type="button"
                onClick={() => submitWithStatus("PUBLISHED")}
                disabled={saving}
                className="rounded-md bg-[#1d3557] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#16294a] disabled:opacity-50"
              >
                {saving ? "Đang lưu..." : "Xuất bản"}
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              Chỉ Admin/Super Moderator mới xuất bản được (quyền post.publish).
            </p>
            {initial?.slug &&
              (status === "PUBLISHED" ? (
                <a
                  href={`/bai-viet/${initial.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-[#1d3557] hover:underline"
                >
                  Xem bài viết →
                </a>
              ) : (
                <span
                  title="Chỉ xem được sau khi bài viết đã Xuất bản"
                  className="text-xs text-zinc-400"
                >
                  Xem bài viết (cần Xuất bản trước)
                </span>
              ))}
          </div>

          {categories === null ? (
            <div className="flex flex-col gap-1.5 text-sm text-zinc-700">
              Danh mục
              <Skeleton className="h-[38px]" />
            </div>
          ) : (
          <label className="flex flex-col gap-1.5 text-sm text-zinc-700">
            Danh mục
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1d3557] focus:ring-1 focus:ring-[#1d3557]"
            >
              <option value="">— Không chọn —</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          )}

          <div className="flex flex-col gap-1.5 text-sm text-zinc-700">
            Tag
            {tags === null && (
              <div className="flex flex-wrap gap-1.5">
                {["w-14", "w-20", "w-16", "w-24"].map((w) => (
                  <Skeleton key={w} className={`h-6 rounded-full ${w}`} />
                ))}
              </div>
            )}
            {tags && tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t) => {
                  const active = tagIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTag(t.id)}
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "border-[#1d3557] bg-[#1d3557] text-white"
                          : "border-zinc-300 text-zinc-600 hover:border-[#1d3557] hover:text-[#1d3557]"
                      }`}
                    >
                      {t.name}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex gap-1.5">
              <input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                placeholder="Nhập tên tag mới rồi Enter..."
                disabled={creatingTag}
                className="flex-1 rounded-md border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 outline-none focus:border-[#1d3557] focus:ring-1 focus:ring-[#1d3557] disabled:opacity-50"
              />
              <button
                type="button"
                onClick={handleAddTag}
                disabled={creatingTag || !tagInput.trim()}
                className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
              >
                {creatingTag ? "..." : "Thêm"}
              </button>
            </div>
          </div>

          <ImageUploadField
            label="Ảnh đại diện"
            value={thumbnailUrl}
            onChange={setThumbnailUrl}
          />

          <SeoPanel
            metaTitle={metaTitle}
            onMetaTitleChange={setMetaTitle}
            metaDescription={metaDescription}
            onMetaDescriptionChange={setMetaDescription}
            canonicalUrl={canonicalUrl}
            onCanonicalUrlChange={setCanonicalUrl}
            fallbackTitle={title}
            fallbackDescription={excerpt}
            previewPath={`/bai-viet/${slug || "duong-dan-bai-viet"}`}
          />

          <ImageUploadField label="Ảnh OG (chia sẻ mạng xã hội)" value={ogImageUrl} onChange={setOgImageUrl} />

          <label className="flex flex-col gap-1.5 text-sm text-zinc-700">
            JSON-LD tuỳ chỉnh (nâng cao)
            <textarea
              value={jsonLd}
              onChange={(e) => setJsonLd(e.target.value)}
              rows={4}
              placeholder='Để trống = tự sinh (schema.org/Article). Nhập JSON hợp lệ để ghi đè, vd: {"@context":"https://schema.org",...}'
              className="rounded-md border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 outline-none focus:border-[#1d3557] focus:ring-1 focus:ring-[#1d3557]"
            />
            <span className="text-xs text-zinc-400">
              Dữ liệu có cấu trúc cho Google (rich snippet) — để trống thì hệ thống tự tạo từ tiêu
              đề/tóm tắt/ảnh đại diện/tác giả.
            </span>
          </label>

          <DownloadConfigPanel postId={initial?.id} />
        </div>
      </div>
    </div>
  );
}

// Khung giữ chỗ cho trang Chỉnh sửa bài viết trong lúc tải bài (GET /posts/admin/:id) — cùng bố cục 2
// cột với PostForm để trang không nhảy layout khi dữ liệu về; cột phải có đủ các thẻ Xuất bản, Danh
// mục, Tag, Ảnh đại diện, SEO, Download Config.
export function PostFormSkeleton() {
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start" aria-busy="true" aria-label="Đang tải bài viết">
      <div className="flex flex-1 flex-col gap-4">
        {["Tiêu đề", "Slug"].map((label) => (
          <div key={label} className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-[42px]" />
          </div>
        ))}
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-16" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-11" />
          <Skeleton className="h-96" />
        </div>
      </div>

      <div className="flex w-full flex-col gap-4 lg:w-80 lg:flex-none">
        <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-4 w-44" />
          <div className="flex gap-2">
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-8 w-20" />
          </div>
          <Skeleton className="h-3 w-full" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-[38px]" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-10" />
          <div className="flex flex-wrap gap-1.5">
            {["w-14", "w-20", "w-16"].map((w) => (
              <Skeleton key={w} className={`h-6 rounded-full ${w}`} />
            ))}
          </div>
          <Skeleton className="h-8" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-36" />
          <Skeleton className="h-8 w-20" />
        </div>
        <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3">
          <Skeleton className="h-3 w-10" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-9" />
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-20" />
        </div>
        <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-12" />
        </div>
      </div>
    </div>
  );
}

