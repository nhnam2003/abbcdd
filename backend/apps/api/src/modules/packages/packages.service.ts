import { Injectable } from "@nestjs/common";
import { NotFoundError, PermissionError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import {
  AmountVND,
  nowISO,
  validatePackageInput,
  type SessionPackage,
} from "@app/domain";
import type { Caller } from "@app/auth";
import { requireOrg } from "../../common/org.util";

export interface CreatePackageInput {
  studentId: string;
  studentName: string;
  classId?: string;
  totalSessions: number;
  price: number;
  startDate: string;
  expiryDate: string;
}

export type UpdatePackageInput = Partial<
  Pick<SessionPackage, "classId" | "totalSessions" | "usedSessions" | "price" | "startDate" | "expiryDate">
>;

@Injectable()
export class PackagesService {
  constructor(private readonly firebase: FirebaseService) {}

  private get db() {
    return this.firebase.db;
  }

  private fromDoc(id: string, data: Record<string, unknown>): SessionPackage {
    return {
      id,
      orgId: data.orgId as string | undefined,
      studentId: data.studentId as string,
      studentName: data.studentName as string,
      classId: data.classId as string | undefined,
      totalSessions: data.totalSessions as number,
      usedSessions: (data.usedSessions as number) ?? 0,
      price: (data.price as number) ?? 0,
      startDate: data.startDate as string,
      expiryDate: data.expiryDate as string,
      createdAt: data.createdAt as string | undefined,
    };
  }

  async listByStudent(caller: Caller, studentId: string): Promise<SessionPackage[]> {
    const orgId = requireOrg(caller);
    const snap = await this.db
      .collection("packages")
      .where("orgId", "==", orgId)
      .where("studentId", "==", studentId)
      .get();
    return snap.docs.map((d) => this.fromDoc(d.id, d.data()));
  }

  async create(caller: Caller, input: CreatePackageInput): Promise<SessionPackage> {
    const orgId = requireOrg(caller);
    validatePackageInput(input);
    AmountVND.create(input.price, "Giá gói");
    const payload = { ...input, orgId, usedSessions: 0, createdAt: nowISO() };
    const ref = await this.db.collection("packages").add(payload);
    return this.fromDoc(ref.id, payload);
  }

  async update(
    caller: Caller,
    id: string,
    patch: UpdatePackageInput,
  ): Promise<{ ok: true }> {
    const orgId = requireOrg(caller);
    const snap = await this.db.collection("packages").doc(id).get();
    if (!snap.exists) throw new NotFoundError("Gói không tồn tại.");
    const pkg = this.fromDoc(snap.id, snap.data()!);
    if (pkg.orgId && pkg.orgId !== orgId) throw new PermissionError();
    if (patch.price !== undefined) AmountVND.create(patch.price, "Giá gói");
    await this.db.collection("packages").doc(id).update({ ...patch });
    return { ok: true };
  }
}
