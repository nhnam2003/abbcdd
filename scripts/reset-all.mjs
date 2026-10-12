// Xóa TRẮNG toàn bộ data + user để bắt đầu đa org sạch (M0).
// NGUY HIỂM: chỉ chạy khi chắc chắn. Cần cờ --yes.
// Tạo lại đúng 1 superadmin (email qua env SUPERADMIN_EMAIL hoặc mặc định,
// password tạm in 1 lần — login xong đổi ngay ở /dashboard/profile).
// Chạy: SUPERADMIN_EMAIL=root@vidu.com npm run reset:all -- --yes

import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

import { randomBytes } from "crypto";
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

function mustEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Thiếu env ${name}. Xem .env.example`);
  return v;
}

if (!process.argv.includes("--yes")) {
  console.error("Từ chối: thêm cờ --yes nếu chắc chắn muốn XÓA TRẮNG db.");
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
const auth = getAuth();

async function wipeCollection(name) {
  let total = 0;
  for (;;) {
    const snap = await db.collection(name).limit(400).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    total += snap.size;
  }
  console.log(`[wiped] ${name}: ${total} docs`);
}

async function main() {
  for (const c of ["students", "classes", "invoices", "attendance_sheets", "organizations", "users"]) {
    await wipeCollection(c);
  }
  let uids = [];
  let page = await auth.listUsers(1000);
  uids.push(...page.users.map((u) => u.uid));
  while (page.pageToken) {
    page = await auth.listUsers(1000, page.pageToken);
    uids.push(...page.users.map((u) => u.uid));
  }
  await auth.deleteUsers(uids);
  console.log(`[wiped] auth users: ${uids.length}`);

  const email = process.env.SUPERADMIN_EMAIL || "root@platform.local";
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(14);
  let pw = "";
  for (let i = 0; i < 14; i++) pw += chars[bytes[i] % chars.length];
  const created = await auth.createUser({ email, password: pw, displayName: "Quản trị tổng" });
  await db.collection("users").doc(created.uid).set({
    email,
    displayName: "Quản trị tổng",
    role: "superadmin",
    createdAt: new Date().toISOString(),
  });
  console.log(`[create] superadmin ${email} password-tam=${pw}  <-- login /superadmin rồi đổi ngay`);
  console.log("[reset:all] DONE: db trắng, chỉ còn 1 superadmin.");
}

main().catch((e) => {
  console.error("[reset:all] FAILED:", e.message);
  process.exit(1);
});
