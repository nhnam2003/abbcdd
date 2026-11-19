// Module notifications (F2-03) — DOMAIN thuần, không firebase/next/react.
// 3 loại nhắc: nợ phí quá hạn 7 ngày, lịch học ngày mai, GV báo nghỉ + lịch bù.
// Kênh gửi trừu tượng ở ports.ts (IChannel) — hiện chạy kênh in-app, sau gắn
// push PWA / Zalo / SMS mà không đập lại planners.

export type NotificationType = "overdue_fee" | "class_tomorrow" | "teacher_leave" | "payment_proof" | "auto_bill" | "new_lead";

export const NOTIFICATION_TYPES: NotificationType[] = ["overdue_fee", "class_tomorrow", "teacher_leave", "payment_proof", "auto_bill", "new_lead"];

export interface Notification {
  id: string;
  orgId: string;
  // Người nhận (uid trong users). Sweep fan-out từng người để rules đọc đơn giản.
  uid: string;
  type: NotificationType;
  title: string;
  body: string;
  // Deep-link trong app (VD /portal, /dashboard/billing). Kênh push sau dùng chung.
  link?: string;
  // Chống gửi trùng: cùng type + đối tượng + mốc ngày chỉ 1 bản ghi.
  dedupKey: string;
  read: boolean;
  createdAt: string;
}

// Bản nháp trước khi lưu (chưa có id).
export type NotificationDraft = Omit<Notification, "id" | "createdAt"> & { createdAt?: string };

export interface NotifyPrefs {
  uid: string;
  orgId: string;
  overdueFee: boolean;
  classTomorrow: boolean;
  teacherLeave: boolean;
  paymentProof: boolean;
  autoBill: boolean;
  updatedAt?: string;
}

export const DEFAULT_PREFS: Pick<NotifyPrefs, "overdueFee" | "classTomorrow" | "teacherLeave" | "paymentProof" | "autoBill"> = {
  overdueFee: true,
  classTomorrow: true,
  teacherLeave: true,
  paymentProof: true,
  autoBill: true,
};

// GV báo nghỉ 1 buổi (lưu để tra cứu + sweep fan-out cho PH).
export interface ClassNotice {
  id: string;
  orgId: string;
  classId: string;
  className: string;
  // Ngày nghỉ YYYY-MM-DD.
  date: string;
  // Ngày học bù đề xuất (optional).
  makeupDate?: string;
  reason: string;
  byUid: string;
  byName: string;
  // Sweep đánh dấu sau khi fan-out, tránh gửi lặp.
  fannedOut?: boolean;
  createdAt: string;
}

// Thứ tiếng Việt khớp schedule.dayOfWeek ("Thứ 2".."Chủ Nhật").
export const VN_DAYS = ["Chủ Nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"] as const;

export function vnDayName(d: Date): string {
  return VN_DAYS[d.getDay()];
}

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDaysISO(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Số ngày từ mốc ISO đến today ISO (âm = tương lai). */
export function daysBetween(fromISO: string, toISO: string): number {
  const a = new Date(`${fromISO}T00:00:00`).getTime();
  const b = new Date(`${toISO}T00:00:00`).getTime();
  return Math.round((b - a) / 86400000);
}

/** Hóa đơn pending sinh đã đủ grace ngày (mặc định 7) tính đến today. */
export function isOverdueDays(createdAtISO: string | undefined, todayISO: string, grace = 7): boolean {
  if (!createdAtISO || createdAtISO.length < 10) return false;
  return daysBetween(createdAtISO.slice(0, 10), todayISO) >= grace;
}

export function dedupKey(type: NotificationType, audience: string, dateKey: string): string {
  return `${type}|${audience}|${dateKey}`;
}

export function prefOf(prefs: NotifyPrefs | null, type: NotificationType): boolean {
  if (!prefs) return true;
  if (type === "overdue_fee") return prefs.overdueFee;
  if (type === "class_tomorrow") return prefs.classTomorrow;
  if (type === "teacher_leave") return prefs.teacherLeave;
  if (type === "payment_proof") return prefs.paymentProof ?? true;
  if (type === "new_lead") return true; // lead mới: luôn báo quản lý, không cho tắt.
  return prefs.autoBill ?? true;
}

function fmtVND(n: number): string {
  return new Intl.NumberFormat("vi-VN").format(n) + "đ";
}

export function overdueTitle(): string {
  return "Nhắc phí: hóa đơn quá hạn";
}

export function overdueBody(studentName: string, month: string, amount: number, days: number): string {
  return (
    `Học phí tháng ${month} của ${studentName} (${fmtVND(amount)}) đã quá hạn ${days} ngày. ` +
    `Vui lòng đóng sớm để không gián đoạn lớp. Bấm để xem chi tiết.`
  );
}

export function tomorrowTitle(): string {
  return "Nhắc lịch: mai có lớp";
}

export function tomorrowBody(className: string, time: string, teacherName: string): string {
  return `Ngày mai lớp ${className} học lúc ${time} (GV ${teacherName}). Nhớ mang đàn và đến sớm 5 phút.`;
}

export function leaveTitle(className: string): string {
  return `Báo nghỉ: lớp ${className}`;
}

export function leaveBody(date: string, reason: string, makeupDate?: string): string {
  const base = `Lớp nghỉ ngày ${date}${reason ? ` (lý do: ${reason})` : ""}.`;
  if (makeupDate) return `${base} Lịch học bù đề xuất: ngày ${makeupDate}. Bấm để xem chi tiết.`;
  return `${base} Lịch bù sẽ báo sau. Bấm để xem chi tiết.`;
}

// F2-02: HV nộp biên lai → báo GV duyệt; GV duyệt/từ chối → báo PH.
export function proofSubmittedTitle(): string {
  return "Biên lai mới cần duyệt";
}

export function proofSubmittedBody(studentName: string, month: string, amount: number): string {
  return (
    `${studentName} vừa nộp biên lai chuyển khoản tháng ${month} ` +
    `(${new Intl.NumberFormat("vi-VN").format(amount)}đ). Mở hóa đơn để đối chiếu và duyệt.`
  );
}

export function proofReviewedTitle(approved: boolean): string {
  return approved ? "Biên lai đã được duyệt" : "Biên lai bị từ chối";
}

export function proofReviewedBody(month: string, amount: number, approved: boolean): string {
  if (approved) {
    return `Hóa đơn tháng ${month} (${new Intl.NumberFormat("vi-VN").format(amount)}đ) đã được xác nhận. Cảm ơn bạn.`;
  }
  return `Biên lai tháng ${month} chưa khớp. Vui lòng kiểm tra và nộp lại ảnh rõ hơn.`;
}

// F2-04: lead từ form landing → báo owner/admin mở pipeline tư vấn.
export function newLeadTitle(): string {
  return "Lead mới từ landing";
}

export function newLeadBody(name: string, course: string): string {
  return `${name} vừa đăng ký học thử khóa ${course}. Mở pipeline để liên hệ tư vấn ngay.`;
}

// F2-02+: bill tháng máy soạn xong, chờ chủ quán check duyệt.
export function autoBillTitle(month: string): string {
  return `Bill tháng ${month} chờ duyệt`;
}

export function autoBillBody(count: number): string {
  return (
    `Máy đã soạn ${count} hóa đơn tháng mới (bỏ gói buổi + bảo lưu). ` +
    `Chủ quán kiểm tra xong bấm Duyệt thì phụ huynh mới thấy để đóng.`
  );
}
