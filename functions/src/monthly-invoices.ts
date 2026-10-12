// Cloud Function: scheduledMonthlyInvoices (P3-07, M0-04 per-org).
// Deploy riêng trong functions/ (Node 20, firebase-functions v6, firebase-admin).
// Cron: 0 0 1 * * Asia/Ho_Chi_Minh — duyệt từng org active → lớp active org đó →
// sinh invoice pending, skip trùng (orgId, studentId, classId, monthKey).

import { onSchedule } from "firebase-functions/v2/scheduler";
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

initializeApp();

function monthKeyOf(d: Date): { month: string; monthKey: string } {
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  return { month: `${m}/${y}`, monthKey: `${y}-${String(m).padStart(2, "0")}` };
}

export const scheduledMonthlyInvoices = onSchedule(
  { schedule: "0 0 1 * *", timeZone: "Asia/Ho_Chi_Minh" },
  async () => {
    const db = getFirestore();
    const now = new Date();
    const { month, monthKey } = monthKeyOf(now);
    const orgs = await db.collection("organizations").where("active", "==", true).get();
    let created = 0;
    let skipped = 0;
    for (const org of orgs.docs) {
      const orgId = org.id;
      const classes = await db
        .collection("classes")
        .where("orgId", "==", orgId)
        .where("active", "==", true)
        .get();
      // F1-03/F1-04: nạp gói active + bảo lưu của org để loại khi sinh phí tháng.
      const [pkgs, holds] = await Promise.all([
        db.collection("packages").where("orgId", "==", orgId).get(),
        db.collection("enrollments").where("orgId", "==", orgId).where("status", "==", "on-hold").get(),
      ]);
      const pkgDocs = pkgs.docs.map((d) => d.data());
      const holdDocs = holds.docs.map((d) => d.data());
      const monthStart = `${monthKey}-01`;
      const monthEnd = `${monthKey}-${String(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()).padStart(2, "0")}`;
      const isPackaged = (studentId: string, classId: string): boolean => {
        const today = now.toISOString().split("T")[0];
        return pkgDocs.some(
          (v) =>
            v.studentId === studentId &&
            (!v.classId || v.classId === classId) &&
            (v.usedSessions ?? 0) < v.totalSessions &&
            today >= v.startDate &&
            today <= v.expiryDate
        );
      };
      const isHeld = (studentId: string, classId: string): boolean =>
        holdDocs.some((v) => {
          return (
            v.studentId === studentId &&
            v.classId === classId &&
            v.from <= monthEnd &&
            (v.to ?? "9999-12-31") >= monthStart
          );
        });
      for (const cls of classes.docs) {
        const c = cls.data() as { name: string; tuitionRate: number; studentIds: string[] };
        for (const studentId of c.studentIds ?? []) {
          if (isPackaged(studentId, cls.id) || isHeld(studentId, cls.id)) {
            skipped++;
            continue;
          }
          const dup = await db
            .collection("invoices")
            .where("orgId", "==", orgId)
            .where("studentId", "==", studentId)
            .where("classId", "==", cls.id)
            .where("monthKey", "==", monthKey)
            .limit(1)
            .get();
          if (!dup.empty) {
            skipped++;
            continue;
          }
          const st = await db.collection("students").doc(studentId).get();
          await db.collection("invoices").add({
            orgId,
            studentId,
            studentName: (st.data()?.name as string) ?? "Học viên",
            classId: cls.id,
            className: c.name,
            month,
            monthKey,
            amount: c.tuitionRate,
            status: "pending",
            createdAt: now.toISOString(),
            serverCreatedAt: FieldValue.serverTimestamp(),
            createdBy: "scheduledMonthlyInvoices",
          });
          created++;
        }
      }
      console.log(`[monthly-invoices] ${monthKey} org=${orgId} created=${created} skipped=${skipped}`);
    }
    console.log(`[monthly-invoices] ${monthKey} DONE created=${created} skipped=${skipped}`);
  }
);
