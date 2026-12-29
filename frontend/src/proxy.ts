import { NextResponse, type NextRequest } from "next/server";
import { API_URL } from "@/lib/api";

// Chuyển tiếp /auth/* sang API để cookie đăng nhập thuộc đúng domain của web — API nằm ở domain
// khác nên cookie đặt trực tiếp bị iPhone/Chrome chặn như cookie bên thứ ba. Chỉ bật khi có
// AUTH_PROXY_SECRET (cùng giá trị với backend), để backend biết IP thật của người xem.
export function proxy(request: NextRequest) {
  const secret = process.env.AUTH_PROXY_SECRET;
  if (!secret) return NextResponse.next();

  const headers = new Headers(request.headers);
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0];
  headers.delete("x-proxy-client-ip");
  headers.set("x-proxy-secret", secret);
  if (ip) headers.set("x-proxy-client-ip", ip.trim());

  const { pathname, search } = request.nextUrl;
  return NextResponse.rewrite(new URL(`${pathname}${search}`, API_URL), { request: { headers } });
}

export const config = { matcher: "/auth/:path*" };
