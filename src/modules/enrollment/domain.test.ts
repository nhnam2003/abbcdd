import { describe, it, expect } from "vitest";
import {
  isScheduleConflict,
  assertCapacity,
  validateStudentInput,
  validateClassInput,
  DEFAULT_MAX_STUDENTS,
  type Student,
  type GuitarClass,
} from "./domain";
import { ValidationError } from "@/shared/kernel/result";

const baseStudent: Omit<Student, "id"> = {
  name: "Nguyễn Văn A",
  parentName: "Nguyễn Văn B",
  phoneNumber: "0912345678",
  guitarLevel: "Cơ bản (Đệm hát)",
  joinDate: "2026-01-10",
};

const baseClass: Omit<GuitarClass, "id"> = {
  name: "Lớp A1",
  teacherId: "t1",
  teacherName: "Thầy T",
  studentIds: [],
  schedule: { dayOfWeek: "Thứ 2", time: "18:00 - 19:30" },
  tuitionRate: 800000,
  active: true,
  maxStudents: 2,
};

describe("isScheduleConflict", () => {
  it("trùng giờ giao nhau → conflict", () => {
    expect(
      isScheduleConflict(
        { dayOfWeek: "Thứ 2", time: "18:00 - 19:30" },
        { dayOfWeek: "Thứ 2", time: "18:30 - 20:00" }
      )
    ).toBe(true);
  });
  it("sát giờ (hết đúng lúc bắt đầu) → không conflict", () => {
    expect(
      isScheduleConflict(
        { dayOfWeek: "Thứ 2", time: "18:00 - 19:30" },
        { dayOfWeek: "Thứ 2", time: "19:30 - 21:00" }
      )
    ).toBe(false);
  });
  it("khác thứ → không conflict", () => {
    expect(
      isScheduleConflict(
        { dayOfWeek: "Thứ 2", time: "18:00 - 19:30" },
        { dayOfWeek: "Thứ 3", time: "18:00 - 19:30" }
      )
    ).toBe(false);
  });
  it("giờ không parse được → so chuỗi", () => {
    expect(isScheduleConflict({ dayOfWeek: "Thứ 2", time: "tối" }, { dayOfWeek: "Thứ 2", time: "tối" })).toBe(true);
    expect(isScheduleConflict({ dayOfWeek: "Thứ 2", time: "tối" }, { dayOfWeek: "Thứ 2", time: "sáng" })).toBe(false);
  });
});

describe("assertCapacity", () => {
  it("vượt max → throw", () => {
    expect(() => assertCapacity(["a", "b", "c"], 2)).toThrow(ValidationError);
    expect(() => assertCapacity(["a", "b"], 2)).not.toThrow();
  });
});

describe("validateStudentInput", () => {
  it("thiếu tên → throw", () => {
    expect(() => validateStudentInput({ ...baseStudent, name: " " })).toThrow(ValidationError);
  });
  it("SĐT sai → throw", () => {
    expect(() => validateStudentInput({ ...baseStudent, phoneNumber: "123" })).toThrow(ValidationError);
  });
  it("hợp lệ → qua", () => {
    expect(() => validateStudentInput(baseStudent)).not.toThrow();
  });
});

describe("validateClassInput", () => {
  it("học phí âm → throw, sĩ số 0 → throw", () => {
    expect(() => validateClassInput({ ...baseClass, tuitionRate: -1 })).toThrow(ValidationError);
    expect(() => validateClassInput({ ...baseClass, maxStudents: 0 })).toThrow(ValidationError);
  });
  it("thiếu maxStudents → dùng default", () => {
    expect(DEFAULT_MAX_STUDENTS).toBe(12);
    const { maxStudents: _, ...rest } = baseClass;
    void _;
    expect(() => validateClassInput(rest)).not.toThrow();
  });
});
