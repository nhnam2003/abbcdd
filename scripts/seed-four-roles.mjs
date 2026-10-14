// Seed 4 tài khoản test full flow bill (admin/GV/HV/PH) + lớp demo + link PH-con.
// Chạy: npm run seed:four  (cần ORG_ID, mặc định org hiện tại của quán)
// - Idempotent: email đã tồn tại → chỉ đảm bảo doc users đúng role/org/link, không đổi password.
// - Password tạm chỉ in ra cho user MỚI — báo user đổi ngay ở /dashboard/profile.
// - Tạo kèm: 1 hồ sơ HV + 1 lớp demo do GV dạy + HV trong lớp + PH liên kết con.

import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

import { randomBytes } from "crypto";
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

function mustEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Thiếu env ${name}. Xem .env.example`);
  return v;
}

const ORG_ID = process.env.ORG_ID || "cnxoK6eqZeIPXK0tiZLX";
const now = () => new Date().toISOString();

if (getApps().length === 0) {
  initializeApp({
    credential: cert({
      projectId: mustEnv("FIREBASE_PROJECT_ID"),
      clientEmail: mustEnv("FIREBASE_CLIENT_EMAIL"),
      privateKey: mustEnv("FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n"),
    }),
  });
}
const auth = getAuth();
const db = getFirestore();

const seeds = [
  { email: "admin.test@maycenter.local", role: "admin", displayName: "Quản Trị Demo" },
  { email: "teacher.test@maycenter.local", role: "teacher", displayName: "Thầy Demo Guitar" },
  { email: "student.test@maycenter.local", role: "student", displayName: "HV Demo" },
  { email: "parent.test@maycenter.local", role: "parent", displayName: "PH Demo" },
];

function tempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(10);
  let s = "";
  for (let i = 0; i < 10; i++) s += chars[bytes[i] % chars.length];
  return s;
}

async function ensureUser(s) {
  let uid;
  let password = null;
  try {
    uid = (await auth.getUserByEmail(s.email)).uid;
    console.log(`[skip] auth ${s.email} đã tồn tại — không đổi password`);
  } catch (e) {
    if (e.code !== "auth/user-not-found") throw e;
    password = tempPassword();
    uid = (await auth.createUser({ email: s.email, password, displayName: s.displayName })).uid;
    console.log(`[create] auth ${s.email} (uid=${uid}) password-tam=${password}  <-- đổi ngay sau login`);
  }
  const ref = db.collection("users").doc(uid);
  const snap = await ref.get();
  const base = { email: s.email, displayName: s.displayName, role: s.role, orgId: ORG_ID };
  if (!snap.exists) {
    await ref.set({ ...base, createdAt: now(), serverCreatedAt: FieldValue.serverTimestamp() });
    console.log(`[create] users/${uid} role=${s.role} org=${ORG_ID}`);
  } else {
    await ref.set(base, { merge: true });
    console.log(`[ensure] users/${uid} role=${s.role} org=${ORG_ID}`);
  }
  return { uid, password };
}

async function main() {
  const org = await db.collection("organizations").doc(ORG_ID).get();
  if (!org.exists) throw new Error(`Org ${ORG_ID} không tồn tại.`);
  console.log(`[org] ${(org.data().name || ORG_ID)} (${ORG_ID})`);

  const ids = {};
  for (const s of seeds) {
    const r = await ensureUser(s);
    ids[s.role] = { ...r, email: s.email };
  }

  // 1 hồ sơ HV demo (SĐT riêng, tránh trùng).
  let studentId;
  const existedStudent = await db
    .collection("students")
    .where("orgId", "==", ORG_ID)
    .where("phoneNumber", "==", "0900000001")
    .limit(1)
    .get();
  if (!existedStudent.empty) {
    studentId = existedStudent.docs[0].id;
    console.log(`[skip] students/${studentId} đã có`);
  } else {
    const ref = await db.collection("students").add({
      orgId: ORG_ID,
      name: "Học Viên Demo",
      parentName: "PH Demo",
      phoneNumber: "0900000001",
      email: "",
      guitarLevel: "Cơ bản (Đệm hát)",
      joinDate: now().slice(0, 10),
      createdAt: now(),
      updatedAt: now(),
    });
    studentId = ref.id;
    console.log(`[create] students/${studentId} (HV Demo)`);
  }

  // Link HV user + PH user tới hồ sơ.
  await db.collection("users").doc(ids.student.uid).set({ linkedStudentIds: [studentId] }, { merge: true });
  await db.collection("users").doc(ids.parent.uid).set({ linkedStudentIds: [studentId] }, { merge: true });
  console.log(`[link] student+parent -> ${studentId}`);

  // Hồ sơ GV demo.
  const tSnap = await db.collection("teachers").where("orgId", "==", ORG_ID).where("userId", "==", ids.teacher.uid).limit(1).get();
  if (tSnap.empty) {
    await db.collection("teachers").add({
      orgId: ORG_ID,
      userId: ids.teacher.uid,
      name: "Thầy Demo Guitar",
      phone: "0900000002",
      email: "teacher.test@maycenter.local",
      specialties: ["Đệm hát"],
      contract: { type: "parttime", from: now().slice(0, 10), to: "", hourlyRate: 200000 },
      availability: [{ dayOfWeek: "Thứ 2", from: "18:00", to: "21:00" }],
      active: true,
      createdAt: now(),
      updatedAt: now(),
    });
    console.log(`[create] teachers/ (userId=${ids.teacher.uid})`);
  } else {
    console.log(`[skip] teachers/${tSnap.docs[0].id} đã có`);
  }

  // 1 lớp demo do GV dạy, HV đã trong lớp.
  const cSnap = await db
    .collection("classes")
    .where("orgId", "==", ORG_ID)
    .where("name", "==", "Lớp Demo Guitar")
    .limit(1)
    .get();
  if (cSnap.empty) {
    const ref = await db.collection("classes").add({
      orgId: ORG_ID,
      name: "Lớp Demo Guitar",
      teacherId: ids.teacher.uid,
      teacherName: "Thầy Demo Guitar",
      studentIds: [studentId],
      maxStudents: 12,
      schedule: { dayOfWeek: "Thứ 2", time: "18:00 - 19:30" },
      tuitionRate: 800000,
      active: true,
      createdAt: now(),
      updatedAt: now(),
    });
    console.log(`[create] classes/${ref.id} (Lớp Demo Guitar)`);
  } else {
    const d = cSnap.docs[0];
    const idsNow = d.data().studentIds || [];
    if (!idsNow.includes(studentId)) {
      await d.ref.update({ studentIds: [...idsNow, studentId], teacherId: ids.teacher.uid });
    }
    console.log(`[skip] classes/${d.id} đã có`);
  }

  console.log("[seed:four] DONE. User mới PHẢI đổi mật khẩu ở /dashboard/profile sau lần login đầu.");
}

main().catch((e) => {
  console.error("[seed:four] FAILED:", e.message);
  process.exit(1);
});
