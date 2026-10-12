// Module identity — CONTAINER (DI thủ công).
// Singletons wire provider + repo + cache. Facade services/auth.service.ts gọi vào đây.

import { FirebaseAuthProvider } from "./infra-auth-provider";
import { FirestoreUserProfileRepository, FirestoreOrgRepository } from "./infra-profile-repo";
import { LocalProfileCache } from "./infra-profile-cache";
import * as UC from "./use-cases";
import type { UserProfile, OrgProfile } from "./domain";

let provider: FirebaseAuthProvider | null = null;
let repo: FirestoreUserProfileRepository | null = null;
let cache: LocalProfileCache | null = null;
let orgRepo: FirestoreOrgRepository | null = null;

function getProvider(): FirebaseAuthProvider {
  if (!provider) provider = new FirebaseAuthProvider();
  return provider;
}

function getRepo(): FirestoreUserProfileRepository {
  if (!repo) repo = new FirestoreUserProfileRepository();
  return repo;
}

function getCache(): LocalProfileCache {
  if (!cache) cache = new LocalProfileCache();
  return cache;
}

function getOrgRepo(): FirestoreOrgRepository {
  if (!orgRepo) orgRepo = new FirestoreOrgRepository();
  return orgRepo;
}

export function identitySignIn(email: string, password: string): Promise<UserProfile> {
  return UC.signIn(getProvider(), getRepo(), getCache(), getOrgRepo(), email, password);
}

export function identitySignInWithGoogle(): Promise<UserProfile> {
  return UC.signInWithGoogle(getProvider(), getRepo(), getCache(), getOrgRepo());
}

export function identitySignUp(email: string, password: string, displayName: string): Promise<UserProfile> {
  return UC.signUp(getProvider(), getRepo(), getCache(), email, password, displayName);
}

export function identityResetPassword(email: string): Promise<void> {
  return UC.resetPassword(getProvider(), email);
}

export function identityChangePassword(newPassword: string): Promise<void> {
  return UC.changePassword(getProvider(), newPassword);
}

export function identitySignOut(): Promise<void> {
  return UC.signOut(getProvider(), getCache());
}

export function identityGetCurrentUser(): UserProfile | null {
  return UC.getCurrentUser(getCache());
}

// Org của người đang login (đọc từ cache profile). M0: mọi repo lọc theo org này.
export function identityGetOrgId(): string | undefined {
  return getCache().read()?.orgId;
}

export function identityGetOrg(orgId: string): Promise<OrgProfile | null> {
  return UC.getOrg(getOrgRepo(), orgId);
}

export function identityUpdateOrg(orgId: string, patch: Partial<Omit<OrgProfile, "id">>): Promise<void> {
  return UC.updateOrg(getOrgRepo(), orgId, patch);
}

export async function identityGetIdToken(): Promise<string | null> {
  return getProvider().getIdToken();
}

export function identitySubscribeAuth(callback: (profile: UserProfile | null) => void): () => void {
  return UC.subscribeAuth(getProvider(), getRepo(), getCache(), callback);
}
