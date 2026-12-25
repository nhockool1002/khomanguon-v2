import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PresenceController } from './presence.controller';
import { PresenceTracker } from './presence-tracker';
import { PresenceService } from './presence.service';

@Module({
  imports: [AuthModule],
  controllers: [PresenceController],
  providers: [PresenceService, PresenceTracker],
})
export class PresenceModule {}
