// Module teachers — DOMAIN (thuần, không firebase).
// Giáo viên: hồ sơ + chuyên môn + hợp đồng + lịch rảnh theo tuần (F1-01).

export type Specialty = "Đệm hát" | "Classic" | "Fingerstyle";
export const SPECIALTIES: Specialty[] = ["Đệm hát", "Classic", "Fingerstyle"];

export type ContractType = "fulltime" | "parttime" | "freelance";

export interface Availability {
  dayOfWeek: string;
  from: string; // "HH:MM"
  to: string; // "HH:MM"
}

export interface TeacherContract {
  type: ContractType;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
  hourlyRate: number;
}

export interface Teacher {
  id: string;
  orgId?: string;
  userId?: string;
  name: string;
  phone: string;
  email?: string;
  specialties: Specialty[];
  contract: TeacherContract;
  availability: Availability[];
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export function contractDaysLeft(to: string, today = new Date()): number {
  const end = new Date(to + "T23:59:59");
  return Math.ceil((end.getTime() - today.getTime()) / 86400000);
}

export function isContractExpiringSoon(to: string, today = new Date()): boolean {
  const left = contractDaysLeft(to, today);
  return left >= 0 && left < 30;
}

export function isContractExpired(to: string, today = new Date()): boolean {
  return contractDaysLeft(to, today) < 0;
}
