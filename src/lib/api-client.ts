// Gọi NestJS API kèm Firebase ID token.
// Base URL lấy từ NEXT_PUBLIC_API_BASE_URL (mặc định http://localhost:4000/v1).
// Lỗi trả về { error } hiển thị trực tiếp cho user (tiếng Việt từ server).

import { AuthService } from "@/services/auth.service";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/v1"
).replace(/\/+$/, "");

export function apiUrl(path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return `${API_BASE}${path.startsWith("/") ? "" : "/"}${path}`;
}

export async function apiFetch(path: string, init?: RequestInit): Promise<unknown> {
  const token = await AuthService.getIdToken();
  const res = await fetch(apiUrl(path), {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) {
    throw new Error(data?.error || `Lỗi ${res.status}. Thử lại.`);
  }
  return data;
}
