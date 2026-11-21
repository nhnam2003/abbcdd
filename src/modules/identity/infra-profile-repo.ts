// Module identity — Supabase Postgres adapter (infrastructure).
// users.id = auth.users.id, organizations.id là text.

import { getSupabaseClient } from "@/lib/supabase-client";
import { normalizeRole, type UserProfile, type OrgProfile } from "./domain";
import type { IUserProfileRepository, AuthUserLike, IOrgRepository } from "./ports";

function mapProfile(uid: string, data: Record<string, unknown>, fallback: AuthUserLike): UserProfile {
  return {
    uid,
    email: (data.email as string) ?? fallback.email,
    displayName: (data.display_name as string) ?? fallback.displayName,
    role: normalizeRole(data.role),
    orgId: (data.org_id as string | null) ?? undefined,
    linkedStudentIds: (data.linked_student_ids as string[] | null) ?? undefined,
    canSelfPay: (data.can_self_pay as boolean) ?? false,
    phoneNumber: (data.phone_number as string | null) ?? undefined,
    createdAt: data.created_at as string | undefined,
  };
}

export class SupabaseUserProfileRepository implements IUserProfileRepository {
  async fetchOrCreate(user: AuthUserLike): Promise<UserProfile> {
    const sb = getSupabaseClient();
    if (!sb) {
      return { uid: user.uid, email: user.email, displayName: user.displayName, role: "student" };
    }
    const { data, error } = await sb
      .from("users")
      .select("*")
      .eq("id", user.uid)
      .maybeSingle();
    if (error) throw error;
    if (data) return mapProfile(user.uid, data as Record<string, unknown>, user);

    // Tài khoản do cấp trên tạo. Thiếu hồ sơ → chặn ở UI "liên hệ quản trị".
    return {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      role: "student",
      orgId: undefined,
    };
  }

  async createStudentProfile(uid: string, email: string | null, displayName: string): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) return;
    const { error } = await sb.from("users").upsert({
      id: uid,
      email,
      display_name: displayName,
      role: "student",
    });
    if (error) throw error;
  }
}

export class SupabaseOrgRepository implements IOrgRepository {
  async getOrg(orgId: string): Promise<OrgProfile | null> {
    const sb = getSupabaseClient();
    if (!sb) return null;
    const { data, error } = await sb
      .from("organizations")
      .select("*")
      .eq("id", orgId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const v = data as Record<string, unknown>;
    return {
      id: v.id as string,
      name: (v.name as string) ?? "Tổ chức",
      active: (v.active as boolean) ?? true,
      setupCompleted: (v.setup_completed as boolean) ?? true,
      logoUrl: (v.logo_url as string | null) ?? undefined,
      bannerUrl: (v.banner_url as string | null) ?? undefined,
      address: (v.address as string | null) ?? undefined,
      phone: (v.phone as string | null) ?? undefined,
      plan: (v.plan as string | null) ?? undefined,
      ownerUid: (v.owner_uid as string | null) ?? undefined,
      bankBin: (v.bank_bin as string | null) ?? undefined,
      accountNumber: (v.account_number as string | null) ?? undefined,
      accountName: (v.account_name as string | null) ?? undefined,
      createdAt: v.created_at as string | undefined,
    };
  }

  async updateOrg(orgId: string, patch: Partial<Omit<OrgProfile, "id">>): Promise<void> {
    const sb = getSupabaseClient();
    if (!sb) throw new Error("Chưa cấu hình Supabase.");
    const row: Record<string, unknown> = {};
    if (patch.name !== undefined) row.name = patch.name;
    if (patch.active !== undefined) row.active = patch.active;
    if (patch.setupCompleted !== undefined) row.setup_completed = patch.setupCompleted;
    if (patch.logoUrl !== undefined) row.logo_url = patch.logoUrl;
    if (patch.bannerUrl !== undefined) row.banner_url = patch.bannerUrl;
    if (patch.address !== undefined) row.address = patch.address;
    if (patch.phone !== undefined) row.phone = patch.phone;
    if (patch.plan !== undefined) row.plan = patch.plan;
    if (patch.ownerUid !== undefined) row.owner_uid = patch.ownerUid;
    if (patch.bankBin !== undefined) row.bank_bin = patch.bankBin;
    if (patch.accountNumber !== undefined) row.account_number = patch.accountNumber;
    if (patch.accountName !== undefined) row.account_name = patch.accountName;
    const { error } = await sb.from("organizations").update(row).eq("id", orgId);
    if (error) throw error;
  }
}
