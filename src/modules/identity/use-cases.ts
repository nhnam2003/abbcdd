// Module identity — USE-CASES (nghiệp vụ, nhận ports qua tham số = DI thủ công).
// Không import firebase ở đây. Lỗi giữ nguyên .code để presentation map tiếng Việt.

import type {
  IAuthProvider,
  IUserProfileRepository,
  IProfileCache,
  IOrgRepository,
  AuthUserLike,
} from "./ports";
import type { UserProfile, OrgProfile } from "./domain";
import { PermissionError } from "@/shared/kernel/result";

async function requireActiveOrg(
  orgRepo: IOrgRepository,
  provider: IAuthProvider,
  profile: UserProfile
): Promise<void> {
  // M0-03: org bị tắt → toàn org không login được.
  if (profile.role === "superadmin") return;
  if (!profile.orgId) {
    await provider.signOut().catch(() => {});
    throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
  }
  const org = await orgRepo.getOrg(profile.orgId).catch(() => null);
  if (!org || org.active === false) {
    await provider.signOut().catch(() => {});
    throw new PermissionError("Tổ chức đã bị khóa. Liên hệ quản trị viên.");
  }
}

export async function getOrg(
  orgRepo: IOrgRepository,
  orgId: string
): Promise<OrgProfile | null> {
  return orgRepo.getOrg(orgId);
}

export async function updateOrg(
  orgRepo: IOrgRepository,
  orgId: string,
  patch: Partial<Omit<OrgProfile, "id">>
): Promise<void> {
  if (!patch.name?.trim() && patch.name !== undefined) {
    throw new Error("Vui lòng nhập tên tổ chức.");
  }
  return orgRepo.updateOrg(orgId, patch);
}

export async function signIn(
  provider: IAuthProvider,
  repo: IUserProfileRepository,
  cache: IProfileCache,
  orgRepo: IOrgRepository,
  email: string,
  password: string
): Promise<UserProfile> {
  const authUser = await provider.signInWithEmail(email.trim(), password);
  const profile = await repo.fetchOrCreate(authUser);
  await requireActiveOrg(orgRepo, provider, profile);
  cache.write(profile);
  return profile;
}

export async function signInWithGoogle(
  provider: IAuthProvider,
  repo: IUserProfileRepository,
  cache: IProfileCache,
  orgRepo: IOrgRepository
): Promise<UserProfile> {
  const authUser = await provider.signInWithGooglePopup();
  const profile = await repo.fetchOrCreate(authUser);
  await requireActiveOrg(orgRepo, provider, profile);
  cache.write(profile);
  return profile;
}

export async function signUp(
  provider: IAuthProvider,
  repo: IUserProfileRepository,
  cache: IProfileCache,
  email: string,
  password: string,
  displayName: string
): Promise<UserProfile> {
  const authUser = await provider.signUpWithEmail(email.trim(), password);
  await repo.createStudentProfile(
    authUser.uid,
    authUser.email,
    displayName.trim() || authUser.email?.split("@")[0] || "Học viên mới"
  );
  // Đọc lại để chắc chắn role/createdAt đúng doc vừa tạo.
  const profile = await repo.fetchOrCreate(authUser);
  cache.write(profile);
  return profile;
}

export async function resetPassword(
  provider: IAuthProvider,
  email: string
): Promise<void> {
  await provider.sendPasswordReset(email.trim());
}

export async function changePassword(
  provider: IAuthProvider,
  newPassword: string
): Promise<void> {
  if (!provider.hasCurrentUser()) {
    const e = new Error("Chưa đăng nhập.");
    (e as { code?: string }).code = "auth/user-not-found";
    throw e;
  }
  await provider.updatePasswordForCurrentUser(newPassword);
}

export async function signOut(
  provider: IAuthProvider,
  cache: IProfileCache
): Promise<void> {
  await provider.signOut();
  cache.write(null);
  // Xóa session mock cũ nếu còn sót (migration P3-02).
  if (typeof window !== "undefined") localStorage.removeItem("may_guitar_session");
}

export function getCurrentUser(cache: IProfileCache): UserProfile | null {
  return cache.read();
}

export function subscribeAuth(
  provider: IAuthProvider,
  repo: IUserProfileRepository,
  cache: IProfileCache,
  callback: (profile: UserProfile | null) => void
): () => void {
  // Phát cache ngay để UI không trắng, sau đó sync với Firebase.
  callback(cache.read());
  const unsubAuth = provider.subscribeAuthUser(async (authUser: AuthUserLike | null) => {
    if (!authUser) {
      cache.write(null);
      callback(null);
      return;
    }
    try {
      const profile = await repo.fetchOrCreate(authUser);
      cache.write(profile);
      callback(profile);
    } catch {
      // Offline: giữ cache cũ để vẫn xem được (P3-05).
      callback(cache.read());
    }
  });
  const unsubCache = cache.subscribe(() => callback(cache.read()));
  return () => {
    unsubAuth();
    unsubCache();
  };
}
