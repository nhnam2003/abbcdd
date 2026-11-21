// Notifications sweep — chạy phía client bằng quyền quản lý (RLS).
// Thay NestJS /notifications/sweep: nhắc nợ, lịch mai, báo nghỉ + auto-bill tháng.

import { getSupabaseClient } from "@/lib/supabase-client";
import { nowISO, monthKeyFromDate } from "@/shared/kernel/value-object";
import {
  DEFAULT_PREFS,
  dedupKey,
  addDaysISO,
  vnDayName,
  type ClassNotice,
  type NotificationDraft,
  type NotifyPrefs,
} from "./domain";
import {
  planOverdueNotifications,
  planTomorrowNotifications,
  planLeaveNotifications,
  type RecipientInput,
} from "./use-cases";
import { invoiceKey, monthLabel, planAutoBills } from "@/modules/billing/domain";
import { packageCovers, packageStatus } from "@/modules/packages/domain";
import { holdCoversMonth } from "@/modules/enrollments/domain";
import { getNotificationRepo } from "./container";

function sb() {
  const client = getSupabaseClient();
  if (!client) throw new Error("Chưa cấu hình Supabase.");
  return client;
}

function vnToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export interface SweepResult {
  planned: number;
  created: number;
  skipped: number;
  noticesFannedOut: number;
  autoBilled: number;
  autoSkipped: number;
}

export async function sweepNotifications(): Promise<SweepResult> {
  const client = sb();
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) throw new Error("Chưa đăng nhập.");
  const { data: me, error: meErr } = await client
    .from("users")
    .select("id, org_id, role")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (meErr || !me) throw new Error("Không tìm thấy hồ sơ.");
  const org = me.org_id as string;
  const role = me.role as string;
  if (!org) throw new Error("Tài khoản chưa thuộc tổ chức nào.");
  if (!["owner", "admin"].includes(role)) throw new Error("Chỉ quản lý quét nhắc.");

  const today = vnToday();
  const tomorrowIso = addDaysISO(today, 1);
  const tomorrowName = vnDayName(new Date(`${tomorrowIso}T12:00:00+07:00`));
  const now = nowISO();

  const [userRes, prefsRes, invRes, classRes, noticeRes] = await Promise.all([
    client.from("users").select("id, role, linked_student_ids").eq("org_id", org),
    client.from("notification_prefs").select("*").eq("org_id", org),
    client.from("invoices").select("*").eq("org_id", org).eq("status", "pending"),
    client.from("classes").select("*").eq("org_id", org).eq("active", true),
    client.from("class_notices").select("*").eq("org_id", org).eq("fanned_out", false),
  ]);
  for (const r of [userRes, prefsRes, invRes, classRes, noticeRes]) if (r.error) throw r.error;

  type UserRow = { id: string; role: string; linked_student_ids: string[] | null };
  const users = (userRes.data ?? []) as UserRow[];
  const recipients: RecipientInput[] = users
    .filter((u) => ["parent", "student", "teacher"].includes(u.role))
    .map((u) => ({
      uid: u.id,
      orgId: org,
      linkedStudentIds: u.role === "student" ? [u.id] : (u.linked_student_ids ?? []),
    }));

  const prefs = new Map<string, NotifyPrefs>();
  for (const p of prefsRes.data ?? []) {
    const v = p as Record<string, unknown>;
    prefs.set(v.uid as string, {
      uid: v.uid as string,
      orgId: org,
      ...DEFAULT_PREFS,
      overdueFee: (v.overdue_fee as boolean) ?? true,
      classTomorrow: (v.class_tomorrow as boolean) ?? true,
      teacherLeave: (v.teacher_leave as boolean) ?? true,
      paymentProof: (v.payment_proof as boolean) ?? true,
      autoBill: (v.auto_bill as boolean) ?? true,
    });
  }
  const prefsOf = (uid: string) => prefs.get(uid) ?? null;

  type InvRow = { id: string; student_id: string; student_name: string; month: string; amount: number; created_at: string };
  const invoices = ((invRes.data ?? []) as InvRow[]).map((v) => ({
    id: v.id,
    studentId: v.student_id,
    studentName: v.student_name,
    month: v.month,
    amount: Number(v.amount),
    status: "pending",
    createdAt: v.created_at,
  }));

  type ClassRow = {
    id: string; name: string; teacher_id: string; teacher_name: string;
    student_ids: string[] | null; schedule_day_of_week: string; schedule_time: string; tuition_rate: number;
  };
  const classes = ((classRes.data ?? []) as ClassRow[]).map((v) => ({
    id: v.id,
    name: v.name,
    schedule: { dayOfWeek: v.schedule_day_of_week, time: v.schedule_time },
    teacherId: v.teacher_id,
    teacherName: v.teacher_name,
    studentIds: v.student_ids ?? [],
    tuitionRate: Number(v.tuition_rate ?? 0),
  }));

  const drafts: NotificationDraft[] = [
    ...planOverdueNotifications(invoices, recipients, prefsOf, today, 7),
    ...planTomorrowNotifications(classes, recipients, prefsOf, tomorrowName, tomorrowIso),
  ];

  const notices = ((noticeRes.data ?? []) as Record<string, unknown>[]).map((v) => ({
    id: v.id as string,
    orgId: v.org_id as string,
    classId: v.class_id as string,
    className: v.class_name as string,
    date: v.date as string,
    makeupDate: (v.makeup_date as string | null) ?? undefined,
    reason: (v.reason as string) ?? "",
    byUid: v.by_uid as string,
    byName: (v.by_name as string) ?? "",
    fannedOut: (v.fanned_out as boolean) ?? false,
    createdAt: v.created_at as string,
  })) as ClassNotice[];
  const classById = new Map(classes.map((c) => [c.id, c]));
  for (const n of notices) {
    const cls = classById.get(n.classId);
    if (cls) drafts.push(...planLeaveNotifications(n, cls.studentIds, recipients, prefsOf));
  }

  const repo = getNotificationRepo();
  let created = 0;
  for (const draft of drafts) {
    if (await repo.createIdempotent(draft)) created++;
  }
  if (notices.length > 0) {
    const { error } = await client
      .from("class_notices")
      .update({ fanned_out: true })
      .in("id", notices.map((n) => n.id));
    if (error) throw error;
  }

  const auto = await autoMonthlyBills(client, org, monthKeyFromDate(today), today, now, classes);
  return {
    planned: drafts.length,
    created,
    skipped: drafts.length - created,
    noticesFannedOut: notices.length,
    autoBilled: auto.created,
    autoSkipped: auto.skipped,
  };
}

async function autoMonthlyBills(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  org: string,
  monthKey: string,
  today: string,
  now: string,
  classes: { id: string; name: string; studentIds: string[]; tuitionRate: number }[]
): Promise<{ created: number; skipped: number }> {
  const { data: orgRow, error: orgErr } = await client
    .from("organizations")
    .select("auto_invoice_month")
    .eq("id", org)
    .maybeSingle();
  if (orgErr) throw orgErr;
  if ((orgRow?.auto_invoice_month as string | null) === monthKey) return { created: 0, skipped: 0 };

  const [studentRes, pkgRes, enrRes, invRes, prefsRes, staffRes] = await Promise.all([
    client.from("students").select("id, name").eq("org_id", org),
    client.from("packages").select("*").eq("org_id", org),
    client.from("enrollments").select("student_id, class_id, from_date, to_date").eq("org_id", org).eq("status", "on-hold"),
    client.from("invoices").select("student_id, class_id").eq("org_id", org).eq("month_key", monthKey),
    client.from("notification_prefs").select("uid, auto_bill").eq("org_id", org),
    client.from("users").select("id").eq("org_id", org).in("role", ["owner", "admin"]),
  ]);
  for (const r of [studentRes, pkgRes, enrRes, invRes, prefsRes, staffRes]) if (r.error) throw r.error;

  const names = new Map((studentRes.data ?? []).map((s) => [(s as { id: string }).id, (s as { name: string }).name]));
  const existing = new Set(
    (invRes.data ?? []).map((r) => {
      const v = r as { student_id: string; class_id: string };
      return invoiceKey(v.student_id, v.class_id, monthKey);
    })
  );

  const pkgs = (pkgRes.data ?? []) as Record<string, unknown>[];
  const holds = (enrRes.data ?? []).map((r) => {
    const v = r as { student_id: string; class_id: string; from_date: string; to_date: string | null };
    return { studentId: v.student_id, classId: v.class_id, from: v.from_date, to: v.to_date ?? undefined };
  });

  const { picks, skippedPackaged, skippedHeld, skippedDup } = planAutoBills(
    classes.map((c) => ({ ...c, active: true })),
    (id) => names.get(id) ?? null,
    monthKey,
    existing,
    (sid, cid) =>
      pkgs.some((p) => {
        const pkg = {
          id: p.id as string,
          studentId: p.student_id as string,
          studentName: p.student_name as string,
          classId: (p.class_id as string | null) ?? undefined,
          totalSessions: p.total_sessions as number,
          usedSessions: p.used_sessions as number,
          price: Number(p.price ?? 0),
          startDate: p.start_date as string,
          expiryDate: p.expiry_date as string,
        };
        return pkg.studentId === sid && packageStatus(pkg, today) === "active" && packageCovers(pkg, cid, today);
      }),
    (sid, cid) => holds.some((h) => h.studentId === sid && h.classId === cid && holdCoversMonth(h.from, h.to, monthKey))
  );

  let created = 0;
  for (const p of picks) {
    const { error } = await client.from("invoices").insert({
      org_id: org,
      student_id: p.studentId,
      student_name: p.studentName,
      class_id: p.classId,
      class_name: p.className,
      month: monthLabel(monthKey),
      month_key: monthKey,
      amount: p.amount,
      status: "pending",
      owner_checked: false,
      created_by_uid: null,
    });
    if (error && error.code !== "23505") throw error;
    if (!error) created++;
  }

  await client.from("organizations").update({ auto_invoice_month: monthKey }).eq("id", org);

  if (created > 0) {
    const off = new Set(
      (prefsRes.data ?? [])
        .filter((r) => (r as { auto_bill: boolean }).auto_bill === false)
        .map((r) => (r as { uid: string }).uid)
    );
    const repo = getNotificationRepo();
    for (const m of staffRes.data ?? []) {
      const uid = (m as { id: string }).id;
      if (off.has(uid)) continue;
      await repo.createIdempotent({
        orgId: org,
        uid,
        type: "auto_bill",
        title: `Bill tháng ${monthLabel(monthKey)} chờ duyệt`,
        body: `Máy đã soạn ${created} hóa đơn tháng mới (bỏ gói buổi + bảo lưu). Chủ quán kiểm tra xong bấm Duyệt thì phụ huynh mới thấy để đóng.`,
        link: "/dashboard/billing",
        dedupKey: dedupKey("auto_bill", monthKey, uid),
        read: false,
      });
    }
  }

  return { created, skipped: skippedPackaged + skippedHeld + skippedDup };
}
