import { Injectable } from "@nestjs/common";
import { NotFoundError, ValidationError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import {
  holdCoversMonth,
  isScheduleConflict,
  nowISO,
  validateHold,
  type Enrollment,
} from "@app/domain";
import type { Caller } from "@app/auth";
import { requireOrg } from "../../common/org.util";
import { ClassesService } from "../classes/classes.service";

export interface TransferInput {
  studentId?: string;
  studentName?: string;
  fromClassId?: string;
  toClassId?: string;
  toClassName?: string;
  reason?: string;
}

export interface HoldInput {
  studentId?: string;
  studentName?: string;
  classId?: string;
  className?: string;
  from?: string;
  to?: string;
  reason?: string;
}

@Injectable()
export class EnrollmentsService {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly classes: ClassesService,
  ) {}

  private get db() {
    return this.firebase.db;
  }

  private fromDoc(id: string, data: Record<string, unknown>): Enrollment {
    return {
      id,
      orgId: data.orgId as string | undefined,
      studentId: data.studentId as string,
      studentName: data.studentName as string,
      classId: data.classId as string,
      className: data.className as string,
      status: (data.status as Enrollment["status"]) ?? "active",
      from: data.from as string,
      to: data.to as string | undefined,
      reason: data.reason as string | undefined,
      createdAt: data.createdAt as string | undefined,
      updatedAt: data.updatedAt as string | undefined,
    };
  }

  async list(caller: Caller, studentId?: string, classId?: string): Promise<Enrollment[]> {
    const orgId = requireOrg(caller);
    let query = this.db.collection("enrollments").where("orgId", "==", orgId);
    if (studentId) query = query.where("studentId", "==", studentId);
    if (classId) query = query.where("classId", "==", classId);
    const snap = await query.get();
    return snap.docs.map((d) => this.fromDoc(d.id, d.data()));
  }

  async transfer(caller: Caller, input: TransferInput): Promise<{ ok: true }> {
    const { studentId, studentName, fromClassId, toClassId, reason } = input;
    if (!studentId || !studentName || !fromClassId || !toClassId) {
      throw new ValidationError("Thiếu học viên hoặc lớp nguồn/đích.");
    }
    if (fromClassId === toClassId) throw new ValidationError("Lớp đích trùng lớp hiện tại.");
    const orgId = requireOrg(caller);
    const [fromCls, toCls] = await Promise.all([
      this.classes.get(caller, fromClassId),
      this.classes.get(caller, toClassId),
    ]);
    const max = toCls.maxStudents ?? 12;
    if (toCls.studentIds.length >= max) {
      throw new ValidationError(`Lớp đích đã đầy (${toCls.studentIds.length}/${max}).`);
    }
    const allClasses = (await this.classes.list(caller)).filter(
      (c) => c.id !== fromClassId && c.id !== toClassId && c.active && c.studentIds.includes(studentId),
    );
    const clash = allClasses.find((c) => isScheduleConflict(c.schedule, toCls.schedule));
    if (clash) {
      throw new ValidationError(
        `Trùng lịch với lớp "${clash.name}" (${clash.schedule.dayOfWeek} ${clash.schedule.time}).`,
      );
    }

    const today = new Date().toISOString().split("T")[0];
    const existing = await this.db
      .collection("enrollments")
      .where("orgId", "==", orgId)
      .where("studentId", "==", studentId)
      .where("classId", "==", fromClassId)
      .where("status", "==", "active")
      .get();
    const now = nowISO();
    if (!existing.empty) {
      await existing.docs[0].ref.update({
        status: "transferred",
        to: today,
        reason: reason || `Chuyển sang ${input.toClassName ?? toCls.name}`,
        updatedAt: now,
      });
    }
    await this.db.collection("enrollments").add({
      orgId,
      studentId,
      studentName,
      classId: toClassId,
      className: input.toClassName ?? toCls.name,
      status: "active",
      from: today,
      reason,
      createdAt: now,
      updatedAt: now,
    });
    await this.classes.unenroll(caller, fromClassId, studentId).catch(() => undefined);
    await this.classes.enroll(caller, toClassId, studentId);
    // `fromCls` giữ để đảm bảo lớp nguồn tồn tại (get đã throw nếu không).
    void fromCls;
    return { ok: true };
  }

  async hold(caller: Caller, input: HoldInput): Promise<{ id: string }> {
    const orgId = requireOrg(caller);
    const { studentId, studentName, classId, className, from, to, reason } = input;
    if (!studentId || !classId || !from || !to) {
      throw new ValidationError("Thiếu học viên / lớp / khoảng bảo lưu.");
    }
    validateHold(from, to);
    const now = nowISO();
    const ref = await this.db.collection("enrollments").add({
      orgId,
      studentId,
      studentName: studentName ?? "",
      classId,
      className: className ?? "",
      status: "on-hold",
      from,
      to,
      reason,
      createdAt: now,
      updatedAt: now,
    });
    return { id: ref.id };
  }

  async suggest(caller: Caller, studentId: string): Promise<{ classIds: string[] }> {
    const orgId = requireOrg(caller);
    const [classes, enrSnap] = await Promise.all([
      this.classes.list(caller),
      this.db
        .collection("enrollments")
        .where("orgId", "==", orgId)
        .where("studentId", "==", studentId)
        .get(),
    ]);
    const mine = classes.filter((c) => c.studentIds.includes(studentId));
    const holds = enrSnap.docs.map((d) => d.data());
    const onHoldClassIds = new Set(
      holds.filter((h) => h.status === "on-hold").map((h) => h.classId as string),
    );
    void onHoldClassIds;
    const classIds = classes
      .filter((c) => {
        if (!c.active || c.studentIds.includes(studentId)) return false;
        const max = c.maxStudents ?? 12;
        if (c.studentIds.length >= max) return false;
        return !mine.some(
          (m) => m.active && m.id !== c.id && isScheduleConflict(m.schedule, c.schedule),
        );
      })
      .map((c) => c.id);
    return { classIds };
  }

  /** Dùng cho billing/notifications: HV có bảo lưu lớp trong tháng không. */
  isHeldInMonth(enrollment: Enrollment, monthKey: string): boolean {
    return (
      enrollment.status === "on-hold" && holdCoversMonth(enrollment.from, enrollment.to, monthKey)
    );
  }

  async requireExists(caller: Caller, id: string): Promise<Enrollment> {
    const orgId = requireOrg(caller);
    const snap = await this.db.collection("enrollments").doc(id).get();
    if (!snap.exists) throw new NotFoundError("Ghi danh không tồn tại.");
    const e = this.fromDoc(snap.id, snap.data()!);
    if (e.orgId && e.orgId !== orgId) throw new NotFoundError("Ghi danh không tồn tại.");
    return e;
  }
}
