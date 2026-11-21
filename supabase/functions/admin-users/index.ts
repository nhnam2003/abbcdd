// Edge Function: quản lý tài khoản auth bằng service role.
// POST { email, password, displayName, role, orgId, linkedStudentIds? }
// PATCH { uid, disabled }
//
// Caller phải là owner/admin (cùng org) hoặc superadmin, được kiểm tra bằng JWT
// của chính caller trước khi dùng service role.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, PATCH, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "Thiếu token." }, 401);

    const callerClient = createClient(url, anon, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: auth, error: authErr } = await callerClient.auth.getUser();
    if (authErr || !auth.user) return json({ error: "Phiên đăng nhập không hợp lệ." }, 401);

    const admin = createClient(url, service);
    const { data: caller, error: callerErr } = await admin
      .from("users")
      .select("role, org_id")
      .eq("id", auth.user.id)
      .maybeSingle();
    if (callerErr || !caller) return json({ error: "Không tìm thấy hồ sơ người gọi." }, 403);

    const role = caller.role as string;
    const callerOrg = (caller.org_id as string | null) ?? "";
    if (!["superadmin", "owner", "admin"].includes(role)) {
      return json({ error: "Không có quyền." }, 403);
    }

    if (req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as {
        email?: string;
        password?: string;
        displayName?: string;
        role?: string;
        orgId?: string;
        linkedStudentIds?: string[];
      };
      const email = (body.email ?? "").trim();
      const password = body.password ?? "";
      const targetRole = body.role ?? "";
      const orgId = body.orgId ?? callerOrg;
      const displayName = (body.displayName ?? "").trim() || email.split("@")[0];
      if (!email || password.length < 6) {
        return json({ error: "Email và mật khẩu (≥6 ký tự) bắt buộc." }, 400);
      }
      if (!["owner", "admin", "teacher", "student", "parent"].includes(targetRole)) {
        return json({ error: "Role không hợp lệ." }, 400);
      }
      if (!orgId) return json({ error: "Thiếu orgId." }, 400);
      if (role !== "superadmin" && orgId !== callerOrg) {
        return json({ error: "Bạn không được tạo tài khoản cho tổ chức khác." }, 403);
      }
      if (role === "admin" && ["owner", "admin"].includes(targetRole)) {
        return json({ error: "Admin chỉ được tạo giáo viên/học viên/phụ huynh." }, 403);
      }

      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        user_metadata: { display_name: displayName },
        email_confirm: true,
      });
      if (createErr || !created.user) {
        return json({ error: createErr?.message ?? "Không tạo được tài khoản." }, 409);
      }

      const linked: string[] = [];
      for (const sid of body.linkedStudentIds ?? []) {
        const { data: s } = await admin
          .from("students")
          .select("id")
          .eq("id", sid)
          .eq("org_id", orgId)
          .maybeSingle();
        if (s) linked.push(sid);
      }

      const { error: profileErr } = await admin.from("users").upsert({
        id: created.user.id,
        email,
        display_name: displayName,
        role: targetRole,
        org_id: orgId,
        linked_student_ids: linked,
      });
      if (profileErr) {
        await admin.auth.admin.deleteUser(created.user.id);
        return json({ error: profileErr.message }, 500);
      }
      if (targetRole === "owner") {
        await admin.from("organizations").update({ owner_uid: created.user.id }).eq("id", orgId);
      }
      return json({ uid: created.user.id });
    }

    if (req.method === "PATCH") {
      const body = (await req.json().catch(() => ({}))) as { uid?: string; disabled?: boolean };
      if (!body.uid || typeof body.disabled !== "boolean") {
        return json({ error: "Thiếu uid/disabled." }, 400);
      }
      const { data: target } = await admin
        .from("users")
        .select("role, org_id")
        .eq("id", body.uid)
        .maybeSingle();
      if (!target) return json({ error: "User không tồn tại." }, 400);
      if (role !== "superadmin" && target.org_id !== callerOrg) {
        return json({ error: "Bạn không được thu hồi user này." }, 403);
      }
      if (role !== "superadmin" && ["owner", "admin"].includes(target.role as string)) {
        return json({ error: "Không được thu hồi chủ/admin." }, 403);
      }
      const { error: banErr } = await admin.auth.admin.updateUserById(body.uid, {
        ban_duration: body.disabled ? "876000h" : "none",
      });
      if (banErr) return json({ error: banErr.message }, 500);
      await admin.from("users").update({ disabled: body.disabled }).eq("id", body.uid);
      return json({ ok: true });
    }

    return json({ error: "Method không hỗ trợ." }, 405);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Lỗi máy chủ." }, 500);
  }
});
