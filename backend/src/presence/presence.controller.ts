import { Controller, Headers, Ip, Post, UseGuards } from '@nestjs/common';
import { createHash } from 'crypto';
import { isBotUserAgent } from '../analytics/bot-detector';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { PresenceService } from './presence.service';

@Controller('presence')
export class PresenceController {
  constructor(private readonly presence: PresenceService) {}

  // Public — trình duyệt ping mỗi 60 giây (components/online-users.tsx), đồng thời nhận lại danh
  // sách đang online. Bot chỉ được đọc, không được tính.
  @UseGuards(OptionalJwtAuthGuard)
  @Post()
  async ping(
    @CurrentUser() user: { id: string } | undefined,
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    const guestKey = isBotUserAgent(userAgent)
      ? null
      : createHash('sha256').update(`${ip}|${userAgent}`).digest('hex');
    const result = await this.presence.ping(guestKey, user?.id);
    // countedAsMember=false mà trình duyệt đang đăng nhập = access token hết hạn, cần refresh.
    return { ...result, countedAsMember: Boolean(user) };
  }
}
