// Quét rác quan hệ (task-P1-08). Chạy: npm run check:orphans
// - Invoice có studentId/classId không tồn tại
// - Sheet điểm danh có classId không tồn tại
// - Lớp chứa studentId không tồn tại
// Có rác → exit 1. Sạch → exit 0.

import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

function mustEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Thiếu env ${name}. Xem .env.example`);
  return v;
}

const projectId = mustEnv("FIREBASE_PROJECT_ID");
const clientEmail = mustEnv("FIREBASE_CLIENT_EMAIL");
const privateKey = mustEnv("FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n");

if (getApps().length === 0) {
  initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
}
const db = getFirestore();

async function main() {
  const [students, classes, invoices, sheets] = await Promise.all([
    db.collection("students").get(),
    db.collection("classes").get(),
    db.collection("invoices").get(),
    db.collection("attendance_sheets").get(),
  ]);
  const studentIds = new Set(students.docs.map((d) => d.id));
  const classIds = new Set(classes.docs.map((d) => d.id));

  let orphans = 0;
  for (const d of invoices.docs) {
    const v = d.data();
    if (!studentIds.has(v.studentId)) {
      console.log(`[orphan] invoice ${d.id} studentId=${v.studentId} không tồn tại`);
      orphans++;
    }
    if (!classIds.has(v.classId)) {
      console.log(`[orphan] invoice ${d.id} classId=${v.classId} không tồn tại`);
      orphans++;
    }
  }
  for (const d of sheets.docs) {
    const v = d.data();
    if (!classIds.has(v.classId)) {
      console.log(`[orphan] sheet ${d.id} classId=${v.classId} không tồn tại`);
      orphans++;
    }
  }
  for (const d of classes.docs) {
    const v = d.data();
    for (const sid of v.studentIds ?? []) {
      if (!studentIds.has(sid)) {
        console.log(`[orphan] class ${d.id} chứa studentId=${sid} không tồn tại`);
        orphans++;
      }
    }
  }
  if (orphans > 0) {
    console.log(`[check:orphans] FAIL: ${orphans} rác`);
    process.exit(1);
  }
  console.log("[check:orphans] OK: 0 rác");
}

main().catch((e) => {
  console.error("[check:orphans] FAILED:", e.message);
  process.exit(1);
});
