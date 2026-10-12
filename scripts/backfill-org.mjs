// Backfill M0: gom toàn bộ data hiện tại về org May Guitar (M0-03).
// Chạy 1 lần TRƯỚC khi deploy rules org-scoped (M0-02). Idempotent, chạy lại an toàn.
// - Tạo organizations/org-may-guitar (nếu chưa có, setupCompleted=true vì quán đã chạy)
// - admin@mayguitar.com -> owner; 4 user còn lại giữ role; tất cả + orgId
// - students/classes/invoices/attendance_sheets thiếu orgId -> gán
// Chạy: npm run backfill:org

import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

function mustEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Thiếu env ${name}. Xem .env.example`);
  return v;
}

const ORG_ID = "org-may-guitar";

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

async function backfillCollection(name) {
  const snap = await db.collection(name).get();
  let fixed = 0;
  const batch = db.batch();
  for (const d of snap.docs) {
    if (d.data().orgId === undefined) {
      batch.update(d.ref, { orgId: ORG_ID });
      fixed++;
    }
  }
  if (fixed > 0) await batch.commit();
  return { total: snap.size, fixed };
}

async function main() {
  // 1. Org May Guitar.
  const orgRef = db.collection("organizations").doc(ORG_ID);
  const orgSnap = await orgRef.get();
  let ownerUid = orgSnap.exists ? orgSnap.data().ownerUid : null;
  if (!orgSnap.exists) {
    const admin = await auth.getUserByEmail("admin@mayguitar.com");
    ownerUid = admin.uid;
    await orgRef.set({
      name: "May Center Guitar",
      active: true,
      setupCompleted: true,
      plan: "basic",
      ownerUid,
      createdAt: new Date().toISOString(),
      serverCreatedAt: FieldValue.serverTimestamp(),
    });
    console.log(`[create] organizations/${ORG_ID} owner=${ownerUid}`);
  } else {
    console.log(`[skip] organizations/${ORG_ID} đã có`);
  }

  // 2. Users: admin -> owner, còn lại giữ role, tất cả + orgId.
  const users = await db.collection("users").get();
  for (const d of users.docs) {
    const v = d.data();
    const patch = {};
    if (v.orgId === undefined) patch.orgId = ORG_ID;
    if (v.email === "admin@mayguitar.com" && v.role !== "owner") patch.role = "owner";
    if (Object.keys(patch).length > 0) {
      await d.ref.update(patch);
      console.log(`[update] users/${d.id}`, JSON.stringify(patch));
    } else {
      console.log(`[skip] users/${d.id} đã có orgId`);
    }
  }

  // 3. Collections nghiệp vụ.
  for (const c of ["students", "classes", "invoices", "attendance_sheets"]) {
    const { total, fixed } = await backfillCollection(c);
    console.log(`[${fixed > 0 ? "update" : "skip"}] ${c}: total=${total} fixed=${fixed}`);
  }

  // 4. Verify: quét doc thiếu orgId.
  let missing = 0;
  for (const c of ["users", "students", "classes", "invoices", "attendance_sheets"]) {
    const snap = await db.collection(c).get();
    for (const d of snap.docs) {
      if (d.data().orgId === undefined) {
        console.log(`[MISSING] ${c}/${d.id}`);
        missing++;
      }
    }
  }
  if (missing > 0) {
    console.log(`[backfill] FAIL: còn ${missing} doc thiếu orgId`);
    process.exit(1);
  }
  console.log("[backfill] DONE: 0 doc thiếu orgId. Giờ deploy rules M0-02 được.");
}

main().catch((e) => {
  console.error("[backfill] FAILED:", e.message);
  process.exit(1);
});
