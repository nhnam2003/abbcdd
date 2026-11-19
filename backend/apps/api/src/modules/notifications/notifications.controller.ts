import { Body, Controller, Get, Param, Patch, Post, Put } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import type { NotifyPrefs } from "@app/domain";
import { NotificationsService } from "./notifications.service";

@ApiTags("notifications")
@ApiBearerAuth()
@Controller("notifications")
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() caller: Caller) {
    return this.notifications.list(caller);
  }

  @Get("unread-count")
  unread(@CurrentUser() caller: Caller) {
    return this.notifications.unreadCount(caller);
  }

  @Get("prefs")
  prefs(@CurrentUser() caller: Caller) {
    return this.notifications.getPrefs(caller);
  }

  @Put("prefs")
  savePrefs(
    @CurrentUser() caller: Caller,
    @Body() body: Partial<Omit<NotifyPrefs, "uid" | "orgId">>,
  ) {
    return this.notifications.savePrefs(caller, body);
  }

  @Post("sweep")
  @Roles("owner", "admin")
  sweep(@CurrentUser() caller: Caller, @Body() body: { dryRun?: boolean }) {
    return this.notifications.sweep(caller, body?.dryRun === true);
  }

  @Post("notice")
  @Roles("owner", "admin", "teacher")
  notice(
    @CurrentUser() caller: Caller,
    @Body() body: { classId?: string; date?: string; makeupDate?: string; reason?: string },
  ) {
    return this.notifications.notice(caller, body);
  }

  @Post("review")
  @Roles("owner", "admin", "teacher")
  review(
    @CurrentUser() caller: Caller,
    @Body() body: { invoiceId?: string; approve?: boolean },
  ) {
    return this.notifications.review(caller, body?.invoiceId ?? "", body?.approve === true);
  }

  @Patch("read-all")
  markAllRead(@CurrentUser() caller: Caller) {
    return this.notifications.markAllRead(caller);
  }

  @Patch(":id/read")
  markRead(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.notifications.markRead(caller, id);
  }
}
