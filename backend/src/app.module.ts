import { SentryModule, SentryGlobalFilter } from '@sentry/nestjs/setup';
import { APP_FILTER } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { MailModule } from './mail/mail.module';
import { RolesModule } from './roles/roles.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { CategoriesModule } from './categories/categories.module';
import { TagsModule } from './tags/tags.module';
import { PostsModule } from './posts/posts.module';
import { UploadsModule } from './uploads/uploads.module';
import { MenusModule } from './menus/menus.module';
import { CommentsModule } from './comments/comments.module';
import { StorageProvidersModule } from './storage-providers/storage-providers.module';
import { WalletModule } from './wallet/wallet.module';
import { DownloadLinksModule } from './download-links/download-links.module';
import { LinkReportsModule } from './link-reports/link-reports.module';
import { FeedbackModule } from './feedback/feedback.module';
import { BookmarksModule } from './bookmarks/bookmarks.module';
import { ExtensionSyncModule } from './extension-sync/extension-sync.module';
import { ExtensionMfaModule } from './extension-mfa/extension-mfa.module';
import { NewsletterModule } from './newsletter/newsletter.module';
import { MemberDigestModule } from './member-digest/member-digest.module';
import { SubscriptionPlansModule } from './subscription-plans/subscription-plans.module';
import { SubscriptionModule } from './subscriptions/subscription.module';
import { SepayModule } from './sepay/sepay.module';
import { IntlTopupModule } from './intl-topup/intl-topup.module';
import { RealtimeModule } from './realtime/realtime.module';
import { CloudFilesModule } from './cloud-files/cloud-files.module';
import { WidgetsModule } from './widgets/widgets.module';
import { SlidersModule } from './sliders/sliders.module';
import { ContentImportModule } from './content-import/content-import.module';
import { NotificationsModule } from './notifications/notifications.module';
import { BadgesModule } from './badges/badges.module';
import { SiteSettingsModule } from './settings/site-settings.module';
import { MediaModule } from './media/media.module';
import { CacheModule } from './cache/cache.module';
import { UserActivityModule } from './user-activity/user-activity.module';
import { AuditLogModule } from './audit-log/audit-log.module';
import { RateLimitModule } from './common/rate-limit/rate-limit.module';
import { RecaptchaModule } from './recaptcha/recaptcha.module';
import { DbBackupModule } from './db-backup/db-backup.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { PresenceModule } from './presence/presence.module';

@Module({
  imports: [
    // Đứng đầu danh sách theo hướng dẫn của Sentry — no-op khi chưa init (không có SENTRY_DSN).
    SentryModule.forRoot(),
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    PrismaModule,
    MailModule,
    RolesModule,
    AuthModule,
    CacheModule,
    RateLimitModule,
    RecaptchaModule,
    DbBackupModule,
    UserActivityModule,
    AuditLogModule,
    UsersModule,
    CategoriesModule,
    TagsModule,
    PostsModule,
    UploadsModule,
    MenusModule,
    CommentsModule,
    StorageProvidersModule,
    WalletModule,
    DownloadLinksModule,
    LinkReportsModule,
    FeedbackModule,
    BookmarksModule,
    ExtensionSyncModule,
    ExtensionMfaModule,
    NewsletterModule,
    MemberDigestModule,
    SubscriptionPlansModule,
    SubscriptionModule,
    SepayModule,
    IntlTopupModule,
    RealtimeModule,
    CloudFilesModule,
    WidgetsModule,
    SlidersModule,
    ContentImportModule,
    NotificationsModule,
    BadgesModule,
    SiteSettingsModule,
    MediaModule,
    AnalyticsModule,
    PresenceModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Filter toàn cục: gửi lỗi KHÔNG mong đợi (5xx, lỗi lạ) lên Sentry rồi trả response y hệt filter
    // mặc định của Nest (kế thừa BaseExceptionFilter). HttpException 4xx (validate, 401/403/404...)
    // là lỗi "đúng nghiệp vụ" nên Sentry tự bỏ qua, không làm nhiễu dashboard.
    { provide: APP_FILTER, useClass: SentryGlobalFilter },
  ],
})
export class AppModule {}
