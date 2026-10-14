"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Loading from "@/components/ui/loading";
import EmptyState from "@/components/ui/empty-state";
import Badge from "@/components/ui/badge";
import DatePicker from "@/components/ui/date-picker";
import { useToast } from "@/components/ui/toast";
import NotificationBell from "@/components/reminders/notification-bell";
import { getNotificationRepo } from "@/modules/notifications/container";
import { uploadPaymentProof } from "@/shared/infra/storage/supabase-upload";
import { buildTransferContent, buildVietQrUrl } from "@/modules/billing/receipt";
import { apiFetch } from "@/lib/api-client";

interface PortalNotice {
  id: string; classId: string; className: string; date: string; makeupDate?: string | null; reason: string; byName: string;
}
interface PortalNotification {
  id: string; type: string; title: string; body: string; read: boolean; createdAt: string;
}

interface PortalData {
  org: { name: string; logoUrl?: string; bankBin?: string; accountNumber?: string; accountName?: string } | null;
  students: { id: string; name: string; guitarLevel?: string }[];
  classes: { id: string; name: string; schedule?: { dayOfWeek: string; time: string }; teacherName?: string }[];
  invoices: { id: string; studentId: string; month: string; monthKey: string; amount: number; status: string; proofStatus?: string; proofUrl?: string; ownerChecked?: boolean }[];
  sheets: { id: string; classId: string; date: string; records: { studentId: string; studentName: string; status: string; note: string }[] }[];
  materials: { id: string; title: string; url: string }[];
  leaves: { id: string; studentId: string; dateFrom: string; dateTo: string; reason: string; status: string }[];
  notices: PortalNotice[];
  canSelfPay?: boolean;
}

// Portal phụ huynh/HV (F2-01): lịch, điểm danh + nhận xét, nợ phí, xin nghỉ, tài liệu.
export default function PortalPage() {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState<PortalData | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [childId, setChildId] = useState("");
  const [leaveForm, setLeaveForm] = useState({ dateFrom: "", dateTo: "", reason: "" });
  const [myNotifs, setMyNotifs] = useState<PortalNotification[]>([]);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [user, loading, router]);

  useEffect(() => {
    if (!user || (user.role !== "parent" && user.role !== "student")) return;
    (async () => {
      try {
        const d = (await apiFetch("/api/portal/summary")) as PortalData;
        setData(d);
        if (d.students.length > 0) setChildId(d.students[0].id);
        try {
          const mine = await getNotificationRepo().listByUid(user.uid);
          setMyNotifs(mine.slice(0, 10));
        } catch {}
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Không tải được dữ liệu.");
      } finally {
        setLoadingData(false);
      }
    })();
  }, [user, toast]);

  if (loading) return <Loading />;
  if (!user) return null;
  if (user.role !== "parent" && user.role !== "student") {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <Card className="max-w-md p-8">
          <h2 className="text-xl font-semibold">Truy cập bị từ chối</h2>
          <p className="mt-2 text-sm text-neutral-500">Khu vực này dành cho phụ huynh và học viên.</p>
          <Link href="/" className="mt-6 inline-block text-neutral-500">← Về trang chủ</Link>
        </Card>
      </div>
    );
  }

  const handleLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!childId || !leaveForm.dateFrom || !leaveForm.dateTo) return;
    try {
      await apiFetch("/api/portal/leave", {
        method: "POST",
        body: JSON.stringify({ studentId: childId, ...leaveForm }),
      });
      setLeaveForm({ dateFrom: "", dateTo: "", reason: "" });
      const d = (await apiFetch("/api/portal/summary")) as PortalData;
      setData(d);
      toast.success("Đã gửi đơn xin nghỉ. Giáo viên duyệt sẽ tự tính nghỉ có phép.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không gửi được đơn.");
    }
  };

  const fmt = (n: number) =>
    new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(n);

  const childInvoices = (data?.invoices ?? []).filter((i) => i.studentId === childId && i.ownerChecked !== false);
  const debt = childInvoices.filter((i) => i.status === "pending").reduce((s, i) => s + i.amount, 0);
  const childLeaves = (data?.leaves ?? []).filter((l) => l.studentId === childId);
  const statusLabel: Record<string, string> = { pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Từ chối" };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">{data?.org?.name ?? "Cổng phụ huynh"}</h1>
          <p className="text-xs text-neutral-500">Xin chào, {user.displayName || user.email}</p>
        </div>
        <div className="flex items-center gap-2">
          <NotificationBell listHref="/portal#thong-bao" />
          <Button variant="ghost" size="sm" onClick={() => logout()}>Đăng xuất</Button>
        </div>
      </div>

      {loadingData ? (
        <Loading />
      ) : !data || data.students.length === 0 ? (
        <Card><EmptyState message="Chưa liên kết học viên nào. Liên hệ quản trị quán." /></Card>
      ) : (
        <>
          {data.students.length > 1 && (
            <Select label="Đang xem" value={childId} onChange={(e) => setChildId(e.target.value)}>
              {data.students.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
          )}

          <div className="grid grid-cols-2 gap-4">
            <Card className="p-5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Nợ phí</p>
              <p className="mt-2 text-lg font-bold text-rose-500">{fmt(debt)}</p>
            </Card>
            <Card className="p-5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Hóa đơn</p>
              <p className="mt-2 text-lg font-bold">{childInvoices.length}</p>
            </Card>
          </div>

          <Card className="p-5" >
            <p id="thong-bao" className="mb-3 scroll-mt-4 text-[10px] font-bold uppercase tracking-wider text-neutral-400">Thông báo</p>
            <div className="space-y-2 text-xs">
              {(data.notices ?? []).map((n) => (
                <div key={n.id} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900 dark:bg-amber-950/30">
                  <p className="font-semibold">Báo nghỉ: {n.className} · {n.date}{n.makeupDate ? ` · bù ${n.makeupDate}` : ""}</p>
                  <p className="text-neutral-500">{n.reason ? `${n.reason} · ` : ""}bởi {n.byName}</p>
                </div>
              ))}
              {myNotifs.filter((n) => !n.read).slice(0, 5).map((n) => (
                <div key={n.id} className="rounded-lg bg-neutral-50 px-3 py-2 dark:bg-neutral-950">
                  <p className="font-semibold">{n.title}</p>
                  <p className="text-neutral-500">{n.body}</p>
                </div>
              ))}
              {(data.notices ?? []).length === 0 && myNotifs.filter((n) => !n.read).length === 0 && (
                <p className="text-neutral-400">Không có thông báo mới.</p>
              )}
            </div>
          </Card>

          <Card className="p-5">
            <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-neutral-400">Lịch học</p>
            <div className="space-y-2 text-xs">
              {data.classes.map((c) => (
                <div key={c.id} className="rounded-lg bg-neutral-50 px-3 py-2 dark:bg-neutral-950">
                  <p className="font-semibold">{c.name}</p>
                  <p className="text-neutral-400">
                    {c.schedule?.dayOfWeek} · {c.schedule?.time} · {c.teacherName}
                  </p>
                </div>
              ))}
              {data.classes.length === 0 && <p className="text-neutral-400">Chưa xếp lớp nào.</p>}
            </div>
          </Card>

          <Card className="p-5">
            <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-neutral-400">Điểm danh gần đây</p>
            <div className="space-y-2 text-xs">
              {data.sheets.slice(0, 5).map((s) => {
                const r = s.records.find((x) => x.studentId === childId);
                if (!r) return null;
                return (
                  <div key={s.id} className="rounded-lg bg-neutral-50 px-3 py-2 dark:bg-neutral-950">
                    <p className="font-semibold">
                      {s.date} · {r.status === "present" ? "Có mặt" : r.status === "excused" ? "Có phép" : "Vắng"}
                    </p>
                    {r.note && <p className="text-neutral-400">Nhận xét: {r.note}</p>}
                  </div>
                );
              })}
              {data.sheets.length === 0 && <p className="text-neutral-400">Chưa có buổi điểm danh nào.</p>}
            </div>
          </Card>

          <Card className="p-5">
            <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-neutral-400">Hóa đơn của con</p>
            <div className="space-y-3 text-xs">
              {childInvoices.map((i) => (
                <InvoiceRow
                  key={i.id}
                  invoice={i}
                  org={data?.org ?? null}
                  onSubmitted={async () => {
                    const d = (await apiFetch("/api/portal/summary")) as PortalData;
                    setData(d);
                  }}
                />
              ))}
              {childInvoices.length === 0 && <p className="text-neutral-400">Chưa có hóa đơn nào.</p>}
            </div>
          </Card>

          <Card className="p-5">
            <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-neutral-400">Xin nghỉ</p>
            {(user.role === "parent" || data?.canSelfPay) ? (
              <form className="grid grid-cols-2 gap-3" onSubmit={handleLeave}>
              <DatePicker label="Từ ngày" value={leaveForm.dateFrom} onChange={(v) => setLeaveForm({ ...leaveForm, dateFrom: v })} required />
              <DatePicker label="Đến ngày" value={leaveForm.dateTo} onChange={(v) => setLeaveForm({ ...leaveForm, dateTo: v })} required min={leaveForm.dateFrom || undefined} />
              <div className="col-span-2">
                <Input label="Lý do" value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} />
              </div>
              <div className="col-span-2 flex justify-end">
                <Button type="submit">Gửi đơn</Button>
              </div>
            </form>
            ) : (
              <p className="text-xs text-neutral-400">Tài khoản học viên chưa được cấp quyền xin nghỉ. Nhờ giáo viên bật ở mục Học viên của tôi.</p>
            )}
            <div className="mt-3 space-y-2 text-xs">
              {childLeaves.map((l) => (
                <div key={l.id} className="flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 dark:bg-neutral-950">
                  <span>{l.dateFrom} → {l.dateTo}{l.reason ? ` · ${l.reason}` : ""}</span>
                  <Badge variant={l.status === "approved" ? "emerald" : l.status === "rejected" ? "rose" : "neutral"}>
                    {statusLabel[l.status] ?? l.status}
                  </Badge>
                </div>
              ))}
            </div>
          </Card>

          {data.materials.length > 0 && (
            <Card className="p-5">
              <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-neutral-400">Tài liệu</p>
              <div className="space-y-2 text-xs">
                {data.materials.map((m) => (
                  <a key={m.id} href={m.url} target="_blank" rel="noreferrer" className="block rounded-lg bg-neutral-50 px-3 py-2 font-semibold underline dark:bg-neutral-950">
                    {m.title}
                  </a>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

// 1 hóa đơn ở portal (F2-02): QR chuyển khoản + nộp biên lai + trạng thái duyệt.
function InvoiceRow({
  invoice,
  org,
  onSubmitted,
}: {
  invoice: PortalData["invoices"][number];
  org: PortalData["org"];
  onSubmitted: () => Promise<void>;
}) {
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const fmt = (n: number) =>
    new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(n);
  const proof = invoice.proofStatus ?? "none";
  const canSubmit = invoice.status === "pending" && (proof === "none" || proof === "rejected");
  const hasBank = Boolean(org?.bankBin && org?.accountNumber);
  const qrUrl =
    hasBank && invoice.status === "pending"
      ? buildVietQrUrl(
          org!.bankBin!,
          org!.accountNumber!,
          org?.accountName ?? "",
          invoice.amount,
          buildTransferContent(invoice.studentId, invoice.monthKey)
        )
      : null;

  const handleFile = async (f: File | null) => {
    if (!f) return;
    setSending(true);
    try {
      const url = await uploadPaymentProof(invoice.id, f);
      await apiFetch("/api/portal/payment-proof", {
        method: "POST",
        body: JSON.stringify({ invoiceId: invoice.id, proofUrl: url }),
      });
      await onSubmitted();
      toast.success("Đã nộp biên lai. GV sẽ kiểm tra và xác nhận.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không nộp được biên lai.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rounded-lg bg-neutral-50 px-3 py-2 dark:bg-neutral-950">
      <div className="flex items-center justify-between gap-2">
        <span>Tháng {invoice.month} · {fmt(invoice.amount)}</span>
        <Badge variant={invoice.status === "paid" ? "emerald" : proof === "submitted" ? "neutral" : "rose"}>
          {invoice.status === "paid"
            ? "Đã đóng"
            : proof === "submitted"
              ? "Chờ GV duyệt"
              : proof === "rejected"
                ? "Bị từ chối — nộp lại"
                : "Chưa đóng"}
        </Badge>
      </div>
      {invoice.status === "pending" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {qrUrl && (
            <Button variant="outline" size="sm" onClick={() => setShowQr((v) => !v)}>
              {showQr ? "Ẩn QR" : "QR chuyển khoản"}
            </Button>
          )}
          {canSubmit && (
            <label className="cursor-pointer rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[11px] font-semibold dark:border-neutral-700">
              {sending ? "Đang nộp..." : proof === "rejected" ? "Nộp lại biên lai" : "Nộp biên lai"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                disabled={sending}
                onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
              />
            </label>
          )}
        </div>
      )}
      {showQr && qrUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qrUrl} alt="QR chuyển khoản" className="mt-2 h-40 w-40 rounded-lg bg-white p-1" />
      )}
      {invoice.proofUrl && (
        <a href={invoice.proofUrl} target="_blank" rel="noreferrer" className="mt-1 block text-[11px] underline">
          Xem biên lai đã nộp
        </a>
      )}
    </div>
  );
}
