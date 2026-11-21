// Module notifications — CONTAINER (DI thủ công) + kênh gửi.
// Kênh mặc định: in-app (lưu Supabase). Push PWA / Zalo / SMS đăng ký thêm
// ở CHANNELS mà không sửa planners hay UI.

import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase-client";
import type { Notification, NotificationDraft } from "./domain";
import { SupabaseNoticeRepo, SupabaseNotificationRepo, SupabasePrefsRepo } from "./infra-firestore";
import { LocalNoticeRepo, LocalNotificationRepo, LocalPrefsRepo } from "./infra-local";
import type { IChannel, INoticeRepository, INotificationRepository, IPrefsRepository } from "./ports";

function isCloudEnabled(): boolean {
  return isSupabaseConfigured() && getSupabaseClient() !== null;
}

// Kênh in-app: bản ghi đã lưu chính là thông báo (chuông + trang list đọc từ repo).
class InAppChannel implements IChannel {
  readonly id = "inapp";
  async send(): Promise<void> {
    // Không việc thêm — đã persist ở bước createIdempotent.
  }
}

const CHANNELS: IChannel[] = [new InAppChannel()];

export function registerChannel(ch: IChannel): void {
  if (!CHANNELS.some((c) => c.id === ch.id)) CHANNELS.push(ch);
}

let notifRepo: INotificationRepository | null = null;
let prefsRepo: IPrefsRepository | null = null;
let noticeRepo: INoticeRepository | null = null;

export function getNotificationRepo(): INotificationRepository {
  if (notifRepo) return notifRepo;
  notifRepo = isCloudEnabled() ? new SupabaseNotificationRepo() : new LocalNotificationRepo();
  return notifRepo;
}

export function getPrefsRepo(): IPrefsRepository {
  if (prefsRepo) return prefsRepo;
  prefsRepo = isCloudEnabled() ? new SupabasePrefsRepo() : new LocalPrefsRepo();
  return prefsRepo;
}

export function getNoticeRepo(): INoticeRepository {
  if (noticeRepo) return noticeRepo;
  noticeRepo = isCloudEnabled() ? new SupabaseNoticeRepo() : new LocalNoticeRepo();
  return noticeRepo;
}

/** Lưu idempotent rồi fan-out qua các kênh đã đăng ký. Trả true khi tạo mới. */
export async function notify(draft: NotificationDraft, createdAt?: string): Promise<boolean> {
  const repo = getNotificationRepo();
  const ok = await repo.createIdempotent(createdAt ? { ...draft, createdAt } : draft);
  if (!ok) return false;
  const saved: Notification = {
    ...draft,
    id: draft.dedupKey,
    createdAt: createdAt ?? new Date().toISOString(),
  };
  await Promise.all(CHANNELS.map((c) => c.send(saved).catch(() => {})));
  return true;
}
