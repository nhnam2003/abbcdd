import { Injectable } from "@nestjs/common";
import { PermissionError, ValidationError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import {
  monthKeyFromDate,
  nowISO,
  packageCovers,
  packageStatus,
  sheetId,
  type AttendanceRecord,
  type AttendanceSheet,
  type SessionPackage,
} from "@app/domain";
import type { Caller } from "@app/auth";
import { requireOrg } from "../../common/org.util";
import { ClassesService } from "../classes/classes.service";

export interface SaveAttendanceInput {
  classId?: string;
  date?: string;
  records?: AttendanceRecord[];
}

export type AttendanceStatus = "present" | "excused" | "absent";
export type { AttendanceRecord, AttendanceSheet };

@Injectable()
export class AttendanceService {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly classes: ClassesService,
  ) {}

  private get db() {
    return this.firebase.db;
  }

  private fromDoc(id: string, data: Record<string, unknown>): AttendanceSheet {
    const date = data.date as string;
    return {
      classId: data.classId as string,
      date,
      monthKey: (data.monthKey as string) ?? monthKeyFromDate(date),
      records: (data.records as AttendanceRecord[]) ?? [],
      orgId: data.orgId as string | undefined,
      updatedAt: data.updatedAt as string | undefined,
      updatedBy: data.updatedBy as string | undefined,
    } as AttendanceSheet;
  }

  private async assertTeacherScope(caller: Caller, classId: string): Promise<void> {
    const cls = await this.classes.get(caller, classId);
    if (caller.role === "teacher" && cls.teacherId !== caller.uid) {
      throw new PermissionError("Bạn chỉ xem được lớp mình dạy.");
    }
  }

  async get(caller: Caller, classId: string, date: string): Promise<AttendanceSheet | null> {
    const orgId = requireOrg(caller);
    if (!classId || !date) throw new ValidationError("Thiếu lớp hoặc ngày.");
    await this.assertTeacherScope(caller, classId);
    const snap = await this.db.collection("attendance_sheets").doc(sheetId(classId, date)).get();
    if (!snap.exists) return null;
    const sheet = this.fromDoc(snap.id, snap.data()!);
    if (sheet.orgId && sheet.orgId !== orgId) throw new PermissionError();
    return sheet;
  }

  async listByClassMonth(
    caller: Caller,
    classId: string,
    monthKey?: string,
  ): Promise<AttendanceSheet[]> {
    const orgId = requireOrg(caller);
    await this.assertTeacherScope(caller, classId);
    let query = this.db
      .collection("attendance_sheets")
      .where("orgId", "==", orgId)
      .where("classId", "==", classId);
    if (monthKey) query = query.where("monthKey", "==", monthKey);
    const snap = await query.get();
    return snap.docs
      .map((d) => this.fromDoc(d.id, d.data()))
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  async save(caller: Caller, input: SaveAttendanceInput): Promise<{ ok: true; warnings: string[] }> {
    const orgId = requireOrg(caller);
    const { classId, date, records } = input;
    if (!classId || !date) throw new ValidationError("Thiếu lớp hoặc ngày.");
    if (!Array.isArray(records)) throw new ValidationError("Thiếu điểm danh.");
    await this.assertTeacherScope(caller, classId);
    const id = sheetId(classId, date);
    const payload = {
      classId,
      date,
      monthKey: monthKeyFromDate(date),
      records,
      orgId,
      updatedAt: nowISO(),
      updatedBy: caller.uid,
    };
    const ref = this.db.collection("attendance_sheets").doc(id);
    const existing = await ref.get();
    if (existing.exists) await ref.update(payload);
    else await ref.set(payload);

    const warnings = await this.deductForAttendance(orgId, classId, date, records);
    return { ok: true, warnings };
  }

  async remove(caller: Caller, classId: string, date: string): Promise<{ ok: true }> {
    requireOrg(caller);
    await this.assertTeacherScope(caller, classId);
    await this.db.collection("attendance_sheets").doc(sheetId(classId, date)).delete();
    return { ok: true };
  }

  private async deductForAttendance(
    orgId: string,
    classId: string,
    date: string,
    records: AttendanceRecord[],
  ): Promise<string[]> {
    const problems: string[] = [];
    const byStudent = new Map<string, AttendanceRecord[]>();
    for (const rec of records) {
      if (rec.status === "excused") continue;
      if (!byStudent.has(rec.studentId)) byStudent.set(rec.studentId, []);
      byStudent.get(rec.studentId)!.push(rec);
    }
    for (const [studentId, recs] of byStudent) {
      const snap = await this.db
        .collection("packages")
        .where("orgId", "==", orgId)
        .where("studentId", "==", studentId)
        .get();
      const mine = snap.docs.map(
        (d) => ({ id: d.id, ...d.data() }) as unknown as SessionPackage,
      );
      if (mine.length === 0) continue;
      const actives = mine.filter(
        (p) => packageStatus(p, date) === "active" && packageCovers(p, classId, date),
      );
      if (actives.length === 0) {
        const name = recs[0]?.studentName ?? studentId;
        const depleted = mine.some((p) => packageStatus(p, date) === "depleted");
        problems.push(
          depleted ? `${name}: hết gói buổi, bán gói mới trước` : `${name}: gói hết hạn, gia hạn trước`,
        );
        continue;
      }
      const pkg = actives.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))[0];
      const deduct = Math.min(recs.length, Math.max(0, pkg.totalSessions - pkg.usedSessions));
      await this.db.collection("packages").doc(pkg.id).update({ usedSessions: pkg.usedSessions + deduct });
      await this.db.collection("packageLedger").add({
        orgId,
        packageId: pkg.id,
        studentId,
        sheetId: sheetId(classId, date),
        date,
        deducted: deduct,
        reason: `Điểm danh ${date} (${recs.length} bản ghi)`,
        createdAt: nowISO(),
      });
      if (deduct < recs.length) {
        problems.push(`${recs[0]?.studentName ?? studentId}: gói chỉ còn ${deduct} buổi`);
      }
    }
    return problems;
  }
}
