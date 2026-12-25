# Theme

Mỗi theme là một thư mục `src/themes/<id>/`. Ảnh nằm ở `public/themes/<id>/`.

| File | Bắt buộc | Nội dung |
|---|---|---|
| `theme.json` | ✅ | `id` (trùng tên thư mục), `name`, `icon`, `order` |
| `theme.css` | ✅ | Màu và trang trí, mọi selector bắt đầu bằng `[data-theme="<id>"]` |
| `effects.tsx` | | Component hiệu ứng (export default), chỉ chạy khi theme đang được chọn |

## Tạo theme mới

1. Chép `_mau/` thành `<id>/` (chỉ a-z, 0-9, dấu `-`).
2. Sửa `theme.json`, thay mọi `_mau` trong `theme.css` bằng `<id>`.
3. `node scripts/generate-themes.mjs` (tự chạy khi `dev`/`build`), commit cả file `*.generated.ts`.
4. `pnpm test`, mở PR.
5. Sau khi deploy: CMS > Quản lý Giao diện > Cài đặt theme để bật. Theme mới mặc định **tắt** nếu
   CMS đã có danh sách theme đang bật.

Không cần sửa backend hay component nào.

## Móc dùng trong CSS

| Móc | Vị trí |
|---|---|
| `.site-header`, `.site-brand`, `.site-logo`, `.site-hero`, `.site-footer` | Khung trang |
| `.theme-decor-header` / `-cover` / `-profile` > `.theme-item` | Chỗ treo trang trí (5 / 3 / 1 ô) |
| `.post-card`, `.view-badge`, `.post-cover` | Thẻ bài, nhãn lượt xem, ảnh bìa |
| `.theme-widget`, `.theme-widget-title`, `.theme-chip`, `.theme-rank`, `.recent-post-dot` | Sidebar |
| `.theme-comments`, `.theme-comment[data-reply][data-pinned]` | Bình luận |
| `.theme-popup`, `-image`, `-body`, `-label` | Popup gợi ý |
| `.theme-profile`, `-hero`, `.theme-tabs`, `.theme-badges`, `.theme-avatar` | Hồ sơ, avatar |
| `svg.theme-icon-feedback` / `-notification` / `-saved` / `-topup` / `-logout`, `.theme-topup` | Header |
| `.online-users-card`, `-title`, `-dot` | Thành viên online |
| `.download-box-border`, `.download-box-cta`, `.dl-*` | Khung tải về |
