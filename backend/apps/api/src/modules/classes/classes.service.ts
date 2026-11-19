import { Injectable } from "@nestjs/common";
import { ConflictError, NotFoundError, PermissionError, ValidationError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import {
  DEFAULT_MAX_STUDENTS,
  assertCapacity,
  isScheduleConflict,
  nowISO,
  validateClassInput,
  type GuitarClass,
} from "@app/domain";
import type { Caller } from "@app/auth";
import { requireOrg } from "../../common/org.util";

export interface CreateClassInput extends Omit<GuitarClass, "id" | "createdAt" | "updatedAt"> {}
export type UpdateClassInput = Partial<
  Omit<GuitarClass, "id" | "orgId" | "createdAt" | "updatedAt">
>;

@Injectable()
export class ClassesService {
  constructor(private readonly firebase: FirebaseService) {}

  private get db() {
    return this.firebase.db;
  }

  private fromDoc(id: string, data: Record<string, unknown>): GuitarClass {
    return {
      id,
      orgId: data.orgId as string | undefined,
      name: data.name as string,
      teacherId: data.teacherId as string,
      teacherName: data.teacherName as string,
      studentIds: (data.studentIds as string[]) ?? [],
      schedule: data.schedule as GuitarClass["schedule"],
      tuitionRate: data.tuitionRate as number,
      active: data.active as boolean,
      maxStudents: (data.maxStudents as number) ?? DEFAULT_MAX_STUDENTS,
      branchId: data.branchId as string | undefined,
      createdAt: data.createdAt as string | undefined,
      updatedAt: data.updatedAt as string | undefined,
    };
  }

  private async allForOrg(orgId: string): Promise<GuitarClass[]> {
    const snap = await this.db
      .collection("classes")
      .where("orgId", "==", orgId)
      .orderBy("createdAt", "desc")
      .get();
    return snap.docs.map((d) => this.fromDoc(d.id, d.data()));
  }

  async list(caller: Caller, activeOnly = false): Promise<GuitarClass[]> {
    const orgId = requireOrg(caller);
    const classes = await this.allForOrg(orgId);
    const scoped = caller.role === "teacher" ? classes.filter((c) => c.teacherId === caller.uid) : classes;
    return activeOnly ? scoped.filter((c) => c.active) : scoped;
  }

  async get(caller: Caller, id: string): Promise<GuitarClass> {
    const orgId = requireOrg(caller);
    const snap = await this.db.collection("classes").doc(id).get();
    if (!snap.exists) throw new NotFoundError("Lớp không tồn tại.");
    const cls = this.fromDoc(snap.id, snap.data()!);
    if (cls.orgId && cls.orgId !== orgId) throw new PermissionError();
    return cls;
  }

  private async assertNoTeacherConflict(
    orgId: string,
    teacherId: string,
    schedule: GuitarClass["schedule"],
    excludeId?: string,
  ): Promise<void> {
    const classes = await this.allForOrg(orgId);
    const clash = classes.find(
      (c) =>
        c.active &&
        c.teacherId === teacherId &&
        c.id !== excludeId &&
        isScheduleConflict(c.schedule, schedule),
    );
    if (clash) {
      throw new ConflictError(
        `Giáo viên đã có lớp "${clash.name}" vào ${schedule.dayOfWeek}. Đổi thứ/giờ hoặc giáo viên khác.`,
      );
    }
  }

  async create(caller: Caller, input: CreateClassInput): Promise<GuitarClass> {
    const orgId = requireOrg(caller);
    const normalized = { ...input, maxStudents: input.maxStudents ?? DEFAULT_MAX_STUDENTS };
    validateClassInput(normalized);
    await this.assertNoTeacherConflict(orgId, normalized.teacherId, normalized.schedule);
    const now = nowISO();
    const payload = { ...normalized, orgId, createdAt: now, updatedAt: now };
    const ref = await this.db.collection("classes").add(payload);
    return this.fromDoc(ref.id, payload);
  }

  async update(caller: Caller, id: string, patch: UpdateClassInput): Promise<{ ok: true }> {
    const orgId = requireOrg(caller);
    const current = await this.get(caller, id);
    const nextIds = patch.studentIds ?? current.studentIds;
    const max = patch.maxStudents ?? current.maxStudents ?? DEFAULT_MAX_STUDENTS;
    assertCapacity(nextIds, max);
    const teacherId = patch.teacherId ?? current.teacherId;
    const schedule = patch.schedule ?? current.schedule;
    await this.assertNoTeacherConflict(orgId, teacherId, schedule, id);
    const clean: Record<string, unknown> = { ...patch };
    delete clean.orgId;
    await this.db.collection("classes").doc(id).update({ ...clean, updatedAt: nowISO() });
    return { ok: true };
  }

  async remove(caller: Caller, id: string): Promise<{ ok: true }> {
    await this.get(caller, id);
    await this.db.collection("classes").doc(id).delete();
    return { ok: true };
  }

  async enroll(caller: Caller, classId: string, studentId: string): Promise<{ ok: true }> {
    const cls = await this.get(caller, classId);
    if (cls.studentIds.includes(studentId)) return { ok: true };
    const next = [...cls.studentIds, studentId];
    assertCapacity(next, cls.maxStudents ?? DEFAULT_MAX_STUDENTS);
    await this.db.collection("classes").doc(classId).update({ studentIds: next, updatedAt: nowISO() });
    return { ok: true };
  }

  async unenroll(caller: Caller, classId: string, studentId: string): Promise<{ ok: true }> {
    const cls = await this.get(caller, classId);
    const next = cls.studentIds.filter((s) => s !== studentId);
    await this.db.collection("classes").doc(classId).update({ studentIds: next, updatedAt: nowISO() });
    return { ok: true };
  }

  async requireClass(caller: Caller, classId: string): Promise<GuitarClass> {
    const cls = await this.get(caller, classId);
    if (!cls) throw new ValidationError("Không tìm thấy lớp.");
    return cls;
  }
}
