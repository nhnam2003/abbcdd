// Module notifications — USE-CASES.
// Planners thuần (không firebase): nhận data thô → trả NotificationDraft.
// Persistence + fan-out kênh nằm ở container / API sweep, giữ hàm này test được.

import {
  dedupKey,
  daysBetween,
  isOverdueDays,
  leaveBody,
  leaveTitle,
  overdueBody,
  overdueTitle,
  prefOf,
  tomorrowBody,
  tomorrowTitle,
  type ClassNotice,
  type NotificationDraft,
  type NotificationType,
  type NotifyPrefs,
} from "./domain";

export interface OverdueInvoiceInput {
  id: string;
  studentId: string;
  studentName: string;
  month: string;
  amount: number;
  status: string;
  createdAt?: string;
}

export interface RecipientInput {
  uid: string;
  orgId: string;
  // Với PH: các HV đang liên kết. Với HV: [chính mình].
  linkedStudentIds: string[];
}

// Hóa đơn pending quá hạn grace ngày → 1 draft cho mỗi người nhận liên quan.
// Audience của dedup = invoice.id nên sweep chạy lặp không tạo trùng.
export function planOverdueNotifications(
  invoices: OverdueInvoiceInput[],
  recipients: RecipientInput[],
  prefsOf: (uid: string) => NotifyPrefs | null,
  todayISO: string,
  grace = 7
): NotificationDraft[] {
  const drafts: NotificationDraft[] = [];
  for (const inv of invoices) {
    if (inv.status !== "pending") continue;
    if (!isOverdueDays(inv.createdAt, todayISO, grace)) continue;
    const days = inv.createdAt ? daysBetween(inv.createdAt.slice(0, 10), todayISO) : grace;
    for (const r of recipients) {
      if (!r.linkedStudentIds.includes(inv.studentId)) continue;
      if (!prefOf(prefsOf(r.uid), "overdue_fee")) continue;
      drafts.push({
        orgId: r.orgId,
        uid: r.uid,
        type: "overdue_fee",
        title: overdueTitle(),
        body: overdueBody(inv.studentName, inv.month, inv.amount, days),
        link: "/portal",
        dedupKey: dedupKey("overdue_fee", inv.id, r.uid),
        read: false,
      });
    }
  }
  return drafts;
}

export interface TomorrowClassInput {
  id: string;
  name: string;
  schedule: { dayOfWeek: string; time: string };
  teacherId: string;
  teacherName: string;
  studentIds: string[];
}

// Lớp có lịch đúng thứ của ngày mai → nhắc PH/HV của lớp + GV dạy.
export function planTomorrowNotifications(
  classes: TomorrowClassInput[],
  recipients: RecipientInput[],
  prefsOf: (uid: string) => NotifyPrefs | null,
  tomorrowDayName: string,
  dateKey: string
): NotificationDraft[] {
  const drafts: NotificationDraft[] = [];
  for (const c of classes) {
    if (!c.schedule || c.schedule.dayOfWeek !== tomorrowDayName) continue;
    for (const r of recipients) {
      const isParentOfClass = r.linkedStudentIds.some((id) => c.studentIds.includes(id));
      const isTeacherOfClass = r.uid === c.teacherId;
      if (!isParentOfClass && !isTeacherOfClass) continue;
      if (!prefOf(prefsOf(r.uid), "class_tomorrow")) continue;
      drafts.push({
        orgId: r.orgId,
        uid: r.uid,
        type: "class_tomorrow",
        title: tomorrowTitle(),
        body: tomorrowBody(c.name, c.schedule.time, c.teacherName),
        link: isTeacherOfClass ? "/dashboard/attendance" : "/portal",
        dedupKey: dedupKey("class_tomorrow", `${c.id}|${r.uid}`, dateKey),
        read: false,
      });
    }
  }
  return drafts;
}

// GV báo nghỉ → nhắc PH có con trong lớp (kèm ngày bù) + GV dạy lớp đó nếu khác người báo.
export function planLeaveNotifications(
  notice: ClassNotice,
  classStudentIds: string[],
  recipients: RecipientInput[],
  prefsOf: (uid: string) => NotifyPrefs | null = () => null
): NotificationDraft[] {
  const drafts: NotificationDraft[] = [];
  for (const r of recipients) {
    const hit = r.linkedStudentIds.some((id) => classStudentIds.includes(id));
    if (!hit) continue;
    if (!prefOf(prefsOf(r.uid), "teacher_leave")) continue;
    drafts.push({
      orgId: r.orgId,
      uid: r.uid,
      type: "teacher_leave",
      title: leaveTitle(notice.className),
      body: leaveBody(notice.date, notice.reason, notice.makeupDate),
      link: "/portal",
      dedupKey: dedupKey("teacher_leave", `${notice.id}`, r.uid),
      read: false,
    });
  }
  return drafts;
}

export function validateNoticeInput(input: { classId?: string; date?: string; makeupDate?: string; reason?: string }): void {
  if (!input.classId) throw new Error("Thiếu lớp.");
  if (!input.date || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error("Ngày nghỉ phải dạng YYYY-MM-DD.");
  }
  if (input.makeupDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.makeupDate)) {
    throw new Error("Ngày bù phải dạng YYYY-MM-DD.");
  }
  if (input.makeupDate && input.makeupDate < input.date) {
    throw new Error("Ngày bù phải sau ngày nghỉ.");
  }
  if ((input.reason ?? "").length > 500) throw new Error("Lý do quá dài.");
}

export type { NotificationType };
