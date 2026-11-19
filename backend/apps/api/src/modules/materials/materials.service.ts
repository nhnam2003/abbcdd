import { Injectable } from "@nestjs/common";
import { NotFoundError, PermissionError, ValidationError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import { nowISO } from "@app/domain";
import type { Caller } from "@app/auth";
import { requireOrg } from "../../common/org.util";

@Injectable()
export class MaterialsService {
  constructor(private readonly firebase: FirebaseService) {}

  private get db() {
    return this.firebase.db;
  }

  async list(caller: Caller) {
    const orgId = requireOrg(caller);
    const snap = await this.db.collection("materials").where("orgId", "==", orgId).get();
    return { materials: snap.docs.map((d) => ({ id: d.id, ...d.data() })) };
  }

  async create(caller: Caller, input: { title?: string; url?: string }) {
    const orgId = requireOrg(caller);
    if (!input.title?.trim() || !input.url?.trim()) {
      throw new ValidationError("Thiếu tiêu đề/link tài liệu.");
    }
    const ref = await this.db.collection("materials").add({
      orgId,
      title: input.title.trim(),
      url: input.url.trim(),
      createdAt: nowISO(),
    });
    return { id: ref.id };
  }

  async remove(caller: Caller, id: string) {
    const orgId = requireOrg(caller);
    const snap = await this.db.collection("materials").doc(id).get();
    if (!snap.exists) throw new NotFoundError("Tài liệu không tồn tại.");
    if ((snap.data()?.orgId as string) !== orgId) throw new PermissionError();
    await snap.ref.delete();
    return { ok: true };
  }
}
