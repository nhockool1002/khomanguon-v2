"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Tự lưu nháp bài viết vào localStorage của trình duyệt — chống mất bài dài khi lỡ đóng tab, trình
// duyệt crash, hết phiên đăng nhập giữa chừng... Cố ý KHÔNG lưu lên server: tự gọi PUT /posts sẽ đổi
// trạng thái/updatedAt/ISR cache của bài đang xuất bản và tạo bài rỗng khi mới gõ vài chữ. Bản nháp chỉ
// nằm trên máy người viết, bị xoá ngay khi lưu bài thành công.

const KEY_PREFIX = "khomanguon.postDraft.";
const SAVE_DELAY_MS = 1500;

export interface StoredDraft<T> {
  values: T;
  savedAt: string; // ISO
}

function readDraft<T>(key: string): StoredDraft<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as StoredDraft<T>) : null;
  } catch {
    return null;
  }
}

export function usePostAutosave<T>({
  postId,
  values,
  baseline,
}: {
  // undefined = bài mới (chưa có id) — dùng chung 1 khoá "new".
  postId: string | undefined;
  values: T;
  // Giá trị đang có trên server (lúc mở form hoặc lần lưu gần nhất) — giống hệt thì không cần nháp.
  baseline: T;
}) {
  const key = `${KEY_PREFIX}${postId ?? "new"}`;
  const serialized = JSON.stringify(values);
  const baselineSerialized = JSON.stringify(baseline);
  const dirty = serialized !== baselineSerialized;

  // Bản nháp còn sót từ lần trước (khác bản trên server) — đọc 1 lần lúc mount (PostForm chỉ mount ở
  // client sau khi xác thực xong, không có SSR cho form này).
  const [pendingDraft, setPendingDraft] = useState<StoredDraft<T> | null>(() => {
    const draft = readDraft<T>(key);
    return draft && JSON.stringify(draft.values) !== baselineSerialized ? draft : null;
  });
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Đang hỏi người dùng có khôi phục nháp cũ không — chưa ghi đè nháp đó bằng nội dung hiện tại.
    if (pendingDraft) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      try {
        if (dirty) {
          const draft: StoredDraft<T> = { values: JSON.parse(serialized) as T, savedAt: new Date().toISOString() };
          window.localStorage.setItem(key, JSON.stringify(draft));
          setLastSavedAt(new Date(draft.savedAt));
        } else {
          window.localStorage.removeItem(key);
        }
      } catch {
        // localStorage đầy/bị chặn (chế độ ẩn danh Safari cũ) — bỏ qua, không chặn việc soạn bài.
      }
    }, SAVE_DELAY_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [serialized, dirty, key, pendingDraft]);

  // Cảnh báo trình duyệt khi rời trang lúc còn thay đổi chưa lưu lên server.
  useEffect(() => {
    if (!dirty) return;
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  const discardDraft = useCallback(() => {
    window.localStorage.removeItem(key);
    setPendingDraft(null);
  }, [key]);

  // Gọi sau khi lưu bài lên server thành công.
  const clearDraft = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    window.localStorage.removeItem(key);
    setLastSavedAt(null);
  }, [key]);

  return {
    dirty,
    pendingDraft,
    // Người dùng chọn "Khôi phục": trả values để form tự nạp lại, rồi bỏ trạng thái chờ.
    acceptDraft: useCallback(() => {
      setPendingDraft(null);
      return pendingDraft?.values ?? null;
    }, [pendingDraft]),
    discardDraft,
    clearDraft,
    lastSavedAt,
  };
}
