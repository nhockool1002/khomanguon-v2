"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { CloudFile } from "@/lib/types";

// Giá trị riêng cho mục "tạo thư mục mới" — không trùng được với tên thư mục thật (luôn có "//").
const NEW_FOLDER = "//new";

const fieldClass =
  "max-w-sm rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-[#1d3557] focus:ring-1 focus:ring-[#1d3557]";

// Mọi thư mục (kể cả thư mục cha) suy ra từ danh sách key trên bucket.
function foldersOf(files: CloudFile[]): string[] {
  const folders = new Set<string>();
  for (const { key } of files) {
    const parts = key.split("/").slice(0, -1);
    parts.forEach((_, i) => folders.add(parts.slice(0, i + 1).join("/")));
  }
  return [...folders].sort((a, b) => a.localeCompare(b, "vi"));
}

export function UploadFolderPicker({
  providerId,
  refreshKey,
  value,
  onChange,
}: {
  providerId: string;
  // Đổi giá trị này (vd sau mỗi lần upload xong) để tải lại danh sách thư mục.
  refreshKey: number;
  value: string;
  onChange: (folder: string) => void;
}) {
  // null = đang tải.
  const [folders, setFolders] = useState<string[] | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!providerId) return;
    let ignore = false;
    apiFetch<CloudFile[]>(`/storage-providers/${providerId}/files`)
      .then((files) => !ignore && setFolders(foldersOf(files)))
      // Không tải được danh sách thì vẫn nhập tên thư mục bằng tay được.
      .catch(() => !ignore && setFolders([]));
    return () => {
      ignore = true;
    };
  }, [providerId, refreshKey]);

  const known = folders ?? [];
  const showInput = creating || (folders !== null && value !== "" && !known.includes(value));

  return (
    <div className="flex flex-col gap-1.5 text-sm text-zinc-700">
      <label className="flex flex-col gap-1.5">
        Thư mục con (tuỳ chọn)
        <select
          value={showInput ? NEW_FOLDER : value}
          onChange={(e) => {
            const next = e.target.value;
            setCreating(next === NEW_FOLDER);
            onChange(next === NEW_FOLDER ? "" : next);
          }}
          className={fieldClass}
        >
          <option value="">{folders === null ? "Đang tải thư mục..." : "— Thư mục gốc —"}</option>
          <option value={NEW_FOLDER}>＋ Tạo thư mục mới...</option>
          {value !== "" && !showInput && !known.includes(value) && <option value={value}>{value}</option>}
          {known.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </label>
      {showInput && (
        <input
          autoFocus
          value={value}
          onChange={(e) => {
            setCreating(true);
            onChange(e.target.value);
          }}
          aria-label="Tên thư mục mới"
          placeholder="vd: game-pc/2026"
          className={fieldClass}
        />
      )}
    </div>
  );
}
