import { expect, test } from "@playwright/test";

// Cookie đăng nhập phải thuộc domain của web, nếu không iPhone/Chrome chặn và tải lại là mất phiên.
test("đăng nhập xong tải lại trang vẫn còn phiên, /auth đi qua domain web", async ({ page }) => {
  const authHosts = new Set<string>();
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith("/auth/")) authHosts.add(url.host);
  });
  await page.goto("/dang-nhap");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("a@example.com");
  await page.getByLabel("Mật khẩu").fill("test-password");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  // Tài khoản admin bị tải lại cả trang về "/" — đúng tình huống trước đây bị văng ra.
  await page.waitForURL("/");
  await expect(page.getByRole("link", { name: "Kang" }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: "Đăng nhập" })).toHaveCount(0);

  const cookies = await page.context().cookies("http://localhost:3000/auth/refresh");
  expect(cookies.map((c) => c.name)).toContain("refresh_token");
  expect([...authHosts]).toEqual(["localhost:3000"]);
});
