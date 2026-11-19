import { Injectable } from "@nestjs/common";
import { NotFoundError, PermissionError, ValidationError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import {
  dedupKey,
  levelFromCourse,
  newLeadBody,
  newLeadTitle,
  nowISO,
  assertTransition,
  monthKeyFromDate,
  spamBlockReason,
  validateLeadInput,
  type Lead,
  type LeadStatus,
} from "@app/domain";
import type { Caller } from "@app/auth";
import { requireOrg } from "../../common/org.util";
import { StudentsService } from "../students/students.service";
import { ClassesService } from "../classes/classes.service";

export interface CreateLeadInput {
  name?: string;
  phone?: string;
  course?: string;
  note?: string;
  orgId?: string;
}

export interface UpdateLeadInput {
  status?: LeadStatus;
  consultantUid?: string;
  consultantName?: string;
  trialDate?: string;
  note?: string;
}

export interface ConvertLeadInput {
  leadId?: string;
  parentName?: string;
  name?: string;
  phoneNumber?: string;
  guitarLevel?: string;
  joinDate?: string;
  classId?: string;
}

@Injectable()
export class LeadsService {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly students: StudentsService,
    private readonly classes: ClassesService,
  ) {}

  private get db() {
    return this.firebase.db;
  }

  private fromDoc(id: string, data: Record<string, unknown>): Lead {
    return {
      id,
      orgId: data.orgId as string | undefined,
      name: data.name as string,
      phone: data.phone as string,
      course: data.course as string,
      note: data.note as string | undefined,
      status: (data.status as LeadStatus) ?? "new",
      consultantUid: data.consultantUid as string | undefined,
      consultantName: data.consultantName as string | undefined,
      trialDate: data.trialDate as string | undefined,
      studentId: data.studentId as string | undefined,
      source: "landing",
      createdMonth: (data.createdMonth as string) ?? ((data.createdAt as string) ?? "").slice(0, 7),
      createdAt: (data.createdAt as string) ?? "",
      updatedAt: (data.updatedAt as string) ?? "",
    };
  }

  async createPublic(input: CreateLeadInput) {
    const normalized = validateLeadInput(input);
    let orgId = (input.orgId ?? "").trim();
    if (orgId) {
      const org = await this.db.collection("organizations").doc(orgId).get();
      if (!org.exists || org.data()?.active === false) {
        throw new ValidationError("Trung tâm không tồn tại hoặc tạm ngưng nhận đăng ký.");
      }
    } else {
      const orgs = await this.db.collection("organizations").where("active", "==", true).get();
      if (orgs.empty) throw new ValidationError("Trung tâm chưa sẵn sàng nhận đăng ký.");
      if (orgs.size > 1) {
        throw new ValidationError("Thiếu thông tin trung tâm. Liên hệ trực tiếp để đăng ký.");
      }
      orgId = orgs.docs[0].id;
    }

    const existing = await this.db
      .collection("leads")
      .where("orgId", "==", orgId)
      .where("phone", "==", normalized.phone)
      .limit(20)
      .get();
    const samples = existing.docs.map((d) => ({
      status: d.data().status as LeadStatus,
      createdAt: (d.data().createdAt as string) ?? "",
    }));
    const blocked = spamBlockReason(samples, nowISO());
    if (blocked) {
      return { ok: true, message: blocked };
    }

    const now = nowISO();
    const ref = await this.db.collection("leads").add({
      orgId,
      name: normalized.name,
      phone: normalized.phone,
      course: normalized.course,
      ...(normalized.note ? { note: normalized.note } : {}),
      status: "new",
      source: "landing",
      createdMonth: monthKeyFromDate(now),
      createdAt: now,
      updatedAt: now,
    });

    try {
      const staff = await this.db
        .collection("users")
        .where("orgId", "==", orgId)
        .where("role", "in", ["owner", "admin"])
        .get();
      for (const m of staff.docs) {
        const key = dedupKey("new_lead", ref.id, m.id);
        const dup = await this.db
          .collection("notifications")
          .where("dedupKey", "==", key)
          .limit(1)
          .get();
        if (!dup.empty) continue;
        await this.db.collection("notifications").add({
          orgId,
          uid: m.id,
          type: "new_lead",
          title: newLeadTitle(),
          body: newLeadBody(normalized.name, normalized.course),
          link: "/dashboard/leads",
          dedupKey: key,
          read: false,
          createdAt: now,
        });
      }
    } catch {
      // best-effort
    }

    return {
      ok: true,
      message: "Đã nhận đăng ký học thử! Chúng tôi sẽ liên hệ với bạn sớm nhất.",
    };
  }

  async list(caller: Caller): Promise<Lead[]> {
    const orgId = requireOrg(caller);
    const snap = await this.db
      .collection("leads")
      .where("orgId", "==", orgId)
      .orderBy("createdAt", "desc")
      .get();
    return snap.docs.map((d) => this.fromDoc(d.id, d.data()));
  }

  async update(caller: Caller, id: string, patch: UpdateLeadInput): Promise<{ ok: true }> {
    const orgId = requireOrg(caller);
    const snap = await this.db.collection("leads").doc(id).get();
    if (!snap.exists) throw new NotFoundError("Lead không tồn tại.");
    const lead = this.fromDoc(snap.id, snap.data()!);
    if (lead.orgId && lead.orgId !== orgId) throw new PermissionError();
    if (patch.status) assertTransition(lead.status, patch.status);

    const clean: Record<string, unknown> = { updatedAt: nowISO() };
    for (const key of ["status", "consultantUid", "consultantName", "trialDate", "note"] as const) {
      if (patch[key] !== undefined) clean[key] = patch[key];
    }
    await snap.ref.update(clean);
    return { ok: true };
  }

  async convert(caller: Caller, input: ConvertLeadInput) {
    const orgId = requireOrg(caller);
    const leadId = input.leadId;
    if (!leadId) throw new ValidationError("Thiếu lead.");
    const snap = await this.db.collection("leads").doc(leadId).get();
    if (!snap.exists) throw new ValidationError("Lead không tồn tại.");
    const lead = this.fromDoc(snap.id, snap.data()!);
    if (lead.orgId !== orgId) throw new PermissionError();
    if (lead.status === "won" || lead.studentId) {
      throw new ValidationError("Lead này đã chuyển thành học viên rồi.");
    }
    const parentName = (input.parentName ?? "").trim();
    if (!parentName) {
      throw new ValidationError("Nhập tên phụ huynh (hoặc người liên hệ) để tạo hồ sơ.");
    }
    const guitarLevel = input.guitarLevel ?? levelFromCourse(lead.course);
    const joinDate = input.joinDate ?? new Date().toISOString().slice(0, 10);
    const student = await this.students.create(caller, {
      name: (input.name ?? lead.name).trim(),
      parentName,
      phoneNumber: (input.phoneNumber ?? lead.phone).trim(),
      guitarLevel: guitarLevel as never,
      joinDate,
    });

    if (input.classId) {
      const cls = await this.classes.get(caller, input.classId);
      if (!cls.active) throw new ValidationError("Lớp đã ngừng hoạt động.");
      await this.classes.enroll(caller, input.classId, student.id);
    }

    await snap.ref.update({
      status: "won",
      studentId: student.id,
      name: (input.name ?? lead.name).trim(),
      consultantUid: caller.uid,
      updatedAt: nowISO(),
    });
    return { studentId: student.id, classId: input.classId || null };
  }
}
