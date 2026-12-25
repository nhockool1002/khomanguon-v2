// Logic thuần (không import gì) để test chạy được bằng node --test.

// Danh sách theme người xem được chọn: giao giữa theme có trong code và theme CMS đang bật. Không
// còn theme nào khớp (CMS chưa cấu hình, hoặc theme đã bị xoá khỏi code) thì coi như bật hết.
export function resolveThemes<T extends { id: string }>(
  all: readonly T[],
  enabled: readonly string[] | undefined,
  preferred: string,
): { themes: T[]; fallback: string } {
  const matched = all.filter((t) => enabled?.includes(t.id));
  const themes = matched.length > 0 ? matched : [...all];
  const fallback = themes.some((t) => t.id === preferred) ? preferred : themes[0].id;
  return { themes, fallback };
}
