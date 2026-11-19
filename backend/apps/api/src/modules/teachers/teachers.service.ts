import { Injectable } from "@nestjs/common";
import { NotFoundError, PermissionError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import {
  AmountVND,
  Email,
  StudentPhone,
  nowISO,
  validateTeacherInput,
  type Teacher,
} from "@app/domain";
import type { Caller } from "@app/auth";
import { requireOrg } from "../../common/org.util";

export interface CreateTeacherInput extends Omit<Teacher, "id" | "createdAt" | "updatedAt"> {}
export type UpdateTeacherInput = Partial<Omit<Teacher, "id" | "orgId" | "createdAt" | "updatedAt">>;

@Injectable()
export class TeachersService {
  constructor(private readonly firebase: FirebaseService) {}

  private get db() {
    return this.firebase.db;
  }

  private fromDoc(id: string, data: Record<string, unknown>): Teacher {
    return {
      id,
      orgId: data.orgId as string | undefined,
      userId: data.userId as string | undefined,
      name: data.name as string,
      phone: data.phone as string,
      email: (data.email as string) || undefined,
      specialties: (data.specialties as Teacher["specialties"]) ?? [],
      contract: data.contract as Teacher["contract"],
      availability: (data.availability as Teacher["availability"]) ?? [],
      active: (data.active as boolean) ?? true,
      createdAt: data.createdAt as string | undefined,
      updatedAt: data.updatedAt as string | undefined,
    };
  }

  async list(caller: Caller): Promise<Teacher[]> {
    const orgId = requireOrg(caller);
    const snap = await this.db
      .collection("teachers")
      .where("orgId", "==", orgId)
      .orderBy("createdAt", "desc")
      .get();
    return snap.docs.map((d) => this.fromDoc(d.id, d.data()));
  }

  async get(caller: Caller, id: string): Promise<Teacher> {
    const orgId = requireOrg(caller);
    const snap = await this.db.collection("teachers").doc(id).get();
    if (!snap.exists) throw new NotFoundError("Giáo viên không tồn tại.");
    const teacher = this.fromDoc(snap.id, snap.data()!);
    if (teacher.orgId && teacher.orgId !== orgId) throw new PermissionError();
    return teacher;
  }

  async create(caller: Caller, input: CreateTeacherInput): Promise<Teacher> {
    const orgId = requireOrg(caller);
    validateTeacherInput(input);
    const now = nowISO();
    const payload = {
      ...input,
      phone: StudentPhone.create(input.phone).value,
      email: Email.createOptional(input.email) || undefined,
      orgId,
      createdAt: now,
      updatedAt: now,
    };
    const ref = await this.db.collection("teachers").add(payload);
    return this.fromDoc(ref.id, payload);
  }

  async update(caller: Caller, id: string, patch: UpdateTeacherInput): Promise<{ ok: true }> {
    await this.get(caller, id);
    const clean: Record<string, unknown> = { ...patch };
    delete clean.orgId;
    if (patch.phone) clean.phone = StudentPhone.create(patch.phone).value;
    if (patch.email !== undefined) clean.email = Email.createOptional(patch.email) || undefined;
    if (patch.contract) AmountVND.create(patch.contract.hourlyRate, "Rate/giờ");
    await this.db.collection("teachers").doc(id).update({ ...clean, updatedAt: nowISO() });
    return { ok: true };
  }

  async remove(caller: Caller, id: string): Promise<{ ok: true }> {
    await this.get(caller, id);
    await this.db.collection("teachers").doc(id).delete();
    return { ok: true };
  }
}
