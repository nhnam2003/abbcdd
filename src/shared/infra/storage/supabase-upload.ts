// Storage ảnh qua Supabase (P3-06 bản Supabase).
// Lý do: Firebase Storage gói free không bật được (cần billing/Get Started),
// nên ảnh (avatar HV, logo/banner org) chuyển sang Supabase Storage.
// Firestore + Auth vẫn giữ Firebase — file này chỉ trả về public URL string
// để lưu vào Firestore field avatarUrl/logoUrl/bannerUrl như cũ.
//
// Buckets (tạo 1 lần trong Supabase Dashboard > Storage — xem scripts/supabase-storage-setup.sql):
//   - avatars        (public, cho <img> hiển thị trực tiếp)
//   - org-assets     (public, logo/banner theo org)
//   - payment-proofs (public, biên lai CK HV nộp — ai có link mới xem được)
// Path:
//   - avatars/{studentId}.jpg
//   - org-assets/{orgId}/logo.jpg , org-assets/{orgId}/banner.jpg
//   - payment-proofs/{invoiceId}/{timestamp}.jpg (giữ nhiều bản để đối chiếu)

import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase-client";

const AVATAR_BUCKET = "avatars";
const ORG_BUCKET = "org-assets";
const PROOF_BUCKET = "payment-proofs";
const MAX_BYTES = 2 * 1024 * 1024;
const TARGET_MAX_DIM = 512;

async function resizeImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, TARGET_MAX_DIM / Math.max(bitmap.width, bitmap.height));
  if (scale >= 1 && file.size <= MAX_BYTES) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/jpeg", 0.82)
  );
  return blob ?? file;
}

function assertImage(file: File): void {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Chỉ nhận ảnh JPG/PNG/WebP.");
  }
  if (file.size > 5 * 1024 * 1024) throw new Error("Ảnh quá lớn (tối đa 5MB).");
}

function requireClient() {
  const sb = getSupabaseClient();
  if (!sb || !isSupabaseConfigured()) {
    throw new Error(
      "Chưa cấu hình Supabase Storage (thiếu NEXT_PUBLIC_SUPABASE_URL/KEY trong .env.local). Thêm key rồi restart dev server."
    );
  }
  return sb;
}

function publicUrlOf(bucket: string, path: string): string {
  const sb = requireClient();
  const { data } = sb.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

export async function uploadStudentAvatar(studentId: string, file: File): Promise<string> {
  const sb = requireClient();
  assertImage(file);
  const blob = await resizeImage(file);
  const path = `${studentId}.jpg`;
  const { error } = await sb.storage
    .from(AVATAR_BUCKET)
    .upload(path, blob, { contentType: "image/jpeg", upsert: true });
  if (error) {
    if (/bucket|not found|row-level/i.test(error.message)) {
      throw new Error(
        `Bucket "${AVATAR_BUCKET}" chưa có trên Supabase. Vào Supabase Dashboard > Storage > tạo bucket public tên "${AVATAR_BUCKET}" rồi thử lại.`
      );
    }
    throw new Error(`Upload avatar thất bại: ${error.message}`);
  }
  return publicUrlOf(AVATAR_BUCKET, path);
}

export async function deleteStudentAvatar(studentId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  try {
    await sb.storage.from(AVATAR_BUCKET).remove([`${studentId}.jpg`]);
  } catch {
    // Xóa best-effort trong cascade, không chặn xóa HV.
  }
}

// Giữ tên hàm cũ (uploadBrandLogo) để code settings/onboarding cũ không vỡ,
// nhưng ruột giờ là Supabase thay vì Firebase Storage.
export async function uploadBrandLogo(file: File): Promise<string> {
  const sb = requireClient();
  assertImage(file);
  const blob = await resizeImage(file);
  const path = `branding/logo.jpg`;
  const { error } = await sb.storage
    .from(ORG_BUCKET)
    .upload(path, blob, { contentType: "image/jpeg", upsert: true });
  if (error) throw new Error(`Upload logo thất bại: ${error.message}`);
  return publicUrlOf(ORG_BUCKET, path);
}

export async function uploadOrgAsset(
  orgId: string,
  kind: "logo" | "banner",
  file: File
): Promise<string> {
  const sb = requireClient();
  if (!orgId) throw new Error("Thiếu orgId nên không upload được ảnh quán.");
  assertImage(file);
  const blob = await resizeImage(file);
  const path = `${orgId}/${kind}.jpg`;
  const { error } = await sb.storage
    .from(ORG_BUCKET)
    .upload(path, blob, { contentType: "image/jpeg", upsert: true });
  if (error) {
    if (/bucket|not found|row-level/i.test(error.message)) {
      throw new Error(
        `Bucket "${ORG_BUCKET}" chưa có / chưa public. Tạo bucket public "${ORG_BUCKET}" trong Supabase Storage rồi thử lại.`
      );
    }
    throw new Error(`Upload ${kind} thất bại: ${error.message}`);
  }
  return publicUrlOf(ORG_BUCKET, path);
}

// F2-02: biên lai chuyển khoản HV nộp. Giữ chữ đọc được nên nén nhẹ hơn avatar
// (max 1024px, quality 0.88). Mỗi lần nộp 1 file mới theo timestamp để đối chiếu.
export async function uploadPaymentProof(invoiceId: string, file: File): Promise<string> {
  const sb = requireClient();
  if (!invoiceId) throw new Error("Thiếu hóa đơn nên không nộp được biên lai.");
  assertImage(file);
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
  let blob: Blob = file;
  if (scale < 1 || file.size > MAX_BYTES) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const out = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/jpeg", 0.88)
      );
      if (out) blob = out;
    }
  }
  const path = `${invoiceId}/${Date.now()}.jpg`;
  const { error } = await sb.storage
    .from(PROOF_BUCKET)
    .upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) {
    if (/bucket|not found|row-level/i.test(error.message)) {
      throw new Error(
        `Bucket "${PROOF_BUCKET}" chưa có / chưa public. Chạy scripts/supabase-storage-setup.sql trong Supabase SQL Editor rồi thử lại.`
      );
    }
    throw new Error(`Upload biên lai thất bại: ${error.message}`);
  }
  return publicUrlOf(PROOF_BUCKET, path);
}
