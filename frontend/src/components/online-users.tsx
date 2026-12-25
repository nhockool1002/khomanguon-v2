"use client";

import { Fragment, useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { API_URL, getAccessToken, tryRefresh } from "@/lib/api";
import { StyledUserName } from "./styled-user-name";

const PING_MS = 60_000;

interface Presence {
  total: number;
  memberCount: number;
  guests: number;
  members: { id: string; displayName: string; styleRoleSlug: string | null }[];
  countedAsMember: boolean;
}

// Dùng fetch thẳng thay vì apiFetch để ping chạy nền không làm nháy thanh loading toàn trang.
async function ping(): Promise<Presence | null> {
  const token = getAccessToken();
  const res = await fetch(`${API_URL}/presence`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return res.ok ? ((await res.json()) as Presence) : null;
}

export function OnlineUsers() {
  const { user, loading } = useAuth();
  const [data, setData] = useState<Presence | null>(null);
  const userId = user?.id;

  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    async function refresh() {
      // Tab đang ẩn thì không ping — quá 3 phút sẽ tự rời danh sách.
      if (document.hidden) return;
      try {
        let next = await ping();
        if (userId && next && !next.countedAsMember && (await tryRefresh())) next = await ping();
        if (!cancelled && next) setData(next);
      } catch {
        // Mất mạng/backend lỗi — giữ danh sách cũ, lần sau thử lại.
      }
    }
    refresh();
    const timer = setInterval(refresh, PING_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [loading, userId]);

  if (!data) return null;

  const hidden = data.memberCount - data.members.length;

  return (
    <section className="online-users mx-auto w-full max-w-6xl px-4 py-4 sm:px-6" aria-label="Đang online">
      <div className="online-users-card rounded-lg border border-zinc-200 bg-white p-4 pr-14">
        <h2 className="online-users-title flex items-center gap-2 text-sm font-semibold text-[#1d3557]">
          <span className="online-users-dot h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
          {data.total} người đang online
        </h2>
        <p className="mt-2 text-sm leading-6 text-zinc-500">
          {data.members.map((m, i) => (
            <Fragment key={m.id}>
              {i > 0 && ", "}
              <StyledUserName
                styleRoleSlug={m.styleRoleSlug}
                userId={m.id}
                className="text-zinc-700 hover:underline"
              >
                {m.displayName}
              </StyledUserName>
            </Fragment>
          ))}
          {hidden > 0 && ` và ${hidden} thành viên khác`}
          {data.guests > 0 && (data.members.length > 0 ? `, ${data.guests} khách` : `${data.guests} khách`)}
        </p>
      </div>
    </section>
  );
}
