"use client";

import { useEffect, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import { toAbsoluteUploadUrl as absoluteUrl } from "@/lib/upload";
import { WATERMARK_PRESETS } from "@/lib/watermark-layout";
import type { WatermarkAsset, WatermarkConfig } from "@/lib/types";
import { ErrorBanner } from "@/components/ui";

// Cài đặt watermark ở trang Thư viện Media: đổi tên/xoá mẫu đã lưu + bật "tự chèn watermark" cho mọi
// ảnh tải vào thư viện (upload ở đây, upload/dán ảnh trong trình soạn bài, ảnh trích từ Word/PDF).
// Tạo mẫu mới ở WatermarkModal ("Lưu thành mẫu") vì ở đó mới có ảnh xem trước để chỉnh vị trí.

function positionLabel(x: number, y: number): string {
  const preset = WATERMARK_PRESETS.find((p) => Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6);
  return preset?.label ?? `Tuỳ chỉnh (${Math.round(x * 100)}%, ${Math.round(y * 100)}%)`;
}

export function WatermarkSettingsModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [config, setConfig] = useState<WatermarkConfig | null>(null);
  const [watermarks, setWatermarks] = useState<WatermarkAsset[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<WatermarkConfig>("/media/watermark-config"),
      apiFetch<WatermarkAsset[]>("/media/watermarks"),
    ])
      .then(([cfg, wms]) => {
        setConfig(cfg);
        setWatermarks(wms);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Không tải được cài đặt watermark"));
  }, []);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !saving) onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [saving, onClose]);

  async function handleSave() {
    if (!config) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const saved = await apiFetch<WatermarkConfig>("/media/watermark-config", {
        method: "PUT",
        body: JSON.stringify(config),
      });
      setConfig(saved);
      setMessage("Đã lưu cài đặt watermark.");
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Lưu thất bại");
    } finally {
      setSaving(false);
    }
  }

  const wmById = new Map(watermarks.map((w) => [w.id, w]));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => !saving && onClose()}>
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col gap-4 overflow-y-auto rounded-lg bg-white p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <h2 className="text-lg font-semibold text-zinc-900">Cài đặt watermark</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded px-1.5 py-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            ✕
          </button>
        </div>
        <ErrorBanner message={error} />
        {message && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>}

        {!config ? (
          !error && <p className="text-sm text-zinc-400">Đang tải...</p>
        ) : (
          <>
            <section className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-zinc-800">
                <input
                  type="checkbox"
                  checked={config.autoApply.enabled}
                  disabled={config.presets.length === 0}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      autoApply: {
                        enabled: e.target.checked,
                        presetId: config.autoApply.presetId ?? config.presets[0]?.id ?? null,
                      },
                    })
                  }
                />
                Tự chèn watermark khi tải ảnh lên
              </label>
              <p className="text-xs text-zinc-500">
                Áp cho mọi ảnh vào Thư viện Media: tải lên ở trang này, tải lên/dán ảnh trong trình soạn bài, ảnh trích
                từ file Word/PDF. Không áp cho avatar/banner. GIF và ảnh động được giữ nguyên.
              </p>
              <select
                value={config.autoApply.presetId ?? ""}
                disabled={!config.autoApply.enabled}
                onChange={(e) => setConfig({ ...config, autoApply: { ...config.autoApply, presetId: e.target.value || null } })}
                className="rounded-md border border-zinc-300 px-2 py-1.5 text-sm disabled:opacity-50"
              >
                <option value="">— Chọn mẫu —</option>
                {config.presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {config.presets.length === 0 && (
                <p className="text-xs text-amber-700">
                  Chưa có mẫu nào. Chọn 1 ảnh → &quot;Chèn watermark&quot; → chỉnh vị trí → &quot;Lưu thành mẫu&quot;.
                </p>
              )}
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-medium text-zinc-800">Mẫu đã lưu ({config.presets.length})</h3>
              {config.presets.map((preset) => {
                const wm = wmById.get(preset.watermarkId);
                return (
                  <div key={preset.id} className="flex items-center gap-3 rounded-md border border-zinc-200 p-2">
                    <div className="flex h-12 w-16 flex-none items-center justify-center rounded bg-[repeating-conic-gradient(#e4e4e7_0_25%,#fff_0_50%)] bg-[length:10px_10px] p-1">
                      {wm ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={absoluteUrl(wm.url)} alt="" className="max-h-full max-w-full object-contain" />
                      ) : (
                        <span className="text-[10px] text-red-500">Mất ảnh</span>
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <input
                        value={preset.name}
                        maxLength={60}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            presets: config.presets.map((p) => (p.id === preset.id ? { ...p, name: e.target.value } : p)),
                          })
                        }
                        className="rounded border border-transparent px-1 text-sm font-medium text-zinc-800 hover:border-zinc-200 focus:border-[#1d3557] focus:outline-none"
                      />
                      <span className="px-1 text-xs text-zinc-500">
                        {positionLabel(preset.x, preset.y)} · rộng {Math.round(preset.scale * 100)}% · đậm{" "}
                        {Math.round(preset.opacity * 100)}%
                        {config.autoApply.enabled && config.autoApply.presetId === preset.id && (
                          <span className="ml-1 rounded bg-[#1d3557] px-1 text-[10px] text-white">Tự chèn</span>
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!confirm(`Xoá mẫu "${preset.name}"?`)) return;
                        const presets = config.presets.filter((p) => p.id !== preset.id);
                        const removingAuto = config.autoApply.presetId === preset.id;
                        setConfig({
                          presets,
                          autoApply: removingAuto ? { enabled: false, presetId: null } : config.autoApply,
                        });
                      }}
                      className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                    >
                      Xoá
                    </button>
                  </div>
                );
              })}
            </section>
          </>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100">
            Đóng
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!config || saving || config.presets.some((p) => !p.name.trim())}
            className="rounded-md bg-[#1d3557] px-4 py-2 text-sm font-medium text-white hover:bg-[#16294a] disabled:opacity-40"
          >
            {saving ? "Đang lưu..." : "Lưu cài đặt"}
          </button>
        </div>
      </div>
    </div>
  );
}
