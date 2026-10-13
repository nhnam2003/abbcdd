// Module notifications — PORTS (interface repository + kênh gửi).
// Kênh trừu tượng từ đầu để sau gắn push PWA / Zalo OA / SMS / email
// mà không sửa planners. Hiện chỉ đăng ký InAppChannel (lưu Firestore).

import type { ClassNotice, Notification, NotificationDraft, NotificationType, NotifyPrefs } from "./domain";

export interface INotificationRepository {
  listByUid(uid: string): Promise<Notification[]>;
  countUnread(uid: string): Promise<number>;
  /** Tạo nếu chưa có dedupKey (idempotent). Trả false khi đã tồn tại. */
  createIdempotent(draft: NotificationDraft): Promise<boolean>;
  markRead(uid: string, id: string): Promise<void>;
  markAllRead(uid: string): Promise<void>;
}

export interface IPrefsRepository {
  get(uid: string): Promise<NotifyPrefs | null>;
  save(prefs: NotifyPrefs): Promise<void>;
}

export interface INoticeRepository {
  listByOrg(orgId: string): Promise<ClassNotice[]>;
  listUnfanned(orgId: string): Promise<ClassNotice[]>;
  create(input: Omit<ClassNotice, "id" | "createdAt">): Promise<ClassNotice>;
  markFannedOut(id: string): Promise<void>;
}

// Một kênh gửi (in-app, push, zalo...). send nhận đúng bản đã lưu.
export interface IChannel {
  readonly id: string;
  send(saved: Notification): Promise<void>;
}

export interface SweepSummary {
  created: number;
  skipped: number;
}

export type { ClassNotice, Notification, NotificationDraft, NotificationType, NotifyPrefs };
