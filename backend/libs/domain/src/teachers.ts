import { ValidationError } from "@app/common";
import { AmountVND, Email, StudentPhone } from "./kernel";

export type Specialty = "Đệm hát" | "Classic" | "Fingerstyle";
export const SPECIALTIES: Specialty[] = ["Đệm hát", "Classic", "Fingerstyle"];

export type ContractType = "fulltime" | "parttime" | "freelance";

export interface Availability {
  dayOfWeek: string;
  from: string;
  to: string;
}

export interface TeacherContract {
  type: ContractType;
  from: string;
  to: string;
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

export function validateTeacherInput(
  input: Omit<Teacher, "id" | "createdAt" | "updatedAt">,
): void {
  if (!input.name?.trim()) throw new ValidationError("Vui lòng nhập tên giáo viên.");
  StudentPhone.create(input.phone);
  Email.createOptional(input.email);
  if (!input.specialties?.length) throw new ValidationError("Chọn ít nhất 1 chuyên môn.");
  if (!input.specialties.every((s) => (SPECIALTIES as string[]).includes(s))) {
    throw new ValidationError("Chuyên môn không hợp lệ.");
  }
  if (!["fulltime", "parttime", "freelance"].includes(input.contract.type)) {
    throw new ValidationError("Loại hợp đồng không hợp lệ.");
  }
  AmountVND.create(input.contract.hourlyRate, "Rate/giờ");
  if (input.contract.from > input.contract.to) {
    throw new ValidationError("Ngày kết thúc phải sau ngày bắt đầu.");
  }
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
