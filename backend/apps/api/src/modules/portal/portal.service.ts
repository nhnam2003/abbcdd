import { Injectable } from "@nestjs/common";
import { NotFoundError, PermissionError, ValidationError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import {
  dedupKey,
  nowISO,
  proofSubmittedBody,
  proofSubmittedTitle,
} from "@app/domain";
import type { Caller } from "@app/auth";
import { requireOrg } from "../../common/org.util";

export interface CreateLeaveInput {
  studentId?: string;
  classId?: string;
  dateFrom?: string;
  dateTo?: string;
  reason?: string;
}

export interface SubmitProofInput {
  invoiceId?: string;
  proofUrl?: string;
}

@Injectable()
export class PortalService {
  constructor(private readonly firebase: FirebaseService) {}

  private get db() {
    return this.firebase.db;
  }

  private async context(caller: Caller): Promise<{ orgId: string; studentIds: string[] }> {
    if (caller.role !== "parent" && caller.role !== "student") {
      throw new PermissionError();
    }
    const orgId = requireOrg(caller);
    const me = await this.db.collection("users").doc(caller.uid).get();
    const studentIds = (me.data()?.linkedStudentIds as string[]) ?? [];
    if (studentIds.length === 0) {
      throw new ValidationError("Tài khoản chưa liên kết học viên nào. Liên hệ quản trị quán.");
    }
    return { orgId, studentIds };
  }

  async summary(caller: Caller) {
    const { orgId, studentIds } = await this.context(caller);
    const [studentSnaps, invoiceSnap, materialSnap, leaveSnap, noticeSnap, classSnap] =
      await Promise.all([
        Promise.all(studentIds.map((id) => this.db.collection("students").doc(id).get())),
        this.db.collection("invoices").where("orgId", "==", orgId).get(),
        this.db.collection("materials").where("orgId", "==", orgId).get(),
        this.db.collection("leave_requests").where("orgId", "==", orgId).get(),
        this.db.collection("class_notices").where("orgId", "==", orgId).get(),
        this.db.collection("classes").where("orgId", "==", orgId).get(),
      ]);

    const students = studentSnaps.filter((s) => s.exists).map((s) => ({ id: s.id, ...s.data() }));
    const studentSet = new Set(students.map((s) => (s as { id: string }).id));
    const classIds = new Set<string>();
    const myClasses = classSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((c) => {
        const ids = (c as { studentIds?: string[] }).studentIds ?? [];
        const hit = ids.some((id) => studentSet.has(id));
        if (hit) classIds.add(c.id);
        return hit;
      });
    const invoices = invoiceSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as { id: string; studentId: string; ownerChecked?: boolean })
      .filter((v) => studentSet.has(v.studentId) && v.ownerChecked !== false);
    const sheets: unknown[] = [];
    for (const cid of classIds) {
      const ss = await this.db.collection("attendance_sheets").where("classId", "==", cid).get();
      for (const d of ss.docs) sheets.push({ id: d.id, ...d.data() });
    }
    const materials = materialSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const leaves = leaveSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as { id: string; studentId: string })
      .filter((v) => studentSet.has(v.studentId));
    const notices = noticeSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as { id: string; classId: string })
      .filter((v) => classIds.has(v.classId));
    const orgSnap = await this.db.collection("organizations").doc(orgId).get();
    const org = orgSnap.exists ? { id: orgSnap.id, ...orgSnap.data() } : null;
    const meDoc = await this.db.collection("users").doc(caller.uid).get();
    const canSelfPay =
      caller.role === "parent" || (meDoc.data()?.canSelfPay as boolean) === true;

    return {
      org,
      students,
      classes: myClasses,
      invoices,
      sheets,
      materials,
      leaves,
      notices,
      canSelfPay,
    };
  }

  async listLeaves(caller: Caller) {
    const orgId = requireOrg(caller);
    const snap = await this.db
      .collection("leave_requests")
      .where("orgId", "==", orgId)
      .where("status", "==", "pending")
      .get();
    const studentIds = [...new Set(snap.docs.map((d) => (d.data() as { studentId: string }).studentId))];
    const names = new Map<string, string>();
    await Promise.all(
      studentIds.map(async (sid) => {
        const s = await this.db.collection("students").doc(sid).get();
        if (s.exists) names.set(sid, (s.data()?.name as string) ?? sid);
      }),
    );
    return {
      leaves: snap.docs.map((d) => {
        const v = d.data() as Record<string, unknown>;
        return { id: d.id, ...v, studentName: names.get(v.studentId as string) ?? (v.studentId as string) };
      }),
    };
  }

  async createLeave(caller: Caller, input: CreateLeaveInput) {
    const { orgId, studentIds } = await this.context(caller);
    if (caller.role !== "parent") {
      const me = await this.db.collection("users").doc(caller.uid).get();
      if ((me.data()?.canSelfPay as boolean) !== true) {
        throw new PermissionError("Chỉ phụ huynh gửi đơn nghỉ.");
      }
    }
    if (!input.studentId || !input.dateFrom || !input.dateTo) {
      throw new ValidationError("Thiếu học viên / từ ngày / đến ngày.");
    }
    if (!studentIds.includes(input.studentId)) {
      throw new PermissionError("Học viên không thuộc quản lý của bạn.");
    }
    if (input.dateFrom > input.dateTo) throw new ValidationError("Đến ngày phải sau từ ngày.");
    const ref = await this.db.collection("leave_requests").add({
      orgId,
      studentId: input.studentId,
      classId: input.classId ?? "",
      dateFrom: input.dateFrom,
      dateTo: input.dateTo,
      reason: input.reason ?? "",
      status: "pending",
      byUid: caller.uid,
      createdAt: nowISO(),
    });
    return { id: ref.id };
  }

  async reviewLeave(caller: Caller, id: string, status: string) {
    if (!["approved", "rejected"].includes(status)) throw new ValidationError("Thiếu id/trạng thái.");
    const orgId = requireOrg(caller);
    const ref = this.db.collection("leave_requests").doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new NotFoundError("Đơn không tồn tại.");
    const v = snap.data() as {
      orgId: string;
      studentId: string;
      classId: string;
      dateFrom: string;
      dateTo: string;
      status: string;
    };
    if (caller.role !== "superadmin" && v.orgId !== orgId) throw new PermissionError();
    await ref.update({ status });

    if (status === "approved" && v.classId) {
      const sheets = await this.db.collection("attendance_sheets").where("classId", "==", v.classId).get();
      for (const d of sheets.docs) {
        const s = d.data() as { date: string; records: { studentId: string; status: string }[] };
        if (s.date < v.dateFrom || s.date > v.dateTo) continue;
        const recs = s.records.map((r) =>
          r.studentId === v.studentId ? { ...r, status: "excused" } : r,
        );
        if (JSON.stringify(recs) !== JSON.stringify(s.records)) {
          await d.ref.update({ records: recs });
        }
      }
    }
    return { ok: true };
  }

  async submitProof(caller: Caller, input: SubmitProofInput) {
    const { orgId, studentIds } = await this.context(caller);
    if (!input.invoiceId || !input.proofUrl) {
      throw new ValidationError("Thiếu hóa đơn / ảnh biên lai.");
    }
    if (!/^https:\/\//.test(input.proofUrl)) throw new ValidationError("Link biên lai không hợp lệ.");

    const ref = this.db.collection("invoices").doc(input.invoiceId);
    const snap = await ref.get();
    if (!snap.exists) throw new ValidationError("Hóa đơn không tồn tại.");
    const inv = snap.data() as {
      orgId: string;
      studentId: string;
      studentName: string;
      month: string;
      amount: number;
      status: string;
      classId: string;
      proofStatus?: string;
    };
    if (inv.orgId !== orgId) throw new PermissionError();
    if (!studentIds.includes(inv.studentId)) throw new PermissionError("Hóa đơn không phải của con bạn.");
    if (inv.status !== "pending") {
      throw new ValidationError("Hóa đơn này đã đóng, không cần nộp biên lai.");
    }
    if (inv.proofStatus === "submitted") {
      throw new ValidationError("Biên lai đang chờ duyệt, vui lòng đợi GV xác nhận.");
    }

    const now = nowISO();
    await ref.update({
      proofUrl: input.proofUrl,
      proofStatus: "submitted",
      proofSubmittedAt: now,
      paymentMethod: "transfer",
    });

    try {
      const clsSnap = await this.db.collection("classes").doc(inv.classId).get();
      const teacherId = (clsSnap.data()?.teacherId as string) ?? "";
      const staffSnap = await this.db
        .collection("users")
        .where("orgId", "==", inv.orgId)
        .where("role", "in", ["owner", "admin"])
        .get();
      const uids = new Set<string>([teacherId, ...staffSnap.docs.map((d) => d.id)]);
      uids.delete("");
      const prefsSnap = await this.db
        .collection("notification_prefs")
        .where("orgId", "==", inv.orgId)
        .get();
      const off = new Set(
        prefsSnap.docs.filter((d) => (d.data().paymentProof as boolean) === false).map((d) => d.id),
      );
      for (const uid of uids) {
        if (off.has(uid)) continue;
        const key = dedupKey("payment_proof", `${snap.id}|${now}`, uid);
        const dup = await this.db
          .collection("notifications")
          .where("dedupKey", "==", key)
          .limit(1)
          .get();
        if (!dup.empty) continue;
        await this.db.collection("notifications").add({
          orgId: inv.orgId,
          uid,
          type: "payment_proof",
          title: proofSubmittedTitle(),
          body: proofSubmittedBody(inv.studentName, inv.month, inv.amount),
          link: "/dashboard/billing",
          dedupKey: key,
          read: false,
          createdAt: now,
        });
      }
    } catch {
      // best-effort
    }

    return { ok: true };
  }
}
