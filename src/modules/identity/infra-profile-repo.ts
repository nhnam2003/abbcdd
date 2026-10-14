// Module identity — Firestore users/{uid} adapter (infrastructure).
// Nơi duy nhất trong module identity được import "firebase/firestore".

import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase-client";
import { normalizeRole, type UserProfile, type OrgProfile } from "./domain";
import type { IUserProfileRepository, FirebaseUserLike, IOrgRepository } from "./ports";

export class FirestoreUserProfileRepository implements IUserProfileRepository {
  async fetchOrCreate(fbUser: FirebaseUserLike): Promise<UserProfile> {
    const db = getFirebaseDb();
    if (!db) {
      return { uid: fbUser.uid, email: fbUser.email, displayName: fbUser.displayName, role: "student" };
    }
    const ref = doc(db, "users", fbUser.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      return {
        uid: fbUser.uid,
        email: (data.email as string) ?? fbUser.email,
        displayName: (data.displayName as string) ?? fbUser.displayName,
        role: normalizeRole(data.role),
        orgId: data.orgId as string | undefined,
        linkedStudentIds: data.linkedStudentIds as string[] | undefined,
        canSelfPay: (data.canSelfPay as boolean) ?? false,
        phoneNumber: data.phoneNumber as string | undefined,
        createdAt: data.createdAt as string | undefined,
      };
    }
    // M0: không tự tạo hồ sơ (tài khoản do cấp phát). Thiếu doc → profile không org,
    // UI chặn lại "liên hệ quản trị viên".
    return {
      uid: fbUser.uid,
      email: fbUser.email,
      displayName: fbUser.displayName,
      role: "student",
      orgId: undefined,
    };
  }

  async createStudentProfile(uid: string, email: string | null, displayName: string): Promise<void> {
    const db = getFirebaseDb();
    if (!db) return;
    await setDoc(doc(db, "users", uid), {
      email,
      displayName,
      role: "student",
      createdAt: new Date().toISOString(),
      serverCreatedAt: serverTimestamp(),
    });
  }
}

export class FirestoreOrgRepository implements IOrgRepository {
  async getOrg(orgId: string): Promise<OrgProfile | null> {
    const db = getFirebaseDb();
    if (!db) return null;
    const snap = await getDoc(doc(db, "organizations", orgId));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      id: snap.id,
      name: (data.name as string) ?? "Tổ chức",
      active: (data.active as boolean) ?? true,
      setupCompleted: (data.setupCompleted as boolean) ?? true,
      logoUrl: data.logoUrl as string | undefined,
      bannerUrl: data.bannerUrl as string | undefined,
      address: data.address as string | undefined,
      phone: data.phone as string | undefined,
      plan: data.plan as string | undefined,
      ownerUid: data.ownerUid as string | undefined,
      bankBin: data.bankBin as string | undefined,
      accountNumber: data.accountNumber as string | undefined,
      accountName: data.accountName as string | undefined,
      createdAt: data.createdAt as string | undefined,
    };
  }

  async updateOrg(orgId: string, patch: Partial<Omit<OrgProfile, "id">>): Promise<void> {
    const db = getFirebaseDb();
    if (!db) throw new Error("Chưa cấu hình Firebase.");
    await updateDoc(doc(db, "organizations", orgId), { ...patch });
  }
}
