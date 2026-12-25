// Ô trống cho theme treo trang trí (chuông, lồng đèn...). Theme mặc định ẩn hết; theme khác bật lên
// và quyết định mỗi ô hiện gì bằng CSS (xem themes/README.md).
export function ThemeDecor({ area, items }: { area: "header" | "cover" | "profile"; items: number }) {
  return (
    <div className={`theme-decor theme-decor-${area}`} aria-hidden>
      {Array.from({ length: items }, (_, i) => (
        <span key={i} className="theme-item" />
      ))}
    </div>
  );
}
