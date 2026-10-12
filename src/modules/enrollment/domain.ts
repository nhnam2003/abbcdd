// Module enrollment — DOMAIN (thuần, không firebase).
// Gồm Student + GuitarClass + policies: sĩ số, trùng lịch GV, SĐT unique (check ở repo).

import { StudentPhone, Email, AmountVND } from "@/shared/kernel/value-object";
import { ValidationError } from "@/shared/kernel/result";

export type GuitarLevel = "Cơ bản (Đệm hát)" | "Cổ điển (Classic)" | "Nâng cao (Fingerstyle)";
export const GUITAR_LEVELS: GuitarLevel[] = ["Cơ bản (Đệm hát)", "Cổ điển (Classic)", "Nâng cao (Fingerstyle)"];

export interface Student {
  id: string;
  orgId?: string;
  name: string;
  parentName: string;
  phoneNumber: string;
  guitarLevel: GuitarLevel;
  joinDate: string;
  email?: string;
  birthDate?: string;
  address?: string;
  note?: string;
  avatarUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ClassSchedule {
  dayOfWeek: string;
  time: string;
}

export interface GuitarClass {
  id: string;
  orgId?: string;
  name: string;
  teacherId: string;
  teacherName: string;
  studentIds: string[];
  schedule: ClassSchedule;
  tuitionRate: number;
  active: boolean;
  maxStudents?: number;
  branchId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const DEFAULT_MAX_STUDENTS = 12;

export function validateStudentInput(input: Omit<Student, "id" | "createdAt" | "updatedAt">): void {
  if (!input.name.trim()) throw new ValidationError("Vui lòng nhập tên học viên.");
  if (!input.parentName.trim()) throw new ValidationError("Vui lòng nhập tên phụ huynh.");
  StudentPhone.create(input.phoneNumber);
  Email.createOptional(input.email);
  if (!GUITAR_LEVELS.includes(input.guitarLevel)) throw new ValidationError("Trình độ không hợp lệ.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.joinDate)) throw new ValidationError("Ngày nhập học phải dạng YYYY-MM-DD.");
  if (input.address && input.address.length > 500) throw new ValidationError("Địa chỉ quá dài.");
  if (input.note && input.note.length > 2000) throw new ValidationError("Ghi chú quá dài.");
}

export function validateClassInput(input: Omit<GuitarClass, "id" | "createdAt" | "updatedAt">): void {
  if (!input.name.trim()) throw new ValidationError("Vui lòng nhập tên lớp.");
  if (!input.teacherId.trim()) throw new ValidationError("Thiếu giáo viên.");
  AmountVND.create(input.tuitionRate, "Học phí");
  if (!input.schedule.dayOfWeek.trim()) throw new ValidationError("Thiếu thứ học.");
  const max = input.maxStudents ?? DEFAULT_MAX_STUDENTS;
  if (!Number.isFinite(max) || max < 1 || max > 100) {
    throw new ValidationError("Sĩ số tối đa phải từ 1 đến 100.");
  }
}

// Policy P1-03: sĩ số.
export function assertCapacity(studentIds: string[], max: number): void {
  if (studentIds.length > max) {
    throw new ValidationError(`Lớp đã đầy (${studentIds.length}/${max}). Không thể thêm học viên.`);
  }
}

// Policy P1-04: trùng lịch GV (cùng thứ + khoảng giờ giao nhau).
function toMinutes(t: string): number | null {
  const m = t.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

function parseRange(time: string): [number, number] | null {
  const parts = time.split("-").map((s) => s.trim());
  if (parts.length !== 2) return null;
  const a = toMinutes(parts[0]);
  const b = toMinutes(parts[1]);
  if (a === null || b === null || a >= b) return null;
  return [a, b];
}

export function isScheduleConflict(a: ClassSchedule, b: ClassSchedule): boolean {
  if (a.dayOfWeek !== b.dayOfWeek) return false;
  const ra = parseRange(a.time);
  const rb = parseRange(b.time);
  if (!ra || !rb) return a.time.trim() === b.time.trim();
  return ra[0] < rb[1] && rb[0] < ra[1];
}
