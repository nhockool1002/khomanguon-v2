import { Eye } from "lucide-react";
import { formatCompactCount, formatViewCount } from "@/lib/format";

// Nhãn lượt xem đè góc trái trên ảnh bài viết — phần tử cha phải có class "relative".
export function ViewCountBadge({ count }: { count: number }) {
  return (
    <span
      className="view-badge absolute left-1.5 top-1.5 z-10 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 font-mono text-[11px] font-semibold text-white"
      title={formatViewCount(count)}
    >
      <Eye size={12} strokeWidth={2} aria-hidden />
      {formatCompactCount(count)}
    </span>
  );
}
