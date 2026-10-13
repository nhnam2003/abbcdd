// Chuông thông báo dùng chung dashboard + portal (F2-03).
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { getNotificationRepo } from "@/modules/notifications/container";
import type { Notification } from "@/modules/notifications/domain";

export default function NotificationBell({ listHref }: { listHref: string }) {
  const { user } = useAuth();
  const [unread, setUnread] = useState(0);
  const [latest, setLatest] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const repo = getNotificationRepo();
        const [count, list] = await Promise.all([
          repo.countUnread(user.uid),
          repo.listByUid(user.uid),
        ]);
        if (!cancelled) {
          setUnread(count);
          setLatest(list.slice(0, 5));
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user) return null;

  return (
    <div className="relative">
      <button
        type="button"
        title="Thông báo"
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600 transition-all hover:bg-neutral-200 dark:bg-neutral-900 dark:text-neutral-400"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-2 w-72 rounded-xl border border-neutral-200 bg-white p-2 shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
            {latest.length === 0 && (
              <p className="p-3 text-center text-xs text-neutral-400">Chưa có thông báo nào.</p>
            )}
            {latest.map((n) => (
              <Link
                key={n.id}
                href={listHref}
                onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-2 hover:bg-neutral-50 dark:hover:bg-neutral-800"
              >
                <p className={`text-xs font-semibold ${n.read ? "text-neutral-500" : "text-neutral-900 dark:text-white"}`}>
                  {n.title}
                </p>
                <p className="mt-0.5 line-clamp-2 text-[11px] text-neutral-400">{n.body}</p>
              </Link>
            ))}
            <Link
              href={listHref}
              onClick={() => setOpen(false)}
              className="mt-1 block rounded-lg px-3 py-2 text-center text-xs font-bold text-brand-dark dark:text-brand-light"
            >
              Xem tất cả
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
