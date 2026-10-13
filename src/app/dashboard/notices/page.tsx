// Trang báo nghỉ của GV/quản lý (F2-03): form báo nghỉ 1 buổi + lịch bù đề xuất,
// list các lần đã báo. PH thấy ngay ở portal; sweep fan-out thành notification.
"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { useToast } from "@/components/ui/toast";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import EmptyState from "@/components/ui/empty-state";
import DatePicker from "@/components/ui/date-picker";
import { CardSkeleton } from "@/components/ui/skeleton";
import { ClassService, type GuitarClass } from "@/services/class.service";
import { getNoticeRepo } from "@/modules/notifications/container";
import type { ClassNotice } from "@/modules/notifications/domain";
import { apiFetch } from "@/lib/api-client";

export default function NoticesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [classes, setClasses] = useState<GuitarClass[]>([]);
  const [notices, setNotices] = useState<ClassNotice[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ classId: "", date: "", makeupDate: "", reason: "" });
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!user?.orgId) return;
    (async () => {
      try {
        const [cls, nts] = await Promise.all([
          ClassService.getAllClasses().catch(() => [] as GuitarClass[]),
          getNoticeRepo().listByOrg(user.orgId!),
        ]);
        // GV chỉ báo lớp mình dạy; quản lý thấy hết.
        setClasses(user.role === "teacher" ? cls.filter((c) => c.teacherId === user.uid) : cls);
        setNotices(nts);
      } catch {
        toast.error("Không tải được dữ liệu.");
      } finally {
        setLoading(false);
      }
    })();
  }, [user, toast]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.classId || !form.date) {
      toast.error("Chọn lớp và ngày nghỉ.");
      return;
    }
    setSending(true);
    try {
      await apiFetch("/api/reminders", {
        method: "POST",
        body: JSON.stringify({
          action: "notice",
          classId: form.classId,
          date: form.date,
          makeupDate: form.makeupDate || undefined,
          reason: form.reason,
        }),
      });
      if (user?.orgId) setNotices(await getNoticeRepo().listByOrg(user.orgId));
      setForm({ classId: "", date: "", makeupDate: "", reason: "" });
      toast.success("Đã báo nghỉ. Phụ huynh thấy ngay ở portal + nhận thông báo.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không báo nghỉ được.");
    } finally {
      setSending(false);
    }
  };

  if (loading) return <CardSkeleton />;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-lg font-bold text-neutral-900 dark:text-white">Báo nghỉ & học bù</h2>
        <p className="text-xs text-neutral-500">Báo nghỉ 1 buổi kèm ngày bù đề xuất. Phụ huynh nhận ngay, không chờ.</p>
      </div>

      <Card className="p-6">
        <form className="grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={handleSubmit}>
          <Select label="Lớp" required value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
            <option value="">— Chọn lớp —</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.schedule.dayOfWeek} · {c.schedule.time})
              </option>
            ))}
          </Select>
          <DatePicker label="Ngày nghỉ" value={form.date} onChange={(v) => setForm({ ...form, date: v })} required />
          <DatePicker label="Ngày bù đề xuất (không bắt buộc)" value={form.makeupDate} onChange={(v) => setForm({ ...form, makeupDate: v })} min={form.date || undefined} />
          <Input label="Lý do" placeholder="VD: GV đi công tác" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          <div className="flex items-end justify-end sm:col-span-2">
            <Button type="submit" disabled={sending}>
              {sending ? "Đang gửi..." : "Gửi báo nghỉ"}
            </Button>
          </div>
        </form>
      </Card>

      <div className="space-y-2">
        {notices.length === 0 ? (
          <EmptyState message="Chưa có báo nghỉ nào." />
        ) : (
          notices.map((n) => (
            <Card key={n.id} className="p-4">
              <p className="text-sm font-bold">
                {n.className} · nghỉ {n.date}
                {n.makeupDate ? ` · bù ${n.makeupDate}` : ""}
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                {n.reason ? `${n.reason} · ` : ""}bởi {n.byName}
              </p>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
