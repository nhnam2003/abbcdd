// Module identity — Supabase Auth adapter (infrastructure).
// Nơi duy nhất được import "@supabase/supabase-js" cho auth.

import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase-client";
import type { AuthUserLike, IAuthProvider } from "./ports";
import type { User } from "@supabase/supabase-js";

let lastUser: AuthUserLike | null = null;

function ensureConfigured() {
  if (!isSupabaseConfigured() || !getSupabaseClient()) {
    const error = new Error(
      "Chưa cấu hình Supabase. Copy .env.example thành .env.local và điền NEXT_PUBLIC_SUPABASE_URL/KEY."
    );
    (error as { code?: string }).code = "app/supabase-not-configured";
    throw error;
  }
  return getSupabaseClient()!;
}

function toLike(u: User): AuthUserLike {
  return {
    uid: u.id,
    email: u.email ?? null,
    displayName: (u.user_metadata?.display_name as string | undefined) ?? null,
  };
}

export class SupabaseAuthProvider implements IAuthProvider {
  private async waitForSession(popup: Window | null): Promise<AuthUserLike> {
    const sb = ensureConfigured();
    const { data } = await sb.auth.getSession();
    if (data.session?.user) return toLike(data.session.user);
    return new Promise<AuthUserLike>((resolve, reject) => {
      let settled = false;
      let poll: ReturnType<typeof setInterval> | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let subscription: { unsubscribe: () => void } | null = null;

      const cleanup = () => {
        if (poll) clearInterval(poll);
        if (timer) clearTimeout(timer);
        subscription?.unsubscribe();
      };
      const fail = (message: string) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(message));
      };
      const finish = (user: AuthUserLike) => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          popup?.close();
        } catch {}
        resolve(user);
      };

      poll = setInterval(() => {
        if (popup?.closed) {
          fail("Bạn đã đóng cửa sổ Google. Hãy thử lại.");
          return;
        }
        void sb.auth.getSession().then(({ data: s }) => {
          if (s.session?.user) finish(toLike(s.session.user));
        });
      }, 700);
      timer = setTimeout(() => fail("Hết thời gian chờ đăng nhập Google."), 120_000);
      const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
        if (session?.user) finish(toLike(session.user));
      });
      subscription = sub.subscription;
    });
  }

  async signInWithEmail(email: string, password: string): Promise<AuthUserLike> {
    const sb = ensureConfigured();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error || !data.user) throw error ?? new Error("Đăng nhập thất bại.");
    lastUser = toLike(data.user);
    return lastUser;
  }

  async signInWithGooglePopup(): Promise<AuthUserLike> {
    const sb = ensureConfigured();
    const { data, error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: {
        skipBrowserRedirect: true,
        redirectTo: `${window.location.origin}/login`,
      },
    });
    if (error || !data.url) throw error ?? new Error("Không mở được đăng nhập Google.");
    const popup = window.open(data.url, "supabase-google", "width=520,height=640");
    if (!popup) {
      window.location.href = data.url;
      return new Promise<AuthUserLike>(() => {});
    }
    const user = await this.waitForSession(popup);
    lastUser = user;
    return user;
  }

  async signUpWithEmail(email: string, password: string): Promise<AuthUserLike> {
    const sb = ensureConfigured();
    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: { data: { display_name: email.split("@")[0] } },
    });
    if (error || !data.user) throw error ?? new Error("Đăng ký thất bại.");
    lastUser = toLike(data.user);
    return lastUser;
  }

  async sendPasswordReset(email: string): Promise<void> {
    const sb = ensureConfigured();
    const { error } = await sb.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });
    if (error) throw error;
  }

  async updatePasswordForCurrentUser(newPassword: string): Promise<void> {
    const sb = ensureConfigured();
    const { error } = await sb.auth.updateUser({ password: newPassword });
    if (error) throw error;
  }

  hasCurrentUser(): boolean {
    return lastUser != null;
  }

  async getIdToken(): Promise<string | null> {
    const sb = getSupabaseClient();
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data.session?.access_token ?? null;
  }

  async signOut(): Promise<void> {
    const sb = getSupabaseClient();
    lastUser = null;
    if (sb) await sb.auth.signOut();
  }

  subscribeAuthUser(cb: (u: AuthUserLike | null) => void): () => void {
    const sb = getSupabaseClient();
    if (!sb) return () => {};
    void sb.auth.getSession().then(({ data }) => {
      lastUser = data.session?.user ? toLike(data.session.user) : null;
      cb(lastUser);
    });
    const { data } = sb.auth.onAuthStateChange((_event, session) => {
      lastUser = session?.user ? toLike(session.user) : null;
      cb(lastUser);
    });
    return () => data.subscription.unsubscribe();
  }
}
