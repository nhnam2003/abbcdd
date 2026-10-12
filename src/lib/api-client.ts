// Gọi API server kèm Firebase ID token (dùng cho /api/orgs, /api/members).
// Lỗi trả về { error } hiển thị trực tiếp cho user (tiếng Việt từ server).

import { AuthService } from "@/services/auth.service";

export async function apiFetch(path: string, init?: RequestInit): Promise<unknown> {
  const token = await AuthService.getIdToken();
  const res = await fetch(path, {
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
