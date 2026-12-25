import { expect, test, type Page } from "@playwright/test";

const API = "http://localhost:4000";
const POST = "/bai-viet/bai-1";

const COLORS = { christmas: "#165b33", default: "#1d3557", tet: "#a3121b" };

const brandColor = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--theme-brand").trim());

const background = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundImage);

// Mở trang và đợi React gắn xong (hiệu ứng rơi đã khởi tạo canvas) — chọn theme trước lúc đó thì
// không có ai lắng nghe.
async function open(page: Page, url = POST) {
  await page.goto(url);
  await expect
    .poll(() => page.locator("canvas.theme-effect").evaluate((c: HTMLCanvasElement) => c.width))
    .not.toBe(300);
}

async function pickTheme(page: Page, id: string) {
  await page.getByLabel("Chọn giao diện").selectOption(id);
  await expect(page.locator("html")).toHaveAttribute("data-theme", id);
}

async function logIn(page: Page, permissionKeys: string[] = []) {
  const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body), headers: {
    "access-control-allow-origin": "http://localhost:3000",
    "access-control-allow-credentials": "true",
  } });
  await page.route(`${API}/auth/refresh`, (r) => r.fulfill(json({ accessToken: "test" })));
  await page.route(`${API}/users/me`, (r) =>
    r.fulfill(json({ id: "u1", email: "a@example.com", displayName: "Kang", avatarUrl: null, emailVerified: true, permissionKeys, showPostPopup: false })),
  );
  await page.route(`${API}/notifications/unread-count`, (r) => r.fulfill(json({ count: 1 })));
  await page.route(`${API}/notifications?limit=10`, (r) => r.fulfill(json({ items: [], total: 0 })));
}

const noPageErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
};

test("dropdown liệt kê đủ theme, mặc định là Giáng Sinh", async ({ page }) => {
  const errors = noPageErrors(page);
  await page.goto(POST);
  await expect(page.getByLabel("Chọn giao diện").locator("option")).toHaveText([
    "🎄 Giáng Sinh",
    "☀️ Mặc định",
    "🧧 Tết",
  ]);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "christmas");
  expect(errors).toEqual([]);
});

for (const [id, color] of Object.entries(COLORS)) {
  test(`${id}: đổi màu, nhớ lựa chọn sau khi tải lại`, async ({ page }, info) => {
    await open(page);
    await pickTheme(page, id);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", id);
    expect(await brandColor(page)).toBe(color);
    // Tiện ích Tailwind (bg-brand) phải đi theo biến của theme.
    const button = page.locator("aside button.bg-brand").first();
    const rgb = color.match(/\w\w/g)!.map((h) => parseInt(h, 16)).join(", ");
    await expect(button).toHaveCSS("background-color", `rgb(${rgb})`);
    await info.attach(id, { body: await page.screenshot(), contentType: "image/png" });
    await page.screenshot({ path: `e2e/screenshots/post-${id}.png`, fullPage: true });
  });
}

const cors = {
  "access-control-allow-origin": "http://localhost:3000",
  "access-control-allow-credentials": "true",
};

// HTML render sẵn có đủ 3 theme, API trả danh sách khác — header phải theo API.
test("header theo danh sách theme mới nhất từ API, kể cả khi HTML là bản cũ", async ({ page }) => {
  const options = page.getByLabel("Chọn giao diện").locator("option");
  await page.route(`${API}/settings/general`, (r) =>
    r.fulfill({ headers: cors, json: { enabledThemes: ["default", "tet"] } }),
  );
  await page.goto(POST);
  await expect(options).toHaveText(["☀️ Mặc định", "🧧 Tết"]);
  // Theme đang hiển thị (Giáng Sinh) vừa bị tắt thì chuyển sang theme còn bật.
  await expect(page.locator("html")).toHaveAttribute("data-theme", "default");
});

test("Admin lưu cài đặt theme thì header đổi ngay", async ({ page }) => {
  await logIn(page, ["settings.general"]);
  let enabled = ["christmas", "default"];
  await page.route(`${API}/settings/general`, (r) => {
    if (r.request().method() === "PUT") enabled = r.request().postDataJSON().enabledThemes;
    return r.fulfill({ headers: cors, json: { enabledThemes: enabled } });
  });
  await page.goto("/admin/theme");
  const options = page.getByLabel("Chọn giao diện").locator("option");
  await expect(options).toHaveCount(2);
  await page.getByLabel("🧧 Tết").check();
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(options).toHaveCount(3);
});

test("trang trí và hiệu ứng chỉ hiện ở theme có khai báo", async ({ page }) => {
  await open(page);
  const decor = page.locator(".theme-decor-header");
  await expect(decor).toHaveCSS("display", "block");
  await expect(decor.locator(".theme-item").first()).toBeVisible();
  await expect(page.locator("canvas.theme-effect")).toHaveCount(1);
  expect(await background(page, ".theme-decor-header > :nth-child(1)")).toContain("christmas/bell-3d.png");
  expect(await background(page, ".theme-decor-header > :nth-child(3)")).toContain("christmas/santa-3d.png");

  await pickTheme(page, "tet");
  await expect(page.locator("canvas.theme-effect")).toHaveCount(1);
  expect(await background(page, ".theme-decor-header > :nth-child(1)")).toContain("tet/lantern.png");

  await pickTheme(page, "default");
  await expect(decor).toBeHidden();
  await expect(page.locator("canvas.theme-effect")).toHaveCount(0);
});

test("logo header được trang trí riêng theo theme", async ({ page }) => {
  await open(page);
  const after = () =>
    page.locator(".site-logo").evaluate((el) => getComputedStyle(el, "::after").backgroundImage);
  for (const [id, image] of [["christmas", "santa-hat.svg"], ["tet", "tet/mai.png"], ["default", "none"]]) {
    await pickTheme(page, id);
    expect(await after()).toContain(image);
    await page.locator(".site-brand").screenshot({ path: `e2e/screenshots/logo-${id}.png` });
  }
});

test("bật giảm chuyển động: không có hiệu ứng rơi, chuông đứng yên", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(POST);
  await expect(page.locator(".theme-decor-header > :nth-child(3)")).toHaveCSS("animation-name", "none");
  const drawn = await page.locator("canvas.theme-effect").evaluate((c: HTMLCanvasElement) => c.width);
  expect(drawn).toBe(300); // canvas chưa từng được khởi tạo (kích thước mặc định)
});

test("ảnh của mọi theme đều tải được", async ({ page }) => {
  const failed: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/themes/") && !r.ok()) failed.push(r.url());
  });
  await open(page);
  for (const id of ["tet", "default", "christmas"]) {
    await pickTheme(page, id);
    await page.waitForLoadState("networkidle");
  }
  expect(failed).toEqual([]);
});

for (const id of Object.keys(COLORS)) {
  test(`${id}: đã đăng nhập — bảng thông báo nằm trên trang trí`, async ({ page }) => {
    await logIn(page);
    await open(page);
    await pickTheme(page, id);
    await page.getByRole("button", { name: "Thông báo" }).first().click();
    const panel = page.getByText("Thông báo", { exact: true }).locator("xpath=ancestor::div[contains(@class,'absolute')][1]");
    await expect(panel).toBeVisible();
    // Phần dưới của bảng đè qua vùng dây đèn/chuông: phần tử trên cùng tại đó phải thuộc bảng.
    const onTop = await panel.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [0.15, 0.5, 0.85].every((x) =>
        [0.5, 0.95].every((y) => el.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height * y))),
      );
    });
    expect(onTop).toBe(true);
    await page.screenshot({ path: `e2e/screenshots/notification-${id}.png` });
  });
}

test("trang 404 vẫn giữ theme đã chọn", async ({ page }) => {
  await open(page);
  await pickTheme(page, "tet");
  await page.goto("/bai-viet/khong-ton-tai");
  await expect(page.getByText("This page could not be found.")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "tet");
});

test("trang chủ có khối đang online", async ({ page }) => {
  await page.goto("/?page=1");
  await expect(page.getByLabel("Đang online")).toContainText("3 người đang online");
  await expect(page.getByLabel("Đang online")).toContainText("Kang, 2 khách");
  await expect(page.locator(".post-card .view-badge").first()).toContainText("789");
});

test("điện thoại: không tràn ngang ở cả ba theme", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(POST);
  for (const id of Object.keys(COLORS)) {
    await page.evaluate((t) => localStorage.setItem("kmn-theme", t), id);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", id);
    // Nội dung không được tràn khỏi màn hình (trang trí bị cắt ở mép thì không tính).
    const overflowing = await page.evaluate(() =>
      [...document.querySelectorAll("header *, main *, footer *")]
        .filter((el) => !el.closest(".theme-decor, .theme-effect, .overflow-x-auto, .post-cover, .theme-widget"))
        .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
        .map((el) => `${el.tagName}.${el.getAttribute("class")}`),
    );
    expect(overflowing, `theme ${id}`).toEqual([]);
    // Và người dùng không kéo ngang được trang.
    await page.mouse.wheel(300, 0);
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
    await page.screenshot({ path: `e2e/screenshots/mobile-${id}.png` });
  }
});
