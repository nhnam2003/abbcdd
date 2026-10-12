import { describe, it, expect, beforeEach } from "vitest";
import {
  createStudent,
  updateStudent,
  createClass,
  updateClass,
  enrollStudent,
  unenrollStudent,
} from "./use-cases";
import type { IStudentRepository, IClassRepository } from "./ports";
import type { Student, GuitarClass } from "./domain";

function makeStudentRepo(seed: Student[] = []): IStudentRepository & { store: Student[] } {
  const store = [...seed];
  let n = 100;
  return {
    store,
    async list() {
      return [...store];
    },
    async getById(id) {
      return store.find((s) => s.id === id) ?? null;
    },
    async findByPhone(phone) {
      return store.find((s) => s.phoneNumber === phone) ?? null;
    },
    async create(input) {
      const created = { ...input, id: `std-${n++}` };
      store.unshift(created);
      return created;
    },
    async update(id, patch) {
      const i = store.findIndex((s) => s.id === id);
      if (i >= 0) store[i] = { ...store[i], ...patch };
    },
    async delete(id) {
      const i = store.findIndex((s) => s.id === id);
      if (i >= 0) store.splice(i, 1);
    },
    subscribe() {
      return () => {};
    },
  };
}

function makeClassRepo(seed: GuitarClass[] = []): IClassRepository & { store: GuitarClass[] } {
  const store = [...seed];
  let n = 100;
  return {
    store,
    async list() {
      return [...store];
    },
    async getById(id) {
      return store.find((c) => c.id === id) ?? null;
    },
    async listActiveByTeacher(tid) {
      return store.filter((c) => c.teacherId === tid && c.active);
    },
    async create(input) {
      const created = { ...input, id: `class-${n++}` };
      store.unshift(created);
      return created;
    },
    async update(id, patch) {
      const i = store.findIndex((c) => c.id === id);
      if (i >= 0) store[i] = { ...store[i], ...patch };
    },
    async delete(id) {
      const i = store.findIndex((c) => c.id === id);
      if (i >= 0) store.splice(i, 1);
    },
    subscribe() {
      return () => {};
    },
  };
}

const studentInput = (phone = "0912345678"): Omit<Student, "id"> => ({
  name: "Nguyễn Văn A",
  parentName: "Nguyễn Văn B",
  phoneNumber: phone,
  guitarLevel: "Cơ bản (Đệm hát)",
  joinDate: "2026-01-10",
});

describe("createStudent", () => {
  it("trùng SĐT (sau chuẩn hóa) → throw", async () => {
    const repo = makeStudentRepo([{ ...studentInput(), id: "std-1" }]);
    await expect(createStudent(repo, studentInput("0912 345 678"))).rejects.toThrow("Số điện thoại đã tồn tại");
  });
  it("chuẩn hóa SĐT + lowercase email khi lưu", async () => {
    const repo = makeStudentRepo();
    const created = await createStudent(repo, { ...studentInput("0912 345 678"), email: "ABC@Gmail.com" });
    expect(created.phoneNumber).toBe("0912345678");
    expect(created.email).toBe("abc@gmail.com");
  });
});

describe("updateStudent", () => {
  it("giữ SĐT của chính mình → qua", async () => {
    const repo = makeStudentRepo([{ ...studentInput(), id: "std-1" }]);
    await expect(updateStudent(repo, "std-1", { phoneNumber: "0912345678" })).resolves.toBeUndefined();
  });
  it("đổi sang SĐT người khác → throw", async () => {
    const repo = makeStudentRepo([
      { ...studentInput("0912345678"), id: "std-1" },
      { ...studentInput("0987654321"), id: "std-2" },
    ]);
    await expect(updateStudent(repo, "std-1", { phoneNumber: "0987654321" })).rejects.toThrow("Số điện thoại đã tồn tại");
  });
});

describe("enrollStudent", () => {
  const cls = (ids: string[] = [], max = 2): GuitarClass => ({
    id: "class-1",
    name: "A1",
    teacherId: "t1",
    teacherName: "T",
    studentIds: ids,
    schedule: { dayOfWeek: "Thứ 2", time: "18:00 - 19:30" },
    tuitionRate: 800000,
    active: true,
    maxStudents: max,
  });
  let repo: ReturnType<typeof makeClassRepo>;
  beforeEach(() => {
    repo = makeClassRepo([cls()]);
  });
  it("thêm mới → có trong lớp", async () => {
    await enrollStudent(repo, "class-1", "std-9");
    expect(repo.store[0].studentIds).toContain("std-9");
  });
  it("thêm trùng → bỏ qua, không trùng", async () => {
    repo.store[0].studentIds = ["std-9"];
    await enrollStudent(repo, "class-1", "std-9");
    expect(repo.store[0].studentIds.filter((x) => x === "std-9")).toHaveLength(1);
  });
  it("lớp đầy → throw", async () => {
    repo.store[0].studentIds = ["a", "b"];
    await expect(enrollStudent(repo, "class-1", "c")).rejects.toThrow("đã đầy");
  });
  it("unenroll → mất khỏi lớp", async () => {
    repo.store[0].studentIds = ["a", "b"];
    await unenrollStudent(repo, "class-1", "a");
    expect(repo.store[0].studentIds).toEqual(["b"]);
  });
});

describe("createClass / updateClass trùng lịch", () => {
  const existing: GuitarClass = {
    id: "class-1",
    name: "A1",
    teacherId: "t1",
    teacherName: "T",
    studentIds: [],
    schedule: { dayOfWeek: "Thứ 2", time: "18:00 - 19:30" },
    tuitionRate: 800000,
    active: true,
    maxStudents: 10,
  };
  it("tạo lớp trùng giờ GV → throw kèm tên lớp cũ", async () => {
    const repo = makeClassRepo([existing]);
    await expect(
      createClass(repo, {
        name: "A2",
        teacherId: "t1",
        teacherName: "T",
        studentIds: [],
        schedule: { dayOfWeek: "Thứ 2", time: "18:30 - 20:00" },
        tuitionRate: 800000,
        active: true,
      })
    ).rejects.toThrow("A1");
  });
  it("khác GV trùng giờ → qua", async () => {
    const repo = makeClassRepo([existing]);
    const created = await createClass(repo, {
      name: "A2",
      teacherId: "t2",
      teacherName: "T2",
      studentIds: [],
      schedule: { dayOfWeek: "Thứ 2", time: "18:30 - 20:00" },
      tuitionRate: 800000,
      active: true,
    });
    expect(created.id).toBeDefined();
  });
  it("sửa chính nó → không tự chặn mình", async () => {
    const repo = makeClassRepo([existing]);
    await expect(updateClass(repo, "class-1", { tuitionRate: 900000 })).resolves.toBeUndefined();
  });
});
