// Tự quét nhắc 1 lần/ngày khi quản lý mở dashboard (F2-03).
// Chưa có Blaze/Cron nên trigger ở client; sweep server idempotent nên gọi lặp an toàn.

"use client";

import { useEffect } from "react";
import { useAuth } from "@/context/auth-context";
import { apiFetch } from "@/lib/api-client";

function vnToday(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default function AutoSweep() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user || (user.role !== "owner" && user.role !== "admin") || !user.orgId) return;
    const key = `reminders-sweep-${user.orgId}`;
    let last = "";
    try {
      last = localStorage.getItem(key) ?? "";
    } catch {}
    if (last === vnToday()) return;
    (async () => {
      try {
        await apiFetch("/api/reminders", { method: "POST", body: JSON.stringify({ action: "sweep" }) });
        try {
          localStorage.setItem(key, vnToday());
        } catch {}
      } catch {
        // Im lặng: nút "Quét nhắc ngay" ở trang thông báo để chạy tay.
      }
    })();
  }, [user]);
  return null;
}
