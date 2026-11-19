import { ValidationError } from "@app/common";
import { StudentPhone } from "./kernel";
import { LEAD_COURSES, type LeadCourse } from "./leads";

export interface LeadFormInput {
  name?: string;
  phone?: string;
  course?: string;
  note?: string;
}

export interface NormalizedLeadInput {
  name: string;
  phone: string;
  course: LeadCourse;
  note?: string;
}

export function validateLeadInput(input: LeadFormInput): NormalizedLeadInput {
  const name = (input.name ?? "").trim();
  if (!name) throw new ValidationError("Vui lòng nhập họ và tên.");
  if (name.length > 100) throw new ValidationError("Tên quá dài (tối đa 100 ký tự).");
  const phone = StudentPhone.create(input.phone ?? "").value;
  const course = (input.course ?? "").trim();
  if (!(LEAD_COURSES as readonly string[]).includes(course)) {
    throw new ValidationError("Vui lòng chọn khóa học quan tâm.");
  }
  const note = (input.note ?? "").trim();
  if (note.length > 500) throw new ValidationError("Ghi chú quá dài (tối đa 500 ký tự).");
  return { name, phone, course: course as LeadCourse, note: note || undefined };
}
