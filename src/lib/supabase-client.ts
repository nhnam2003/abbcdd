// Supabase client singleton — chỉ dùng cho Storage ảnh.
// Backend chính vẫn là Firebase (Auth + Firestore). Supabase KHÔNG làm auth/db,
// chỉ làm kho ảnh vì Firebase Storage free không bật được.
// Env cần (client): NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
// (fallback đọc SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY cho tương thích .env cũ).

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export function getSupabaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_URL ??
    process.env.SUPABASE_URL ??
    ""
  );
}

function getAnonKey(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    ""
  );
}

export function isSupabaseConfigured(): boolean {
  const url = getSupabaseUrl();
  const key = getAnonKey();
  return Boolean(url && key && url.startsWith("https://"));
}

export function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === "undefined") return null;
  if (!isSupabaseConfigured()) {
    if (process.env.NODE_ENV === "development") {
      console.warn(
        "[supabase] Chưa cấu hình NEXT_PUBLIC_SUPABASE_URL / KEY. Upload ảnh sẽ báo lỗi rõ thay vì im lặng."
      );
    }
    return null;
  }
  if (!client) {
    client = createClient(getSupabaseUrl(), getAnonKey());
  }
  return client;
}
