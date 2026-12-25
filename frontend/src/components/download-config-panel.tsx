"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import { formatFileSize } from "@/lib/format";
import { useAuth } from "@/context/auth-context";
import { PERMISSIONS } from "@/lib/permissions";
import type { CloudFile, DownloadLinkPublic, StorageProvider } from "@/lib/types";
import { Skeleton } from "@/components/ui";

// Link dự phòng Admin tạo để gửi member bị lỗi link tải/link die giữa đường — không trừ $P, không
// ghi lịch sử (dùng lại adminBypassUnlock, xem download-link.controller.ts), chỉ khác public ở
// thời hạn dài hơn (12h thay vì 10 phút) để đủ thời gian member tải lại cả file lớn.
const STANDBY_LINK_EXPIRES_SECONDS = 12 * 60 * 60;

// "Download Config" — cấu hình link tải trả phí gắn theo bài viết (Cloud Storage + Key File + @Cash),
// khớp bố cục trang quản trị v1 cũ. Hỗ trợ NHIỀU link/bài (đổi thiết kế — trước đây chỉ 1 link
// "chính"/bài) — mỗi link là 1 hàng, mở rộng sửa/lưu/xoá riêng, giống WidgetEditPanel.
export function DownloadConfigPanel({ postId }: { postId?: string }) {
  const [providers, setProviders] = useState<StorageProvider[]>([]);
  // null = đang tải lần đầu — hiện Skeleton thay vì "Chưa có link tải nào" trong lúc chờ API.
  const [links, setLinks] = useState<DownloadLinkPublic[] | null>(null);
  const [editingId, setEditingId] = useState<string | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    if (!postId) return;
    apiFetch<DownloadLinkPublic[]>(`/posts/${postId}/download-links`)
      .then(setLinks)
      .catch(() => setLinks([]));
  }, [postId]);

  useEffect(() => {
    apiFetch<StorageProvider[]>("/storage-providers")
      .then((all) => setProviders(all.filter((p) => p.type !== "MAILJET")))
      .catch(() => setProviders([]));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  async function handleDelete(link: DownloadLinkPublic) {
    if (!confirm(`Xoá link tải "${link.label}"?`)) return;
    setError(null);
    try {
      await apiFetch(`/download-links/${link.id}`, { method: "DELETE" });
      if (editingId === link.id) setEditingId(null);
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Có lỗi xảy ra");
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-zinc-200 p-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Download Config</p>
        {postId && (
          <button
            type="button"
            onClick={() => setEditingId("new")}
            className="text-xs font-medium text-[#1d3557] hover:underline"
          >
            + Thêm link tải
          </button>
        )}
      </div>

      {!postId ? (
        <p className="text-xs text-zinc-400">Lưu bài viết trước để cấu hình link tải.</p>
      ) : (
        <>
          {error && <p className="text-xs text-red-600">{error}</p>}

          {links === null && (
            <div className="flex flex-col gap-2" aria-busy="true">
              {[0, 1].map((i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          )}

          {links?.length === 0 && editingId !== "new" && (
            <p className="text-xs text-zinc-400">Chưa có link tải nào cho bài viết này.</p>
          )}

          {links?.map((link) =>
            editingId === link.id ? (
              <DownloadLinkForm
                key={link.id}
                postId={postId}
                link={link}
                lockMain={link.isMain}
                providers={providers}
                onCancel={() => setEditingId(null)}
                onSaved={() => {
                  setEditingId(null);
                  reload();
                }}
              />
            ) : (
              <div key={link.id} className="flex flex-col gap-2 rounded-md border border-zinc-200 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-zinc-800">{link.label}</p>
                    {links.length > 1 && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${link.isMain ? "bg-[#1d3557] text-white" : "bg-zinc-100 text-zinc-500"}`}
                      >
                        {link.isMain ? "Main" : "Tuỳ chọn"}
                      </span>
                    )}
                    <p className="truncate font-mono text-xs text-zinc-400">
                      {link.objectKey} · {link.priceP > 0 ? `${link.priceP} $P` : "Miễn phí"}
                    </p>
                  </div>
                  <div className="flex flex-none items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditingId(link.id)}
                      className="rounded px-2 py-0.5 text-xs font-medium text-[#1d3557] hover:bg-zinc-100"
                    >
                      Sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(link)}
                      className="rounded px-2 py-0.5 text-xs font-medium text-red-600 hover:bg-zinc-100"
                    >
                      Xoá
                    </button>
                  </div>
                </div>
                <StandbyLinkBox link={link} />
              </div>
            ),
          )}

          {editingId === "new" && (
            <DownloadLinkForm
              postId={postId}
              link={null}
              lockMain={links?.length === 0}
              providers={providers}
              onCancel={() => setEditingId(null)}
              onSaved={() => {
                setEditingId(null);
                reload();
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

function DownloadLinkForm({
  postId,
  link,
  lockMain,
  providers,
  onCancel,
  onSaved,
}: {
  postId: string;
  link: DownloadLinkPublic | null;
  // true = link đang là chính (hoặc là link đầu tiên): không bỏ tick được, muốn đổi thì tick link khác.
  lockMain: boolean;
  providers: StorageProvider[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  // Sửa link: chọn sẵn đúng provider đã lưu (trước đây luôn lấy provider mặc định — R2 — nên
  // form hiện sai và bấm lưu lại sẽ ghi đè mất provider thật). Tạo mới / chưa chọn: provider mặc
  // định — tính lúc render vì danh sách providers tải bất đồng bộ, có thể về sau khi form đã mở.
  const [selectedProviderId, setStorageProviderId] = useState(link?.storageProviderId ?? "");
  const storageProviderId =
    selectedProviderId || providers.find((p) => p.isDefault)?.id || providers[0]?.id || "";
  const [objectKey, setObjectKey] = useState(link?.objectKey ?? "");
  const [priceP, setPriceP] = useState(link?.priceP ?? 0);
  const [label, setLabel] = useState(link && link.label !== link.objectKey ? link.label : "");
  const [sizeBytes, setSizeBytes] = useState<number | null>(link?.sizeBytes ?? null);
  const [isMain, setIsMain] = useState(lockMain);
  const [saving, setSaving] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Tự động dò dung lượng thật từ bucket thay vì bắt admin gõ tay — khớp đúng object key đã nhập,
  // tránh tình trạng quên nhập nên "Dung lượng" luôn hiện "—" ở trang chi tiết bài viết.
  async function handleDetectSize() {
    if (!storageProviderId || !objectKey.trim()) {
      setError("Chọn Cloud Storage và nhập Key File trước khi dò dung lượng.");
      return;
    }
    setError(null);
    setDetecting(true);
    try {
      const files = await apiFetch<CloudFile[]>(`/storage-providers/${storageProviderId}/files`);
      const match = files.find((f) => f.key === objectKey.trim());
      if (!match) {
        setError("Không tìm thấy file này trong bucket — kiểm tra lại Key File.");
        return;
      }
      setSizeBytes(match.sizeBytes);
      setMessage(`Đã dò được dung lượng: ${formatFileSize(match.sizeBytes)}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Có lỗi xảy ra khi dò dung lượng");
    } finally {
      setDetecting(false);
    }
  }

  async function handleSave() {
    setError(null);
    setMessage(null);
    if (!storageProviderId) {
      setError("Chưa có Storage Provider nào — tạo ở Admin > Cài đặt Storage trước.");
      return;
    }
    if (!objectKey.trim()) {
      setError("Key File không được để trống");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        label: label.trim() || objectKey.trim(),
        storageProviderId,
        objectKey: objectKey.trim(),
        sizeBytes: sizeBytes ?? undefined,
        priceP,
        isMain: lockMain || isMain,
      };
      if (link) {
        await apiFetch(`/download-links/${link.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/posts/${postId}/download-links`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Có lỗi xảy ra");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-[#1d3557]/30 bg-[#1d3557]/5 p-3">
      <label className="flex flex-col gap-1 text-sm text-zinc-700">
        Tên hiển thị (để trống dùng Key File)
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1d3557] focus:ring-1 focus:ring-[#1d3557]"
        />
      </label>

      <label className="flex flex-col gap-1 text-sm text-zinc-700">
        Cloud Storage
        <select
          value={storageProviderId}
          onChange={(e) => setStorageProviderId(e.target.value)}
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1d3557] focus:ring-1 focus:ring-[#1d3557]"
        >
          <option value="">— Chọn provider —</option>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label} ({p.type})
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-sm text-zinc-700">
        Key File
        <input
          value={objectKey}
          onChange={(e) => setObjectKey(e.target.value)}
          placeholder="source-code/example.zip"
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1d3557] focus:ring-1 focus:ring-[#1d3557]"
        />
        <span className="text-xs text-zinc-400">Nhập object key/path tương ứng provider đã chọn.</span>
      </label>

      <label className="flex flex-col gap-1 text-sm text-zinc-700">
        Dung lượng (byte)
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            value={sizeBytes ?? ""}
            onChange={(e) => setSizeBytes(e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0))}
            placeholder="Chưa có — bấm Dò dung lượng hoặc nhập tay"
            className="flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1d3557] focus:ring-1 focus:ring-[#1d3557]"
          />
          <button
            type="button"
            onClick={handleDetectSize}
            disabled={detecting}
            className="rounded-md border border-zinc-300 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            {detecting ? "Đang dò..." : "Dò dung lượng"}
          </button>
        </div>
        <span className="text-xs text-zinc-400">
          {sizeBytes ? `≈ ${formatFileSize(sizeBytes)}` : "Hiển thị ở khối \"Dung lượng\" trang chi tiết bài viết — để trống sẽ hiện dấu \"—\"."}
        </span>
      </label>

      <label className="flex flex-col gap-1 text-sm text-zinc-700">
        $P
        <input
          type="number"
          min={0}
          value={priceP}
          onChange={(e) => setPriceP(Math.max(0, Number(e.target.value) || 0))}
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-[#1d3557] focus:ring-1 focus:ring-[#1d3557]"
        />
      </label>

      <label className="flex items-start gap-2 text-sm text-zinc-700">
        <input
          type="checkbox"
          checked={lockMain || isMain}
          disabled={lockMain}
          onChange={(e) => setIsMain(e.target.checked)}
          className="mt-1"
        />
        <span>
          Link chính (Main)
          <span className="block text-xs text-zinc-400">
            {lockMain
              ? "Muốn đổi link chính, hãy tick Main ở link khác."
              : "Không tick thì link nằm trong mục “Tuỳ chọn tải về”."}
          </span>
        </span>
      </label>

      {error && <p className="text-xs text-red-600">{error}</p>}
      {message && <p className="text-xs text-emerald-600">{message}</p>}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-md border border-[#1d3557] px-3 py-1.5 text-sm font-medium text-[#1d3557] hover:bg-[#1d3557]/5 disabled:opacity-50"
        >
          {saving ? "Đang lưu..." : "Lưu link tải"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-500 hover:bg-zinc-100"
        >
          Huỷ
        </button>
      </div>
    </div>
  );
}

// Link dự phòng (12h) để gửi member khi link tải gốc bị lỗi/đứt giữa đường — chỉ hiện với user có
// quyền download.bypass (khớp điều kiện nút ẩn "Admin Get Presigned Link" ở download-box.tsx).
// Gọi lại đúng endpoint admin-bypass hiện có, chỉ truyền thêm expiresInSeconds dài hơn mặc định
// 10 phút — không trừ $P, không ghi vào "Member đã tải"/lịch sử giao dịch của ai.
function StandbyLinkBox({ link }: { link: DownloadLinkPublic }) {
  const { user } = useAuth();
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<{ url: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user?.permissionKeys?.includes(PERMISSIONS.DOWNLOAD_BYPASS)) return null;

  async function handleGenerate() {
    setError(null);
    setCopied(false);
    setGenerating(true);
    try {
      const res = await apiFetch<{ url: string; expiresAt: string }>(
        `/download-links/${link.id}/admin-bypass`,
        {
          method: "POST",
          body: JSON.stringify({ expiresInSeconds: STANDBY_LINK_EXPIRES_SECONDS }),
        },
      );
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Có lỗi xảy ra");
    } finally {
      setGenerating(false);
    }
  }

  async function handleCopy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.url);
      setCopied(true);
    } catch {
      setError("Không copy được — tự chọn và copy link ở ô trên.");
    }
  }

  return (
    <div className="flex flex-col gap-1.5 border-t border-dashed border-zinc-200 pt-2">
      <button
        type="button"
        onClick={handleGenerate}
        disabled={generating}
        title="Admin: tạo link tải không trừ $P, không ghi lịch sử, dùng gửi member khi link gốc bị lỗi"
        className="w-fit text-[11px] font-medium text-zinc-400 hover:text-[#1d3557] hover:underline disabled:opacity-50"
      >
        {generating ? "Đang tạo link..." : "🔑 Tạo link dự phòng (hạn 12h)"}
      </button>

      {result && (
        <div className="flex flex-col gap-1 rounded-md bg-zinc-50 p-2">
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={result.url}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 truncate rounded border border-zinc-300 bg-white px-2 py-1 font-mono text-xs text-zinc-700"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="flex-none rounded border border-zinc-300 px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
            >
              {copied ? "Đã copy" : "Copy"}
            </button>
          </div>
          <p className="text-[11px] text-zinc-400">
            Hết hạn lúc {new Date(result.expiresAt).toLocaleString("vi-VN")} — gửi cho member bị lỗi link tải.
          </p>
        </div>
      )}

      {error && <p className="text-[11px] text-red-600">{error}</p>}
    </div>
  );
}
