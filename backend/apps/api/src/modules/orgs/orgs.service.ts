import { Injectable } from "@nestjs/common";
import { ValidationError, NotFoundError, PermissionError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import { nowISO } from "@app/domain";
import type { Caller } from "@app/auth";
import { requireOrg } from "../../common/org.util";

const EDITABLE_ORG_FIELDS = [
  "name",
  "active",
  "setupCompleted",
  "logoUrl",
  "bannerUrl",
  "address",
  "phone",
  "plan",
  "bankBin",
  "accountNumber",
  "accountName",
] as const;

export type OrgPatch = Partial<Record<(typeof EDITABLE_ORG_FIELDS)[number], unknown>>;

@Injectable()
export class OrgsService {
  constructor(private readonly firebase: FirebaseService) {}

  private get db() {
    return this.firebase.db;
  }

  async list() {
    const snap = await this.db.collection("organizations").orderBy("createdAt", "desc").get();
    const orgs = await Promise.all(
      snap.docs.map(async (d) => {
        const count = await this.db.collection("users").where("orgId", "==", d.id).count().get();
        return { id: d.id, ...d.data(), members: count.data().count };
      }),
    );
    const totalUsers = orgs.reduce((s, o) => s + ((o.members as number) ?? 0), 0);
    return { orgs, totalUsers };
  }

  async create(name: string, caller: Caller) {
    const trimmed = (name ?? "").trim();
    if (!trimmed) throw new ValidationError("Vui lòng nhập tên tổ chức.");
    const ref = await this.db.collection("organizations").add({
      name: trimmed,
      active: true,
      setupCompleted: false,
      plan: "basic",
      ownerUid: null,
      createdAt: nowISO(),
      createdByUid: caller.uid,
    });
    return { orgId: ref.id };
  }

  async update(id: string, patch: OrgPatch) {
    const ref = this.db.collection("organizations").doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new NotFoundError("Tổ chức không tồn tại.");
    await ref.update(this.clean(patch));
    return { ok: true };
  }

  async current(caller: Caller) {
    const orgId = requireOrg(caller);
    const snap = await this.db.collection("organizations").doc(orgId).get();
    if (!snap.exists) throw new NotFoundError("Tổ chức không tồn tại.");
    return { id: snap.id, ...snap.data() };
  }

  async updateCurrent(caller: Caller, patch: OrgPatch) {
    if (caller.role !== "owner" && caller.role !== "admin") {
      throw new PermissionError("Chỉ quản lý cập nhật tổ chức.");
    }
    const orgId = requireOrg(caller);
    return this.update(orgId, patch);
  }

  private clean(patch: OrgPatch): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const key of EDITABLE_ORG_FIELDS) {
      if (patch[key] !== undefined) out[key] = patch[key];
    }
    if (out.name !== undefined && !String(out.name).trim()) {
      throw new ValidationError("Vui lòng nhập tên tổ chức.");
    }
    return out;
  }
}
