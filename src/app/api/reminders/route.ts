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
  toISODate,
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
    return NextResponse.json({
      today,
      tomorrow: tomorrow.iso,
      planned: drafts.length,
      created: dryRun ? 0 : created,
      skipped: dryRun ? drafts.length : drafts.length - created,
      noticesFannedOut: dryRun ? 0 : notices.length,
    });
  }

  return bad("Thiếu action (sweep | notice).");
}
