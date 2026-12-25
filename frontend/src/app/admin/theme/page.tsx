"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { apiFetch, ApiError } from "@/lib/api";
import { PERMISSIONS } from "@/lib/permissions";
import { applyEnabledThemes, resolveThemes, THEMES } from "@/lib/theme";
import type { GeneralSettings } from "@/lib/types";
import { ErrorBanner, SuccessBanner } from "@/components/ui";
import { ForbiddenPage } from "@/components/forbidden-page";

export default function ThemeSettingsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [enabled, setEnabled] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const allowed = user?.permissionKeys?.includes(PERMISSIONS.SETTINGS_GENERAL) ?? false;

  useEffect(() => {
    if (!loading && !user) router.replace("/dang-nhap");
  }, [loading, user, router]);

  useEffect(() => {
    if (!allowed) return;
    apiFetch<GeneralSettings>("/settings/general")
      .then((s) => setEnabled(resolveThemes(s.enabledThemes).themes.map((t) => t.id)))
      .catch((err) => setError(err instanceof ApiError ? err.message : "Không tải được cài đặt"));
  }, [allowed]);

  if (loading || !user) return null;
  if (!allowed) return <ForbiddenPage />;

  function toggle(id: string) {
    setMessage(null);
    setEnabled((list) =>
      list?.includes(id) ? list.filter((x) => x !== id) : [...(list ?? []), id],
    );
  }

  async function save() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await apiFetch("/settings/general", {
        method: "PUT",
        body: JSON.stringify({ enabledThemes: enabled }),
      });
      if (enabled) applyEnabledThemes(enabled);
      setMessage("Đã lưu. Header đã cập nhật; người đang mở trang sẽ thấy khi tải lại trang.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Lưu thất bại");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-semibold text-zinc-900">Cài đặt theme</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Bật/tắt các theme người xem được chọn. Chỉ bật 1 theme thì ô chọn giao diện trên header sẽ
          ẩn và mọi người dùng theme đó.
        </p>
      </div>
      <ErrorBanner message={error} />
      <SuccessBanner message={message} />
      {enabled &&
        THEMES.map((t) => (
          <label
            key={t.id}
            className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white p-4 text-sm font-medium text-zinc-800"
          >
            {t.label}
            <input
              type="checkbox"
              checked={enabled.includes(t.id)}
              onChange={() => toggle(t.id)}
              className="h-4 w-4"
            />
          </label>
        ))}
      {enabled?.length === 0 && <p className="text-sm text-red-600">Phải bật ít nhất 1 theme.</p>}
      <div>
        <button
          type="button"
          onClick={save}
          disabled={saving || !enabled || enabled.length === 0}
          className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-50"
        >
          {saving ? "Đang lưu..." : "Lưu"}
        </button>
      </div>
    </main>
  );
}
