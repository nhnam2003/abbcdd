// Trang thông báo của tôi (F2-03): list + lọc chưa đọc + đánh dấu đã đọc.
// Manager có thêm nút "Quét nhắc ngay" gọi sweep server (test tay trong 24h).
"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { useToast } from "@/components/ui/toast";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Badge from "@/components/ui/badge";
import EmptyState from "@/components/ui/empty-state";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getNotificationRepo } from "@/modules/notifications/container";
import type { Notification, NotificationType } from "@/modules/notifications/domain";
import { apiFetch } from "@/lib/api-client";

const TYPE_LABEL: Record<NotificationType, string> = {
  overdue_fee: "Nhắc phí",
  class_tomorrow: "Nhắc lịch",
  teacher_leave: "Báo nghỉ",
  payment_proof: "Biên lai",
  auto_bill: "Bill tháng",
  new_lead: "Lead mới",
};

export default function NotificationsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [list, setList] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [lastSweep, setLastSweep] = useState<string | null>(null);

  const reload = async (uid: string) => {
    setList(await getNotificationRepo().listByUid(uid));
  };

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        await reload(user.uid);
      } catch {
        toast.error("Không tải được thông báo. Kiểm tra mạng rồi thử lại.");
      } finally {
        setLoading(false);
      }
    })();
  }, [user, toast]);

  const handleRead = async (id: string) => {
    if (!user) return;
    await getNotificationRepo().markRead(user.uid, id);
    setList((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const handleAllRead = async () => {
    if (!user) return;
    await getNotificationRepo().markAllRead(user.uid);
    setList((prev) => prev.map((n) => ({ ...n, read: true })));
    toast.success("Đã đánh dấu đọc tất cả.");
  };

  const handleSweep = async () => {
    setSweeping(true);
    try {
      const r = (await apiFetch("/api/reminders", {
        method: "POST",
        body: JSON.stringify({ action: "sweep" }),
      })) as { created: number; skipped: number };
      setLastSweep(`Tạo ${r.created} · bỏ qua ${r.skipped} (đã gửi rồi)`);
      if (user) await reload(user.uid);
      toast.success(`Quét xong: tạo ${r.created} thông báo.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không quét được.");
    } finally {
      setSweeping(false);
    }
  };

  const isManager = user?.role === "owner" || user?.role === "admin";
  const shown = onlyUnread ? list.filter((n) => !n.read) : list;

  if (loading) return <CardSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Thông báo</h2>
          <p className="text-xs text-neutral-500">Nhắc phí quá hạn, lịch ngày mai, GV báo nghỉ + lịch bù.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setOnlyUnread((v) => !v)}>
            {onlyUnread ? "Hiện tất cả" : "Chỉ chưa đọc"}
          </Button>
          {list.some((n) => !n.read) && (
            <Button variant="outline" size="sm" onClick={handleAllRead}>
              Đọc tất cả
            </Button>
          )}
        </div>
      </div>

      {isManager && (
        <Card className="p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-bold">Quét nhắc ngay</p>
              <p className="mt-1 text-[11px] text-neutral-400">
                Hệ tự quét mỗi ngày khi quản lý mở app. Bấm để quét tay (không gửi trùng).
                {lastSweep ? ` Kết quả: ${lastSweep}.` : ""}
              </p>
            </div>
            <Button size="sm" onClick={handleSweep} disabled={sweeping}>
              {sweeping ? "Đang quét..." : "Quét nhắc ngay"}
            </Button>
          </div>
        </Card>
      )}

      {shown.length === 0 ? (
        <EmptyState message={list.length === 0 ? "Chưa có thông báo nào." : "Đã đọc hết. Hẹn lịch mới sẽ báo ở đây."} />
      ) : (
        <div className="space-y-2">
          {shown.map((n) => (
            <Card key={n.id} className={`p-4 ${n.read ? "opacity-70" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge variant={n.read ? "neutral" : n.type === "overdue_fee" ? "rose" : "emerald"}>
                      {TYPE_LABEL[n.type]}
                    </Badge>
                    <span className="text-[10px] text-neutral-400">{n.createdAt.slice(0, 10)}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-bold">{n.title}</p>
                  <p className="mt-0.5 text-xs text-neutral-500">{n.body}</p>
                </div>
                {!n.read && (
                  <Button variant="ghost" size="sm" onClick={() => handleRead(n.id)}>
                    Đánh dấu đọc
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
