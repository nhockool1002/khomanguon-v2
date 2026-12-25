import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { resolveStyleRoleSlug } from '../roles/style-role.util';
import { PresenceTracker } from './presence-tracker';

export interface OnlineMember {
  id: string;
  displayName: string;
  styleRoleSlug: string | null;
}

// Số tên tối đa trả về — phần còn lại FE hiện "và N thành viên khác".
const MAX_NAMES = 200;
// Thông tin tên/style đọc lại DB tối đa 30 giây 1 lần cho mỗi user, không query theo từng ping.
const PROFILE_TTL_MS = 30_000;

@Injectable()
export class PresenceService {
  private readonly profiles = new Map<
    string,
    { at: number; member: OnlineMember | null }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly tracker: PresenceTracker,
  ) {}

  async ping(guestKey: string | null, userId?: string) {
    if (guestKey) this.tracker.touch(guestKey, userId);
    const { memberIds, guests } = this.tracker.snapshot();
    const members = await this.loadMembers(memberIds);
    return {
      total: members.length + guests,
      memberCount: members.length,
      guests,
      members: members.slice(0, MAX_NAMES),
    };
  }

  private async loadMembers(ids: string[]): Promise<OnlineMember[]> {
    const now = Date.now();
    const stale = ids.filter(
      (id) => now - (this.profiles.get(id)?.at ?? 0) > PROFILE_TTL_MS,
    );
    if (stale.length > 0) {
      const users = await this.prisma.user.findMany({
        where: { id: { in: stale }, status: 'ACTIVE' },
        select: {
          id: true,
          displayName: true,
          primaryRoleId: true,
          roles: {
            select: { roleId: true, role: { select: { slug: true } } },
            orderBy: { role: { createdAt: 'asc' } },
          },
        },
      });
      const found = new Map(users.map((u) => [u.id, u]));
      for (const id of stale) {
        const u = found.get(id);
        this.profiles.set(id, {
          at: now,
          member: u
            ? {
                id: u.id,
                displayName: u.displayName,
                styleRoleSlug: resolveStyleRoleSlug(u.primaryRoleId, u.roles),
              }
            : null,
        });
      }
    }
    return ids
      .map((id) => this.profiles.get(id)?.member ?? null)
      .filter((m): m is OnlineMember => m !== null)
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi'));
  }
}
