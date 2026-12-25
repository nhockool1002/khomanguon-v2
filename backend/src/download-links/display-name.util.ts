// Tên file hiển thị cho 1 link tải: ưu tiên "Tên hiển thị" Admin đặt trong CMS. Để trống thì form
// CMS lưu label = objectKey, khi đó chỉ hiện phần tên file (bỏ thư mục).
export function downloadDisplayName(link: {
  label: string;
  objectKey: string;
}): string {
  const label = link.label.trim();
  if (label && label !== link.objectKey) return label;
  return link.objectKey.split('/').pop() || link.objectKey;
}
