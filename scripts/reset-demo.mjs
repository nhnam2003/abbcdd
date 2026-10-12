// Reset data demo của 1 org rồi seed lại (P2-02). Không đụng users/organizations.
// Chạy: npm run reset:demo -- --yes --org org-may-guitar
// Idempotent theo cùng key chống trùng như migrate.

import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

function mustEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Thiếu env ${name}. Xem .env.example`);
  return v;
}

const args = process.argv.slice(2);
if (!args.includes("--yes")) {
  console.error("Từ chối: thêm cờ --yes nếu chắc chắn.");
  process.exit(2);
}
const orgIdx = args.indexOf("--org");
const ORG_ID = orgIdx >= 0 ? args[orgIdx + 1] : null;
if (!ORG_ID) {
  console.error("Thiếu --org <orgId>.");
  process.exit(2);
}

if (getApps().length === 0) {
  initializeApp({
    credential: cert({
      projectId: mustEnv("FIREBASE_PROJECT_ID"),
      clientEmail: mustEnv("FIREBASE_CLIENT_EMAIL"),
      privateKey: mustEnv("FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n"),
    }),
  });
}
const db = getFirestore();
const now = new Date().toISOString();
const toMonthKey = (m) => {
  const x = m.match(/^(\d{1,2})\/(\d{4})$/);
  return `${x[2]}-${x[1].padStart(2, "0")}`;
};

async function wipeOrg(collection, orgId) {
  let total = 0;
  for (;;) {
    const snap = await db.collection(collection).where("orgId", "==", orgId).limit(400).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    total += snap.size;
  }
  console.log(`[wiped] ${collection}: ${total} docs (org=${orgId})`);
}

const students = [
  ["Nguyễn Minh Đức", "Nguyễn Văn Hải", "0912345678", "Cơ bản (Đệm hát)", "2026-01-10", "minhduc@gmail.com"],
  ["Trần Bảo Nam", "Phan Thị Thu", "0987654321", "Cơ bản (Đệm hát)", "2026-02-15", "baonam@gmail.com"],
  ["Lê Minh Tuấn", "Lê Văn Tùng", "0905123456", "Cổ điển (Classic)", "2025-11-20", "tuanguitar@gmail.com"],
  ["Phạm Thùy Chi", "Phạm Minh Hoàng", "0934888999", "Nâng cao (Fingerstyle)", "2025-08-05", "thuychi@gmail.com"],
  ["Hoàng Khánh An", "Hoàng Quốc Việt", "0945678123", "Nâng cao (Fingerstyle)", "2026-03-01", "khanhan@gmail.com"],
  ["Võ Thị Hồng Nhung", "Võ Đình Khoa", "0968111222", "Cổ điển (Classic)", "2026-04-12", "hongnhung@gmail.com"],
  ["Đặng Quốc Bảo", "Đặng Văn Thịnh", "0977555333", "Cơ bản (Đệm hát)", "2026-05-06", "quocbao@gmail.com"],
];

async function main() {
  const org = await db.collection("organizations").doc(ORG_ID).get();
  if (!org.exists) {
    console.error(`Org ${ORG_ID} không tồn tại.`);
    process.exit(1);
  }
  for (const c of ["attendance_sheets", "invoices", "classes", "students"]) {
    await wipeOrg(c, ORG_ID);
  }
  const phoneToId = {};
  for (const [name, parentName, phoneNumber, guitarLevel, joinDate, email] of students) {
    const ref = await db.collection("students").add({
      orgId: ORG_ID, name, parentName, phoneNumber, guitarLevel, joinDate, email,
      createdAt: now, updatedAt: now, serverCreatedAt: FieldValue.serverTimestamp(),
    });
    phoneToId[phoneNumber] = ref.id;
  }
  const classes = [
    ["Lớp Guitar Đệm Hát Cơ Bản A1", ["0912345678", "0987654321"], { dayOfWeek: "Thứ 2", time: "18:00 - 19:30" }, 800000, true, 12],
    ["Lớp Guitar Cổ Điển Classic B2", ["0905123456"], { dayOfWeek: "Thứ 4", time: "19:30 - 21:00" }, 1200000, true, 10],
    ["Lớp Guitar Fingerstyle Nâng Cao C1", ["0934888999", "0945678123"], { dayOfWeek: "Thứ 7", time: "15:00 - 16:30" }, 1500000, true, 8],
  ];
  const classIds = [];
  for (const [name, phones, schedule, tuitionRate, active, maxStudents] of classes) {
    const ref = await db.collection("classes").add({
      orgId: ORG_ID, name, teacherId: "", teacherName: "Chưa xếp",
      studentIds: phones.map((p) => phoneToId[p]), maxStudents, schedule,
      tuitionRate, active, createdAt: now, updatedAt: now,
      serverCreatedAt: FieldValue.serverTimestamp(),
    });
    classIds.push([ref.id, name, tuitionRate]);
  }
  const month = `${new Date().getMonth() + 1}/${new Date().getFullYear()}`;
  for (const [classId, className, tuitionRate] of classIds) {
    const cls = (await db.collection("classes").doc(classId).get()).data();
    for (const sid of cls.studentIds) {
      const st = (await db.collection("students").doc(sid).get()).data();
      await db.collection("invoices").add({
        orgId: ORG_ID, studentId: sid, studentName: st.name, classId, className,
        month, monthKey: toMonthKey(month), amount: tuitionRate, status: "pending",
        createdAt: now, serverCreatedAt: FieldValue.serverTimestamp(),
      });
    }
  }
  console.log(`[reset:demo] DONE: org=${ORG_ID} (7 HV, 3 lớp, hóa đơn tháng ${month})`);
}

main().catch((e) => {
  console.error("[reset:demo] FAILED:", e.message);
  process.exit(1);
});
