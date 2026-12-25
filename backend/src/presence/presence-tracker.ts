import { Injectable } from '@nestjs/common';

// Quá thời gian này không ping lại thì coi như đã rời trang (trình duyệt ping mỗi 60 giây).
export const ONLINE_WINDOW_MS = 3 * 60_000;
// Chặn bộ nhớ phình vô hạn nếu bị spam request với user-agent thay đổi liên tục.
const MAX_GUESTS = 5000;

// Danh sách người đang online, giữ trong bộ nhớ — backend chỉ chạy 1 instance (xem
// realtime/wallet.gateway.ts), khởi động lại thì tự đầy lại sau tối đa 1 phút.
@Injectable()
export class PresenceTracker {
  private readonly members = new Map<string, number>();
  private readonly guests = new Map<string, number>();

  touch(guestKey: string, userId?: string, now = Date.now()): void {
    if (userId) {
      // Vừa đăng nhập thì bỏ lượt "khách" của chính trình duyệt đó, tránh đếm 2 lần.
      this.guests.delete(guestKey);
      this.members.set(userId, now);
    } else if (this.guests.has(guestKey) || this.guests.size < MAX_GUESTS) {
      this.guests.set(guestKey, now);
    }
  }

  snapshot(now = Date.now()): { memberIds: string[]; guests: number } {
    for (const map of [this.members, this.guests]) {
      for (const [key, seenAt] of map) {
        if (now - seenAt > ONLINE_WINDOW_MS) map.delete(key);
      }
    }
    return {
      memberIds: [...this.members.keys()],
      guests: this.guests.size,
    };
  }
}
