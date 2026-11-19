import { Injectable } from "@nestjs/common";
import { ConflictError, NotFoundError, PermissionError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import {
  Email,
  StudentPhone,
  nowISO,
  validateStudentInput,
  type Student,
} from "@app/domain";
import type { Caller } from "@app/auth";
import { requireOrg } from "../../common/org.util";

export interface CreateStudentInput extends Omit<Student, "id" | "createdAt" | "updatedAt"> {}
export type UpdateStudentInput = Partial<Omit<Student, "id" | "orgId" | "createdAt" | "updatedAt">>;

@Injectable()
export class StudentsService {
  constructor(private readonly firebase: FirebaseService) {}

  private get db() {
    return this.firebase.db;
  }

  private fromDoc(id: string, data: Record<string, unknown>): Student {
    return {
      id,
      orgId: data.orgId as string | undefined,
      name: data.name as string,
      parentName: data.parentName as string,
      phoneNumber: data.phoneNumber as string,
      guitarLevel: data.guitarLevel as Student["guitarLevel"],
      joinDate: data.joinDate as string,
      email: (data.email as string) || undefined,
      birthDate: data.birthDate as string | undefined,
      address: data.address as string | undefined,
      note: data.note as string | undefined,
      avatarUrl: data.avatarUrl as string | undefined,
      createdAt: data.createdAt as string | undefined,
      updatedAt: data.updatedAt as string | undefined,
    };
  }

  async list(caller: Caller): Promise<Student[]> {
    const orgId = requireOrg(caller);
    const snap = await this.db
      .collection("students")
      .where("orgId", "==", orgId)
      .orderBy("createdAt", "desc")
      .get();
    return snap.docs.map((d) => this.fromDoc(d.id, d.data()));
  }

  async get(caller: Caller, id: string): Promise<Student> {
    const orgId = requireOrg(caller);
    const snap = await this.db.collection("students").doc(id).get();
    if (!snap.exists) throw new NotFoundError("Học viên không tồn tại.");
    const student = this.fromDoc(snap.id, snap.data()!);
    if (student.orgId && student.orgId !== orgId) throw new PermissionError();
    return student;
  }

  async create(caller: Caller, input: CreateStudentInput): Promise<Student> {
    const orgId = requireOrg(caller);
    validateStudentInput(input);
    const phone = StudentPhone.create(input.phoneNumber).value;
    const dup = await this.db
      .collection("students")
      .where("orgId", "==", orgId)
      .where("phoneNumber", "==", phone)
      .limit(1)
      .get();
    if (!dup.empty) {
      throw new ConflictError("Số điện thoại đã tồn tại. Mỗi học viên dùng 1 SĐT riêng.");
    }
    const now = nowISO();
    const payload = {
      ...input,
      phoneNumber: phone,
      email: Email.createOptional(input.email) || undefined,
      orgId,
      createdAt: now,
      updatedAt: now,
    };
    const ref = await this.db.collection("students").add(payload);
    return this.fromDoc(ref.id, payload);
  }

  async update(caller: Caller, id: string, patchIn: UpdateStudentInput): Promise<{ ok: true }> {
    await this.get(caller, id);
    const orgId = requireOrg(caller);
    const patch: Record<string, unknown> = { ...patchIn };
    delete patch.orgId;
    if (patchIn.phoneNumber) {
      const phone = StudentPhone.create(patchIn.phoneNumber).value;
      const dup = await this.db
        .collection("students")
        .where("orgId", "==", orgId)
        .where("phoneNumber", "==", phone)
        .limit(1)
        .get();
      if (!dup.empty && dup.docs[0].id !== id) throw new ConflictError("Số điện thoại đã tồn tại.");
      patch.phoneNumber = phone;
    }
    if (patchIn.email !== undefined) {
      patch.email = Email.createOptional(patchIn.email) || undefined;
    }
    await this.db.collection("students").doc(id).update({ ...patch, updatedAt: nowISO() });
    return { ok: true };
  }

  async remove(caller: Caller, id: string): Promise<{ ok: true }> {
    await this.get(caller, id);
    const orgId = requireOrg(caller);
    const [invoices, classes, enrollments] = await Promise.all([
      this.db.collection("invoices").where("orgId", "==", orgId).where("studentId", "==", id).get(),
      this.db.collection("classes").where("orgId", "==", orgId).where("studentIds", "array-contains", id).get(),
      this.db.collection("enrollments").where("orgId", "==", orgId).where("studentId", "==", id).get(),
    ]);
    const batch = this.db.batch();
    batch.delete(this.db.collection("students").doc(id));
    for (const d of invoices.docs) batch.delete(d.ref);
    for (const d of enrollments.docs) batch.delete(d.ref);
    for (const d of classes.docs) {
      const ids = ((d.data().studentIds as string[]) ?? []).filter((sid) => sid !== id);
      batch.update(d.ref, { studentIds: ids, updatedAt: nowISO() });
    }
    await batch.commit();
    return { ok: true };
  }

  async stats(caller: Caller, id: string) {
    await this.get(caller, id);
    const orgId = requireOrg(caller);
    const snap = await this.db.collection("attendance_sheets").where("orgId", "==", orgId).get();
    let present = 0;
    let excused = 0;
    let absent = 0;
    for (const d of snap.docs) {
      const records = (d.data().records as { studentId: string; status: string }[]) ?? [];
      const r = records.find((x) => x.studentId === id);
      if (!r) continue;
      if (r.status === "present") present++;
      else if (r.status === "excused") excused++;
      else absent++;
    }
    const total = present + excused + absent;
    return { present, excused, absent, total, rate: total ? Math.round((present / total) * 100) : 0 };
  }
}
