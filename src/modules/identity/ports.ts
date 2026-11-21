// Module identity — PORTS (interfaces, application phụ thuộc vào đây).
// AuthUserLike tách riêng để domain/use-case không import Supabase.

import type { UserProfile, OrgProfile } from "./domain";

export interface AuthUserLike {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface IAuthProvider {
  signInWithEmail(email: string, password: string): Promise<AuthUserLike>;
  signInWithGooglePopup(): Promise<AuthUserLike>;
  signUpWithEmail(email: string, password: string): Promise<AuthUserLike>;
  sendPasswordReset(email: string): Promise<void>;
  updatePasswordForCurrentUser(newPassword: string): Promise<void>;
  hasCurrentUser(): boolean;
  getIdToken(): Promise<string | null>;
  signOut(): Promise<void>;
  subscribeAuthUser(cb: (u: AuthUserLike | null) => void): () => void;
}

export interface IUserProfileRepository {
  fetchOrCreate(user: AuthUserLike): Promise<UserProfile>;
  createStudentProfile(uid: string, email: string | null, displayName: string): Promise<void>;
}

export interface IProfileCache {
  read(): UserProfile | null;
  write(profile: UserProfile | null): void;
  subscribe(cb: () => void): () => void;
}

export interface IOrgRepository {
  getOrg(orgId: string): Promise<OrgProfile | null>;
  updateOrg(orgId: string, patch: Partial<Omit<OrgProfile, "id">>): Promise<void>;
}
