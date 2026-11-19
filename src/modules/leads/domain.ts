// Module leads (F2-04) — DOMAIN thuần, không firebase/next/react.
// Lead từ form landing: Mới → Đã liên hệ → Học thử → Chốt / Không chốt.
// Chống spam theo SĐT + tỷ lệ chuyển đổi theo tháng đều là policy thuần ở đây.

import { ValidationError } from "@/shared/kernel/result";

export type LeadStatus = "new" | "contacted" | "trial" | "won" | "lost";

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: "Mới",
  contacted: "Đã liên hệ",
  trial: "Học thử",
  won: "Đã chốt",
  lost: "Không chốt",
};

export const LEAD_COURSES = [
  "Cơ bản (Đệm hát)",
  "Cổ điển (Classic)",
  "Nâng cao (Fingerstyle)",
] as const;

export type LeadCourse = (typeof LEAD_COURSES)[number];

export type LeadGuitarLevel = "Cơ bản (Đệm hát)" | "Cổ điển (Classic)" | "Nâng cao (Fingerstyle)";

export interface Lead {
  id: string;
  orgId?: string;
  name: string;
  phone: string;
  course: string;
  note?: string;
  status: LeadStatus;
  consultantUid?: string;
  consultantName?: string;
  // Ngày học thử đề xuất YYYY-MM-DD.
  trialDate?: string;
  // Hồ sơ học viên khi chốt (1 click chuyển HV).
  studentId?: string;
  source: "landing";
  // YYYY-MM của ngày tạo — đếm lead + tỷ lệ chuyển đổi theo tháng.
  createdMonth: string;
  createdAt: string;
  updatedAt: string;
}

// Chuyển trạng thái có hướng; won/lost là terminal.
const TRANSITIONS: Record<LeadStatus, LeadStatus[]> = {
  new: ["contacted", "trial", "won", "lost"],
  contacted: ["trial", "won", "lost"],
  trial: ["won", "lost"],
  won: [],
  lost: [],
};

export function canTransition(from: LeadStatus, to: LeadStatus): boolean {
  return (TRANSITIONS[from] ?? []).includes(to);
}

export function assertTransition(from: LeadStatus, to: LeadStatus): void {
  if (from === to) return;
  if (!canTransition(from, to)) {
    throw new ValidationError(
      `Không thể chuyển từ "${LEAD_STATUS_LABELS[from] ?? from}" sang "${LEAD_STATUS_LABELS[to] ?? to}".`
    );
  }
}

export function isOpenStatus(status: LeadStatus): boolean {
  return status === "new" || status === "contacted" || status === "trial";
}

export interface PhoneLeadSample {
  status: LeadStatus;
  createdAt: string;
}

/**
 * Chống spam theo SĐT: có lead còn mở → chặn; trong window (mặc định 24h)
 * đã nhận ≥ maxPerDay lead → chặn. Trả về lý do (tiếng Việt) hoặc null.
 */
export function spamBlockReason(
  samePhone: PhoneLeadSample[],
  nowISO: string,
  windowHours = 24,
  maxPerDay = 2
): string | null {
  if (samePhone.some((l) => isOpenStatus(l.status))) {
    return "Số này đã có đăng ký đang chờ liên hệ. Chúng tôi sẽ gọi cho bạn sớm.";
  }
  const now = new Date(nowISO).getTime();
  const windowMs = windowHours * 3600 * 1000;
  const recent = samePhone.filter((l) => {
    const t = new Date(l.createdAt).getTime();
    return Number.isFinite(t) && now - t <= windowMs;
  });
  if (recent.length >= maxPerDay) {
    return `Đã nhận đủ ${maxPerDay} đăng ký từ số này trong ${windowHours} giờ qua. Vui lòng thử lại sau.`;
  }
  return null;
}

export function monthKeyFromDate(iso: string): string {
  return iso.slice(0, 7);
}

export interface ConversionStats {
  total: number;
  won: number;
  rate: number;
}

/** Tỷ lệ lead → HV của 1 tháng (createdMonth == monthKey). rate = % làm tròn. */
export function conversionStats(leads: Lead[], monthKey: string): ConversionStats {
  const inMonth = leads.filter((l) => l.createdMonth === monthKey);
  const won = inMonth.filter((l) => l.status === "won").length;
  return {
    total: inMonth.length,
    won,
    rate: inMonth.length === 0 ? 0 : Math.round((won / inMonth.length) * 100),
  };
}

// Khóa quan tâm trên form → trình độ học viên khi chốt.
const COURSE_TO_LEVEL: Record<string, LeadGuitarLevel> = {
  "Cơ bản (Đệm hát)": "Cơ bản (Đệm hát)",
  "Cổ điển (Classic)": "Cổ điển (Classic)",
  "Nâng cao (Fingerstyle)": "Nâng cao (Fingerstyle)",
};

export function levelFromCourse(course: string): LeadGuitarLevel {
  return COURSE_TO_LEVEL[course] ?? "Cơ bản (Đệm hát)";
}

export function statusBadgeVariant(status: LeadStatus): "emerald" | "rose" | "amber" | "neutral" {
  if (status === "won") return "emerald";
  if (status === "lost") return "rose";
  if (status === "trial" || status === "contacted") return "amber";
  return "neutral";
}
