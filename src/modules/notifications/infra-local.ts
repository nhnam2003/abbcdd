// Module notifications — INFRA local (fallback khi chưa cấu hình Firebase).
import { nowISO } from "@/shared/kernel/value-object";
import type { ClassNotice, Notification, NotificationDraft, NotifyPrefs } from "./domain";
import type { INoticeRepository, INotificationRepository, IPrefsRepository } from "./ports";

const N_KEY = "may_guitar_notifications";
const P_KEY = "may_guitar_notify_prefs";
const C_KEY = "may_guitar_class_notices";

function read<T>(k: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(k) ?? "[]") as T[];
  } catch {
    return [];
  }
}
function write(k: string, v: unknown): void {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
}

export class LocalNotificationRepo implements INotificationRepository {
  async listByUid(uid: string): Promise<Notification[]> {
    return read<Notification>(N_KEY)
      .filter((n) => n.uid === uid)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 100);
  }
  async countUnread(uid: string): Promise<number> {
    return (await this.listByUid(uid)).filter((n) => !n.read).length;
  }
  async createIdempotent(draft: NotificationDraft): Promise<boolean> {
    const all = read<Notification>(N_KEY);
    if (all.some((n) => n.dedupKey === draft.dedupKey)) return false;
    write(N_KEY, [{ ...draft, id: `nt-${Date.now()}`, createdAt: draft.createdAt ?? nowISO() }, ...all]);
    return true;
  }
  async markRead(uid: string, id: string): Promise<void> {
    write(
      N_KEY,
      read<Notification>(N_KEY).map((n) => (n.id === id && n.uid === uid ? { ...n, read: true } : n))
    );
  }
  async markAllRead(uid: string): Promise<void> {
    write(
      N_KEY,
      read<Notification>(N_KEY).map((n) => (n.uid === uid ? { ...n, read: true } : n))
    );
  }
}

export class LocalPrefsRepo implements IPrefsRepository {
  async get(uid: string): Promise<NotifyPrefs | null> {
    return read<NotifyPrefs>(P_KEY).find((p) => p.uid === uid) ?? null;
  }
  async save(prefs: NotifyPrefs): Promise<void> {
    const all = read<NotifyPrefs>(P_KEY).filter((p) => p.uid !== prefs.uid);
    write(P_KEY, [...all, { ...prefs, updatedAt: nowISO() }]);
  }
}

export class LocalNoticeRepo implements INoticeRepository {
  async listByOrg(orgId: string): Promise<ClassNotice[]> {
    return read<ClassNotice>(C_KEY)
      .filter((n) => n.orgId === orgId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async listUnfanned(orgId: string): Promise<ClassNotice[]> {
    return (await this.listByOrg(orgId)).filter((n) => !n.fannedOut);
  }
  async create(input: Omit<ClassNotice, "id" | "createdAt">): Promise<ClassNotice> {
    const created: ClassNotice = { ...input, id: `cn-${Date.now()}`, createdAt: nowISO() };
    write(C_KEY, [created, ...read<ClassNotice>(C_KEY)]);
    return created;
  }
  async markFannedOut(id: string): Promise<void> {
    write(
      C_KEY,
      read<ClassNotice>(C_KEY).map((n) => (n.id === id ? { ...n, fannedOut: true } : n))
    );
  }
}
