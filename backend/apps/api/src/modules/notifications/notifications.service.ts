import { Injectable } from "@nestjs/common";
import { PermissionError, ValidationError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import {
  DEFAULT_PREFS,
  addDaysISO,
  dedupKey,
  holdCoversMonth,
  invoiceKey,
  monthLabel,
  nowISO,
  packageCovers,
  packageStatus,
  planAutoBills,
  planLeaveNotifications,
  planOverdueNotifications,
  planTomorrowNotifications,
  proofReviewedBody,
  proofReviewedTitle,
  validateNoticeInput,
  vnDayName,
  type ClassNotice,
  type Notification,
  type NotificationDraft,
  type NotifyPrefs,
  type RecipientInput,
} from "@app/domain";
import type { Caller } from "@app/auth";
import { requireOrg } from "../../common/org.util";

function vnToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function vnTomorrow(): { iso: string; dayName: string } {
  const iso = addDaysISO(vnToday(), 1);
  const d = new Date(`${iso}T12:00:00+07:00`);
  return { iso, dayName: vnDayName(d) };
}

@Injectable()
export class NotificationsService {
  constructor(private readonly firebase: FirebaseService) {}

  private get db() {
    return this.firebase.db;
  }

  private nFromDoc(id: string, data: Record<string, unknown>): Notification {
    return {
      id,
      orgId: data.orgId as string,
      uid: data.uid as string,
      type: data.type as Notification["type"],
      title: data.title as string,
      body: data.body as string,
      link: data.link as string | undefined,
      dedupKey: data.dedupKey as string,
      read: (data.read as boolean) ?? false,
      createdAt: data.createdAt as string,
    };
  }

  async list(caller: Caller): Promise<Notification[]> {
    const snap = await this.db
      .collection("notifications")
      .where("uid", "==", caller.uid)
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();
    return snap.docs
      .map((d) => this.nFromDoc(d.id, d.data()))
      .filter((n) => !caller.orgId || n.orgId === caller.orgId);
  }

  async unreadCount(caller: Caller): Promise<{ count: number }> {
    return { count: (await this.list(caller)).filter((n) => !n.read).length };
  }

  async markRead(caller: Caller, id: string): Promise<{ ok: true }> {
    const ref = this.db.collection("notifications").doc(id);
    const snap = await ref.get();
    if (snap.exists && (snap.data()?.uid as string) === caller.uid) {
      await ref.update({ read: true });
    }
    return { ok: true };
  }

  async markAllRead(caller: Caller): Promise<{ ok: true; updated: number }> {
    const list = await this.list(caller);
    const unread = list.filter((n) => !n.read);
    const batch = this.db.batch();
    for (const n of unread) batch.update(this.db.collection("notifications").doc(n.id), { read: true });
    await batch.commit();
    return { ok: true, updated: unread.length };
  }

  async getPrefs(caller: Caller): Promise<NotifyPrefs> {
    const orgId = requireOrg(caller);
    const snap = await this.db.collection("notification_prefs").doc(caller.uid).get();
    if (!snap.exists) return { uid: caller.uid, orgId, ...DEFAULT_PREFS };
    const v = snap.data() as Record<string, unknown>;
    return {
      uid: caller.uid,
      orgId,
      overdueFee: (v.overdueFee as boolean | undefined) ?? true,
      classTomorrow: (v.classTomorrow as boolean | undefined) ?? true,
      teacherLeave: (v.teacherLeave as boolean | undefined) ?? true,
      paymentProof: (v.paymentProof as boolean | undefined) ?? true,
      autoBill: (v.autoBill as boolean | undefined) ?? true,
      updatedAt: v.updatedAt as string | undefined,
    };
  }

  async savePrefs(
    caller: Caller,
    patch: Partial<Omit<NotifyPrefs, "uid" | "orgId">>,
  ): Promise<NotifyPrefs> {
    const orgId = requireOrg(caller);
    const current = await this.getPrefs(caller);
    const next: NotifyPrefs = {
      ...current,
      ...patch,
      uid: caller.uid,
      orgId,
      updatedAt: nowISO(),
    };
    await this.db.collection("notification_prefs").doc(caller.uid).set(next, { merge: true });
    return next;
  }

  private async saveIdempotent(draft: NotificationDraft, createdAt: string): Promise<boolean> {
    const dup = await this.db
      .collection("notifications")
      .where("dedupKey", "==", draft.dedupKey)
      .limit(1)
      .get();
    if (!dup.empty) return false;
    await this.db.collection("notifications").add({ ...draft, createdAt });
    return true;
  }

  async notice(
    caller: Caller,
    input: { classId?: string; date?: string; makeupDate?: string; reason?: string },
  ) {
    if (!["owner", "admin", "teacher"].includes(caller.role)) {
      throw new PermissionError("Chỉ GV/quản lý báo nghỉ.");
    }
    validateNoticeInput(input);
    const orgId = requireOrg(caller);
    const classSnap = await this.db.collection("classes").doc(input.classId!).get();
    if (!classSnap.exists) throw new ValidationError("Lớp không tồn tại.");
    const cls = classSnap.data() as {
      orgId: string;
      name: string;
      teacherId: string;
      teacherName: string;
    };
    if (cls.orgId !== orgId) throw new PermissionError();
    if (caller.role === "teacher" && cls.teacherId !== caller.uid) {
      throw new PermissionError("Bạn chỉ được báo nghỉ lớp mình dạy.");
    }
    const me = await this.db.collection("users").doc(caller.uid).get();
    const ref = await this.db.collection("class_notices").add({
      orgId,
      classId: classSnap.id,
      className: cls.name,
      date: input.date,
      makeupDate: input.makeupDate || null,
      reason: (input.reason ?? "").slice(0, 500),
      byUid: caller.uid,
      byName: (me.data()?.displayName as string) ?? cls.teacherName,
      fannedOut: false,
      createdAt: nowISO(),
    });
    return { id: ref.id };
  }

  async review(caller: Caller, invoiceId: string, approve: boolean) {
    if (!["owner", "admin", "teacher"].includes(caller.role)) {
      throw new PermissionError("Chỉ GV/quản lý duyệt biên lai.");
    }
    if (!invoiceId || typeof approve !== "boolean") {
      throw new ValidationError("Thiếu hóa đơn / kết quả duyệt.");
    }
    const orgId = requireOrg(caller);
    const ref = this.db.collection("invoices").doc(invoiceId);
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
      proofSubmittedAt?: string;
      ownerChecked?: boolean;
    };
    if (inv.orgId !== orgId) throw new PermissionError();
    if (inv.ownerChecked === false) {
      throw new ValidationError("Bill tháng này chủ quán chưa duyệt, chưa thu được.");
    }
    if (inv.status !== "pending" || (inv.proofStatus ?? "none") !== "submitted") {
      throw new ValidationError("Không có biên lai nào đang chờ duyệt.");
    }
    if (caller.role === "teacher") {
      const cls = await this.db.collection("classes").doc(inv.classId).get();
      if (!cls.exists || (cls.data()?.teacherId as string) !== caller.uid) {
        throw new PermissionError("Bạn chỉ được duyệt bill lớp mình dạy.");
      }
    }
    const now = nowISO();
    if (approve) {
      await ref.update({ proofStatus: "approved", status: "paid", paidAt: now });
    } else {
      await ref.update({ proofStatus: "rejected" });
    }

    try {
      const linked = await this.db
        .collection("users")
        .where("orgId", "==", orgId)
        .where("role", "in", ["parent", "student"])
        .get();
      const prefsSnap = await this.db.collection("notification_prefs").where("orgId", "==", orgId).get();
      const off = new Set(
        prefsSnap.docs.filter((d) => (d.data().paymentProof as boolean) === false).map((d) => d.id),
      );
      const stamp = inv.proofSubmittedAt ?? now;
      for (const u of linked.docs) {
        const ids = (u.data().linkedStudentIds as string[]) ?? (u.data().role === "student" ? [u.id] : []);
        if (!ids.includes(inv.studentId) || off.has(u.id)) continue;
        const key = dedupKey("payment_proof", `${snap.id}|${stamp}|${approve ? "ok" : "no"}`, u.id);
        await this.saveIdempotent(
          {
            orgId,
            uid: u.id,
            type: "payment_proof",
            title: proofReviewedTitle(approve),
            body: proofReviewedBody(inv.month, inv.amount, approve),
            link: "/portal",
            dedupKey: key,
            read: false,
          },
          now,
        );
      }
    } catch {
      // best-effort: không chặn phản hồi duyệt
    }
    return { ok: true, approved: approve };
  }

  async sweep(caller: Caller, dryRun = false) {
    if (!["owner", "admin"].includes(caller.role)) {
      throw new PermissionError("Chỉ quản lý quét nhắc.");
    }
    const orgId = requireOrg(caller);
    const today = vnToday();
    const tomorrow = vnTomorrow();
    const now = nowISO();

    const [userSnap, prefsSnap, invSnap, classSnap, noticeSnap] = await Promise.all([
      this.db.collection("users").where("orgId", "==", orgId).get(),
      this.db.collection("notification_prefs").where("orgId", "==", orgId).get(),
      this.db.collection("invoices").where("orgId", "==", orgId).where("status", "==", "pending").get(),
      this.db.collection("classes").where("orgId", "==", orgId).where("active", "==", true).get(),
      this.db.collection("class_notices").where("orgId", "==", orgId).where("fannedOut", "==", false).get(),
    ]);

    const recipients: RecipientInput[] = userSnap.docs
      .filter((d) => ["parent", "student", "teacher"].includes(d.data().role as string))
      .map((d) => ({
        uid: d.id,
        orgId,
        linkedStudentIds:
          d.data().role === "student" ? [d.id] : ((d.data().linkedStudentIds as string[]) ?? []),
      }));

    const prefs = new Map<string, NotifyPrefs>();
    for (const d of prefsSnap.docs) {
      prefs.set(d.id, { uid: d.id, orgId, ...DEFAULT_PREFS, ...(d.data() as object) } as NotifyPrefs);
    }
    const prefsOf = (uid: string) => prefs.get(uid) ?? null;

    const invoices = invSnap.docs.map((d) => {
      const v = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        studentId: v.studentId as string,
        studentName: v.studentName as string,
        month: v.month as string,
        amount: v.amount as number,
        status: "pending",
        createdAt: v.createdAt as string | undefined,
      };
    });
    const classes = classSnap.docs.map((d) => {
      const v = d.data() as Record<string, unknown>;
      const s = (v.schedule as { dayOfWeek: string; time: string }) ?? { dayOfWeek: "", time: "" };
      return {
        id: d.id,
        name: v.name as string,
        schedule: s,
        teacherId: v.teacherId as string,
        teacherName: v.teacherName as string,
        studentIds: (v.studentIds as string[]) ?? [],
        tuitionRate: (v.tuitionRate as number) ?? 0,
      };
    });

    const drafts: NotificationDraft[] = [
      ...planOverdueNotifications(invoices, recipients, prefsOf, today, 7),
      ...planTomorrowNotifications(classes, recipients, prefsOf, tomorrow.dayName, tomorrow.iso),
    ];

    const notices = noticeSnap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as ClassNotice);
    const classById = new Map(classes.map((c) => [c.id, c]));
    for (const n of notices) {
      const cls = classById.get(n.classId);
      if (!cls) continue;
      drafts.push(...planLeaveNotifications(n, cls.studentIds, recipients, prefsOf));
    }

    let created = 0;
    if (!dryRun) {
      for (const draft of drafts) {
        if (await this.saveIdempotent(draft, now)) created++;
      }
      await Promise.all(
        notices.map((n) => this.db.collection("class_notices").doc(n.id).update({ fannedOut: true })),
      );
    }

    const monthKey = today.slice(0, 7);
    const auto = await this.autoMonthlyBills(orgId, monthKey, today, now, dryRun, classes);
    return {
      today,
      tomorrow: tomorrow.iso,
      planned: drafts.length,
      created: dryRun ? 0 : created,
      skipped: dryRun ? drafts.length : drafts.length - created,
      noticesFannedOut: dryRun ? 0 : notices.length,
      autoBilled: auto.created,
      autoSkipped: auto.skipped,
    };
  }

  private async autoMonthlyBills(
    orgId: string,
    monthKey: string,
    today: string,
    now: string,
    dryRun: boolean,
    classes: {
      id: string;
      name: string;
      studentIds: string[];
      teacherId: string;
      teacherName: string;
      tuitionRate: number;
    }[],
  ): Promise<{ created: number; skipped: number }> {
    const orgRef = this.db.collection("organizations").doc(orgId);
    const orgSnap = await orgRef.get();
    if ((orgSnap.data()?.autoInvoiceMonth as string) === monthKey) {
      return { created: 0, skipped: 0 };
    }
    const [studentSnap, pkgSnap, enrSnap, invSnap, prefsSnap, staffSnap] = await Promise.all([
      this.db.collection("students").where("orgId", "==", orgId).get(),
      this.db.collection("packages").where("orgId", "==", orgId).get(),
      this.db.collection("enrollments").where("orgId", "==", orgId).where("status", "==", "on-hold").get(),
      this.db.collection("invoices").where("orgId", "==", orgId).where("monthKey", "==", monthKey).get(),
      this.db.collection("notification_prefs").where("orgId", "==", orgId).get(),
      this.db.collection("users").where("orgId", "==", orgId).where("role", "in", ["owner", "admin"]).get(),
    ]);

    const names = new Map(studentSnap.docs.map((d) => [d.id, (d.data().name as string) ?? "Học viên"]));
    const existing = new Set(
      invSnap.docs.map((d) =>
        invoiceKey(d.data().studentId as string, d.data().classId as string, monthKey),
      ),
    );
    const pkgs = pkgSnap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as {
      id: string;
      studentId: string;
      studentName: string;
      classId?: string;
      totalSessions: number;
      usedSessions: number;
      price: number;
      startDate: string;
      expiryDate: string;
    });
    const holds = enrSnap.docs.map((d) => d.data() as { studentId: string; classId: string; from: string; to?: string });

    const { picks, skippedPackaged, skippedHeld, skippedDup } = planAutoBills(
      classes.map((c) => ({ ...c, active: true })),
      (id) => names.get(id) ?? null,
      monthKey,
      existing,
      (sid, cid) =>
        pkgs.some(
          (p) => p.studentId === sid && packageStatus(p, today) === "active" && packageCovers(p, cid, today),
        ),
      (sid, cid) =>
        holds.some((h) => h.studentId === sid && h.classId === cid && holdCoversMonth(h.from, h.to, monthKey)),
    );

    let created = 0;
    if (!dryRun) {
      for (const p of picks) {
        const dup = await this.db
          .collection("invoices")
          .where("orgId", "==", orgId)
          .where("studentId", "==", p.studentId)
          .where("classId", "==", p.classId)
          .where("monthKey", "==", monthKey)
          .limit(1)
          .get();
        if (!dup.empty) continue;
        await this.db.collection("invoices").add({
          orgId,
          studentId: p.studentId,
          studentName: p.studentName,
          classId: p.classId,
          className: p.className,
          month: monthLabel(monthKey),
          monthKey,
          amount: p.amount,
          status: "pending",
          ownerChecked: false,
          createdByUid: "auto-sweep",
          createdAt: now,
        });
        created++;
      }
      await orgRef.update({ autoInvoiceMonth: monthKey });
      if (created > 0) {
        const off = new Set(
          prefsSnap.docs.filter((d) => (d.data().autoBill as boolean) === false).map((d) => d.id),
        );
        for (const m of staffSnap.docs) {
          if (off.has(m.id)) continue;
          await this.saveIdempotent(
            {
              orgId,
              uid: m.id,
              type: "auto_bill",
              title: `Bill tháng ${monthLabel(monthKey)} chờ duyệt`,
              body:
                `Máy đã soạn ${created} hóa đơn tháng mới (bỏ gói buổi + bảo lưu). ` +
                `Chủ quán kiểm tra xong bấm Duyệt thì phụ huynh mới thấy để đóng.`,
              link: "/dashboard/billing",
              dedupKey: dedupKey("auto_bill", monthKey, m.id),
              read: false,
            },
            now,
          );
        }
      }
    }
    return { created: dryRun ? picks.length : created, skipped: skippedPackaged + skippedHeld + skippedDup };
  }
}
