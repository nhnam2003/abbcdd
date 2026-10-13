// API nộp biên lai CK (F2-02): PH/HV nộp ảnh bill sau khi chuyển khoản.
// POST /api/portal/payment-proof {invoiceId, proofUrl} → gắn biên lai (submitted)
// + báo GV dạy lớp đó và quản lý duyệt. GV duyệt ở dashboard billing.

import { NextRequest, NextResponse } from "next/server";
import { initAdmin, getAdminDb, isAdminConfigured } from "@/lib/firebase-admin";
import { getCaller, deny, bad } from "../../_lib/authz";
import {
  dedupKey,
  proofSubmittedBody,
  proofSubmittedTitle,
} from "@/modules/notifications/domain";

export async function POST(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return deny();
  if (caller.role !== "parent" && caller.role !== "student") return deny("Chỉ phụ huynh/học viên nộp biên lai.");
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const db = getAdminDb()!;

  const body = (await req.json().catch(() => null)) as { invoiceId?: string; proofUrl?: string } | null;
  if (!body?.invoiceId || !body?.proofUrl) return bad("Thiếu hóa đơn / ảnh biên lai.");
  if (!/^https:\/\//.test(body.proofUrl)) return bad("Link biên lai không hợp lệ.");

  const me = await db.collection("users").doc(caller.uid).get();
  const studentIds = (me.data()?.linkedStudentIds as string[]) ?? [];
  if (caller.role === "student" && studentIds.length === 0) {
    return bad("Tài khoản chưa liên kết học viên nào. Liên hệ quản trị quán.");
  }

  const ref = db.collection("invoices").doc(body.invoiceId);
  const snap = await ref.get();
  if (!snap.exists) return bad("Hóa đơn không tồn tại.");
  const inv = snap.data() as {
    orgId: string; studentId: string; studentName: string; month: string; monthKey: string;
    amount: number; status: string; classId: string; className: string; proofStatus?: string;
  };
  if (inv.orgId !== caller.orgId) return deny();
  if (!studentIds.includes(inv.studentId)) return deny("Hóa đơn không phải của con bạn.");
  if (inv.status !== "pending") return bad("Hóa đơn này đã đóng, không cần nộp biên lai.");
  if (inv.proofStatus === "submitted") return bad("Biên lai đang chờ duyệt, vui lòng đợi GV xác nhận.");

  const now = new Date().toISOString();
  await ref.update({
    proofUrl: body.proofUrl,
    proofStatus: "submitted",
    proofSubmittedAt: now,
    paymentMethod: "transfer",
  });

  // Báo GV dạy lớp + quản lý org (tôn trọng prefs tắt).
  try {
    const clsSnap = await db.collection("classes").doc(inv.classId).get();
    const teacherId = (clsSnap.data()?.teacherId as string) ?? "";
    const staffSnap = await db
      .collection("users")
      .where("orgId", "==", inv.orgId)
      .where("role", "in", ["owner", "admin"])
      .get();
    const uids = new Set<string>([teacherId, ...staffSnap.docs.map((d) => d.id)]);
    uids.delete("");
    const prefsSnap = await db.collection("notification_prefs").where("orgId", "==", inv.orgId).get();
    const off = new Set(
      prefsSnap.docs.filter((d) => (d.data().paymentProof as boolean) === false).map((d) => d.id)
    );
    for (const uid of uids) {
      if (off.has(uid)) continue;
      const key = dedupKey("payment_proof", `${snap.id}|${now}`, uid);
      const dup = await db.collection("notifications").where("dedupKey", "==", key).limit(1).get();
      if (!dup.empty) continue;
      await db.collection("notifications").add({
        orgId: inv.orgId,
        uid,
        type: "payment_proof",
        title: proofSubmittedTitle(),
        body: proofSubmittedBody(inv.studentName, inv.month, inv.amount),
        link: "/dashboard/billing",
        dedupKey: key,
        read: false,
        createdAt: now,
      });
    }
  } catch {}

  return NextResponse.json({ ok: true });
}
