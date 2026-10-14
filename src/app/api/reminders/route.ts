// API nhắc tự động (F2-03) — chạy bằng Admin SDK (bypass rules để fan-out).
// POST /api/reminders {action:"sweep", dryRun?} — owner/admin: quét nợ quá hạn 7 ngày,
//   lịch ngày mai, báo nghỉ chưa fan-out → tạo notifications idempotent.
// POST /api/reminders {action:"notice", classId, date, makeupDate?, reason} — GV
//   (chỉ lớp mình dạy) / manager: báo nghỉ 1 buổi. PH thấy ngay ở portal;
//   sweep kế tiếp fan-out thành notification.
// Client manager tự gọi sweep 1 lần/ngày khi mở dashboard (không cần Blaze/Cron).

import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, initAdmin, isAdminConfigured } from "@/lib/firebase-admin";
import { getCaller, deny, bad } from "../_lib/authz";
import {
  addDaysISO,
  dedupKey,
  proofReviewedBody,
  proofReviewedTitle,
  vnDayName,
  type ClassNotice,
} from "@/modules/notifications/domain";
import {
  planLeaveNotifications,
  planOverdueNotifications,
  planTomorrowNotifications,
  validateNoticeInput,
  type RecipientInput,
} from "@/modules/notifications/use-cases";
import type { NotificationDraft, NotifyPrefs } from "@/modules/notifications/ports";

function vnToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function vnTomorrow(): { iso: string; dayName: string } {
  const iso = addDaysISO(vnToday(), 1);
  // 12h trưa VN tránh lệch DST/biên.
  const d = new Date(`${iso}T12:00:00+07:00`);
  return { iso, dayName: vnDayName(d) };
}

async function saveIdempotent(
  db: FirebaseFirestore.Firestore,
  draft: NotificationDraft,
  createdAt: string
): Promise<boolean> {
  const dup = await db.collection("notifications").where("dedupKey", "==", draft.dedupKey).limit(1).get();
  if (!dup.empty) return false;
  await db.collection("notifications").add({ ...draft, createdAt });
  return true;
}

export async function POST(req: NextRequest) {
  const caller = await getCaller(req);
  if (!caller) return deny();
  if (!isAdminConfigured()) return deny("Chưa cấu hình Admin SDK.");
  initAdmin();
  const db = getAdminDb()!;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = body?.action as string | undefined;

  // --- Báo nghỉ (GV chỉ lớp mình dạy, manager mọi lớp org mình) ---
  if (action === "notice") {
    if (!["owner", "admin", "teacher"].includes(caller.role)) return deny("Chỉ GV/quản lý báo nghỉ.");
    try {
      validateNoticeInput({
        classId: body?.classId as string | undefined,
        date: body?.date as string | undefined,
        makeupDate: body?.makeupDate as string | undefined,
        reason: body?.reason as string | undefined,
      });
    } catch (e) {
      return bad(e instanceof Error ? e.message : "Dữ liệu không hợp lệ.");
    }
    const orgId = caller.orgId!;
    const classSnap = await db.collection("classes").doc(body!.classId as string).get();
    if (!classSnap.exists) return bad("Lớp không tồn tại.");
    const cls = classSnap.data() as { orgId: string; name: string; teacherId: string; teacherName: string };
    if (cls.orgId !== orgId) return deny();
    if (caller.role === "teacher" && cls.teacherId !== caller.uid) {
      return deny("Bạn chỉ được báo nghỉ lớp mình dạy.");
    }
    const me = await db.collection("users").doc(caller.uid).get();
    const ref = await db.collection("class_notices").add({
      orgId,
      classId: classSnap.id,
      className: cls.name,
      date: body!.date,
      makeupDate: (body!.makeupDate as string) || null,
      reason: ((body!.reason as string) ?? "").slice(0, 500),
      byUid: caller.uid,
      byName: (me.data()?.displayName as string) ?? cls.teacherName,
      fannedOut: false,
      createdAt: new Date().toISOString(),
    });
    return NextResponse.json({ id: ref.id });
  }

  // --- Duyệt biên lai (F2-02): GV chỉ lớp mình dạy, manager mọi bill org mình ---
  if (action === "review") {
    if (!["owner", "admin", "teacher"].includes(caller.role)) return deny("Chỉ GV/quản lý duyệt biên lai.");
    const invoiceId = body?.invoiceId as string | undefined;
    const approve = body?.approve as boolean | undefined;
    if (!invoiceId || typeof approve !== "boolean") return bad("Thiếu hóa đơn / kết quả duyệt.");
    const orgId = caller.orgId!;
    const ref = db.collection("invoices").doc(invoiceId);
    const snap = await ref.get();
    if (!snap.exists) return bad("Hóa đơn không tồn tại.");
    const inv = snap.data() as {
      orgId: string; studentId: string; studentName: string; month: string; amount: number;
      status: string; classId: string; proofStatus?: string; proofSubmittedAt?: string; ownerChecked?: boolean;
    };
    if (inv.orgId !== orgId) return deny();
    if (inv.ownerChecked === false) return bad("Bill tháng này chủ quán chưa duyệt, chưa thu được.");
    if (inv.status !== "pending" || (inv.proofStatus ?? "none") !== "submitted") {
      return bad("Không có biên lai nào đang chờ duyệt.");
    }
    if (caller.role === "teacher") {
      const cls = await db.collection("classes").doc(inv.classId).get();
      if (!cls.exists || (cls.data()?.teacherId as string) !== caller.uid) {
        return deny("Bạn chỉ được duyệt bill lớp mình dạy.");
      }
    }
    const now = new Date().toISOString();
    if (approve) {
      await ref.update({ proofStatus: "approved", status: "paid", paidAt: now });
    } else {
      await ref.update({ proofStatus: "rejected" });
    }
    // Báo PH/HV có liên kết (tôn trọng prefs tắt).
    try {
      const linked = await db
        .collection("users")
        .where("orgId", "==", orgId)
        .where("role", "in", ["parent", "student"])
        .get();
      const prefsSnap = await db.collection("notification_prefs").where("orgId", "==", orgId).get();
      const off = new Set(
        prefsSnap.docs.filter((d) => (d.data().paymentProof as boolean) === false).map((d) => d.id)
      );
      const stamp = (inv.proofSubmittedAt as string) ?? now;
      for (const u of linked.docs) {
        const ids = (u.data().linkedStudentIds as string[]) ?? (u.data().role === "student" ? [u.id] : []);
        if (!ids.includes(inv.studentId) || off.has(u.id)) continue;
        const key = dedupKey("payment_proof", `${snap.id}|${stamp}|${approve ? "ok" : "no"}`, u.id);
        const dup = await db.collection("notifications").where("dedupKey", "==", key).limit(1).get();
        if (!dup.empty) continue;
        await db.collection("notifications").add({
          orgId,
          uid: u.id,
          type: "payment_proof",
          title: proofReviewedTitle(approve),
          body: proofReviewedBody(inv.month, inv.amount, approve),
          link: "/portal",
          dedupKey: key,
          read: false,
          createdAt: now,
        });
      }
    } catch {}
    return NextResponse.json({ ok: true, approved: approve });
  }

  // --- Sweep (manager) ---
  if (action === "sweep") {
    if (!["owner", "admin"].includes(caller.role)) return deny("Chỉ quản lý quét nhắc.");
    const orgId = caller.orgId!;
    const dryRun = body?.dryRun === true;
    const today = vnToday();
    const tomorrow = vnTomorrow();
    const now = new Date().toISOString();

    const [userSnap, prefsSnap, invSnap, classSnap, noticeSnap] = await Promise.all([
      db.collection("users").where("orgId", "==", orgId).get(),
      db.collection("notification_prefs").where("orgId", "==", orgId).get(),
      db.collection("invoices").where("orgId", "==", orgId).where("status", "==", "pending").get(),
      db.collection("classes").where("orgId", "==", orgId).where("active", "==", true).get(),
      db.collection("class_notices").where("orgId", "==", orgId).where("fannedOut", "==", false).get(),
    ]);

    const recipients: RecipientInput[] = userSnap.docs
      .filter((d) => ["parent", "student", "teacher"].includes(d.data().role as string))
      .map((d) => ({
        uid: d.id,
        orgId,
        linkedStudentIds:
          d.data().role === "student" ? [d.id] : ((d.data().linkedStudentIds as string[]) ?? []),
      }));
    // Student đọc theo studentId hồ sơ (khác uid login) — portal F2-01 đã map client;
    // ở đây giữ uid==studentId khi trùng, còn lại PH là kênh chính.
    const prefs = new Map<string, NotifyPrefs>();
    for (const d of prefsSnap.docs) prefs.set(d.id, { uid: d.id, ...(d.data() as object) } as NotifyPrefs);
    const prefsOf = (uid: string) => prefs.get(uid) ?? null;

    const invoices = invSnap.docs.map((d) => {
      const v = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        studentId: v.studentId as string,
        studentName: v.studentName as string,
        month: v.month as string,
        amount: v.amount as number,
        status: "pending",
        createdAt: v.createdAt as string | undefined,
      };
    });
    const classes = classSnap.docs.map((d) => {
      const v = d.data() as Record<string, unknown>;
      const s = (v.schedule as { dayOfWeek: string; time: string }) ?? { dayOfWeek: "", time: "" };
      return {
        id: d.id,
        name: v.name as string,
        schedule: s,
        teacherId: v.teacherId as string,
        teacherName: v.teacherName as string,
        studentIds: (v.studentIds as string[]) ?? [],
        tuitionRate: (v.tuitionRate as number) ?? 0,
      };
    });

    const drafts: NotificationDraft[] = [
      ...planOverdueNotifications(invoices, recipients, prefsOf, today, 7),
      ...planTomorrowNotifications(classes, recipients, prefsOf, tomorrow.dayName, tomorrow.iso),
    ];

    // Báo nghỉ chưa fan-out → fan-out + đánh dấu.
    const notices = noticeSnap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as ClassNotice);
    const classById = new Map(classes.map((c) => [c.id, c]));
    for (const n of notices) {
      const cls = classById.get(n.classId);
      if (!cls) continue;
      drafts.push(...planLeaveNotifications(n, cls.studentIds, recipients, prefsOf));
    }

    let created = 0;
    if (!dryRun) {
      for (const draft of drafts) {
        if (await saveIdempotent(db, draft, now)) created++;
      }
      await Promise.all(notices.map((n) => db.collection("class_notices").doc(n.id).update({ fannedOut: true })));
    }

    // Bill tháng máy soạn (F2-02+): 1 lần/tháng/org, chờ chủ duyệt mới hiệu lực.
    const monthKey = today.slice(0, 7);
    const auto = await autoMonthlyBills(db, orgId, monthKey, today, now, dryRun, classes);
    return NextResponse.json({
      today,
      tomorrow: tomorrow.iso,
      planned: drafts.length,
      created: dryRun ? 0 : created,
      skipped: dryRun ? drafts.length : drafts.length - created,
      noticesFannedOut: dryRun ? 0 : notices.length,
      autoBilled: auto.created,
      autoSkipped: auto.skipped,
    });
  }

  return bad("Thiếu action (sweep | notice).");
}

// Tháng đầu GV tạo tay; các tháng sau máy soạn pending + ownerChecked=false,
// chủ quán duyệt thì portal mới hiện. Idempotent: cờ autoInvoiceMonth/org +
// check trùng (studentId, classId, monthKey).
async function autoMonthlyBills(
  db: FirebaseFirestore.Firestore,
  orgId: string,
  monthKey: string,
  today: string,
  now: string,
  dryRun: boolean,
  classes: { id: string; name: string; studentIds: string[]; teacherId: string; teacherName: string; tuitionRate: number }[]
): Promise<{ created: number; skipped: number }> {
  const { planAutoBills, monthLabel, invoiceKey } = await import("@/modules/billing/domain");
  const { packageStatus, packageCovers } = await import("@/modules/packages/domain");
  const { holdCoversMonth } = await import("@/modules/enrollments/domain");
  const { autoBillBody, autoBillTitle, dedupKey } = await import("@/modules/notifications/domain");

  const orgRef = db.collection("organizations").doc(orgId);
  const orgSnap = await orgRef.get();
  if ((orgSnap.data()?.autoInvoiceMonth as string) === monthKey) {
    return { created: 0, skipped: 0 };
  }
  const [studentSnap, pkgSnap, enrSnap, invSnap, prefsSnap, staffSnap] = await Promise.all([
    db.collection("students").where("orgId", "==", orgId).get(),
    db.collection("packages").where("orgId", "==", orgId).get(),
    db.collection("enrollments").where("orgId", "==", orgId).where("status", "==", "on-hold").get(),
    db.collection("invoices").where("orgId", "==", orgId).where("monthKey", "==", monthKey).get(),
    db.collection("notification_prefs").where("orgId", "==", orgId).get(),
    db.collection("users").where("orgId", "==", orgId).where("role", "in", ["owner", "admin"]).get(),
  ]);

  const names = new Map(studentSnap.docs.map((d) => [d.id, (d.data().name as string) ?? "Học viên"]));
  const existing = new Set(
    invSnap.docs.map((d) => invoiceKey(d.data().studentId as string, d.data().classId as string, monthKey))
  );
  const pkgs = pkgSnap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as {
    id: string; studentId: string; studentName: string; classId?: string; totalSessions: number; usedSessions: number;
    price: number; startDate: string; expiryDate: string;
  });
  const holds = enrSnap.docs.map((d) => d.data() as { studentId: string; classId: string; from: string; to?: string });

  const { picks, skippedPackaged, skippedHeld, skippedDup } = planAutoBills(
    classes.map((c) => ({ id: c.id, name: c.name, studentIds: c.studentIds, tuitionRate: c.tuitionRate, active: true })),
    (id) => names.get(id) ?? null,
    monthKey,
    existing,
    (sid, cid) => pkgs.some((p) => p.studentId === sid && packageStatus(p, today) === "active" && packageCovers(p, cid, today)),
    (sid, cid) => holds.some((h) => h.studentId === sid && h.classId === cid && holdCoversMonth(h.from, h.to, monthKey))
  );

  let created = 0;
  if (!dryRun) {
    for (const p of picks) {
      const dup = await db
        .collection("invoices")
        .where("orgId", "==", orgId)
        .where("studentId", "==", p.studentId)
        .where("classId", "==", p.classId)
        .where("monthKey", "==", monthKey)
        .limit(1)
        .get();
      if (!dup.empty) continue;
      await db.collection("invoices").add({
        orgId,
        studentId: p.studentId,
        studentName: p.studentName,
        classId: p.classId,
        className: p.className,
        month: monthLabel(monthKey),
        monthKey,
        amount: p.amount,
        status: "pending",
        ownerChecked: false,
        createdByUid: "auto-sweep",
        createdAt: now,
      });
      created++;
    }
    await orgRef.update({ autoInvoiceMonth: monthKey });
    if (created > 0) {
      const off = new Set(
        prefsSnap.docs.filter((d) => (d.data().autoBill as boolean) === false).map((d) => d.id)
      );
      for (const m of staffSnap.docs) {
        if (off.has(m.id)) continue;
        const key = dedupKey("auto_bill", monthKey, m.id);
        const dup = await db.collection("notifications").where("dedupKey", "==", key).limit(1).get();
        if (!dup.empty) continue;
        await db.collection("notifications").add({
          orgId,
          uid: m.id,
          type: "auto_bill",
          title: autoBillTitle(monthLabel(monthKey)),
          body: autoBillBody(created),
          link: "/dashboard/billing",
          dedupKey: key,
          read: false,
          createdAt: now,
        });
      }
    }
  }
  return { created: dryRun ? picks.length : created, skipped: skippedPackaged + skippedHeld + skippedDup };
}
