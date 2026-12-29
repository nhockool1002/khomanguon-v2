// API giả cho test trình duyệt: đủ dữ liệu để trang chủ/bài viết/hồ sơ render, không cần backend.
import { createServer } from "node:http";

const author = { id: "u1", displayName: "Kang", styleRoleSlug: null, avatarUrl: null };
const post = (i) => ({
  id: `p${i}`,
  slug: `bai-${i}`,
  title: `Bài viết thử nghiệm số ${i}`,
  excerpt: "Mô tả ngắn",
  contentHtml: "<p>Nội dung</p>",
  thumbnailUrl: `http://localhost:4000/thumb.svg`,
  viewCount: 789,
  publishedAt: "2026-12-20T00:00:00.000Z",
  createdAt: "2026-12-20T00:00:00.000Z",
  author,
  category: { id: "c1", name: "Server Game", slug: "server-game" },
  categories: [{ id: "c1", name: "Server Game", slug: "server-game" }],
  tags: [{ id: "t1", name: "offline", slug: "offline" }],
});
const items = [1, 2, 3, 4].map(post);
const list = { items, total: items.length, page: 1, limit: 9, totalPages: 1 };

createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin ?? "*");
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.writeHead(204).end();

  if (pathname === "/thumb.svg") {
    res.setHeader("Content-Type", "image/svg+xml");
    return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#456"/></svg>');
  }
  const json = (body, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  if (pathname === "/settings/general") return json({ enabledThemes: ["christmas", "default", "tet"], adsEnabled: false });
  if (pathname === "/presence") {
    return json({ total: 3, memberCount: 1, guests: 2, members: [author], countedAsMember: false });
  }
  if (pathname === "/posts") return json(list);
  if (/^\/posts\/bai-\d+$/.test(pathname)) return json(items[0]);
  // Đăng nhập chỉ nhận qua proxy của web (kèm bí mật); cookie giả lập đúng kiểu backend thật.
  if (pathname.startsWith("/auth/") && req.headers["x-proxy-secret"] !== "ci-proxy-secret") {
    return json({ accessToken: null });
  }
  if (pathname === "/auth/login") {
    res.setHeader("Set-Cookie", "refresh_token=ok; Path=/auth; HttpOnly; SameSite=Lax");
    return json({ accessToken: "test" });
  }
  if (pathname === "/auth/refresh") {
    const loggedIn = (req.headers.cookie ?? "").includes("refresh_token=ok");
    return json({ accessToken: loggedIn ? "test" : null });
  }
  if (pathname === "/users/me" && req.headers.authorization === "Bearer test") {
    return json({ ...author, email: "a@example.com", emailVerified: true, permissionKeys: ["settings.general"], showPostPopup: false });
  }
  if (pathname === "/recaptcha/config") return json({ enabled: false, siteKey: null });
  if (pathname === "/widgets") {
    return json(
      [
        ["w0", "SEARCH", "Tìm kiếm"],
        ["w1", "CATEGORIES", "Danh mục"],
        ["w2", "RECENT_POSTS", "Bài viết mới nhất"],
        ["w3", "TOP_VIEWED", "Bài viết xem nhiều"],
        ["w4", "COMMENTS", "Bình luận"],
      ].map(([id, type, title], order) => ({ id, type, title, order, area: "sidebar", isActive: true, config: {}, roleSlugs: [] })),
    );
  }
  if (pathname === "/categories") return json([{ id: "c1", name: "Server Game", slug: "server-game" }]);
  if (pathname === "/comments") return json([]);
  if (["/menus", "/tags", "/roles/badges"].some((p) => pathname.startsWith(p))) return json([]);
  return json({ message: "không có" }, 404);
}).listen(4000);
