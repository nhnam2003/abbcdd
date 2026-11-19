import { Injectable } from "@nestjs/common";
import { ConflictError, PermissionError, ValidationError, NotFoundError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import type { Caller, Role } from "@app/auth";
import { requireOrg, resolveOrg } from "../../common/org.util";

const MANAGEABLE: Role[] = ["owner", "admin", "teacher", "student", "parent"];
const MANAGER_ROLES: Role[] = ["owner", "admin", "teacher"];

export interface CreateMemberInput {
  email?: string;
  password?: string;
  displayName?: string;
  role?: string;
  orgId?: string;
  linkedStudentIds?: string[];
}

interface UserDoc {
  email?: string | null;
  displayName?: string | null;
  role?: Role;
  orgId?: string;
  linkedStudentIds?: string[];
  canSelfPay?: boolean;
}

@Injectable()
export class MembersService {
  constructor(private readonly firebase: FirebaseService) {}

  private get db() {
    return this.firebase.db;
  }

  private canManage(callerRole: Role, targetRole: Role, sameOrg: boolean): boolean {
    if (callerRole === "superadmin") return MANAGEABLE.includes(targetRole);
    if (!sameOrg) return false;
    if (callerRole === "owner") return ["admin", "teacher", "student", "parent"].includes(targetRole);
    if (callerRole === "admin") return ["teacher", "student", "parent"].includes(targetRole);
    return false;
  }

  async list(caller: Caller, requestedOrgId?: string) {
    const orgId = resolveOrg(caller, requestedOrgId);
    if (!["superadmin", "owner", "admin"].includes(caller.role)) throw new PermissionError();
    const [users, authUsers] = await Promise.all([
      this.db.collection("users").where("orgId", "==", orgId).get(),
      this.firebase.auth.listUsers(1000),
    ]);
    const disabledByUid = new Map(authUsers.users.map((u) => [u.uid, u.disabled]));
    return {
      members: users.docs.map((d) => {
        const v = d.data() as UserDoc;
        return {
          uid: d.id,
          email: v.email ?? null,
          displayName: v.displayName ?? null,
          role: v.role ?? null,
          disabled: disabledByUid.get(d.id) ?? false,
          linkedStudentIds: v.linkedStudentIds ?? [],
        };
      }),
    };
  }

  async create(caller: Caller, input: CreateMemberInput) {
    const email = (input.email ?? "").trim();
    const password = input.password ?? "";
    const displayName = (input.displayName ?? "").trim() || email.split("@")[0];
    const role = (input.role ?? "") as Role;
    const orgId = input.orgId ?? caller.orgId;

    if (!email || !password || password.length < 6) {
      throw new ValidationError("Email và mật khẩu (≥6 ký tự) bắt buộc.");
    }
    if (!MANAGEABLE.includes(role)) throw new ValidationError("Role không hợp lệ.");
    if (!orgId) throw new ValidationError("Thiếu orgId.");
    if (!this.canManage(caller.role, role, orgId === caller.orgId)) {
      throw new PermissionError("Bạn không được tạo role này.");
    }

    const orgSnap = await this.db.collection("organizations").doc(orgId).get();
    if (!orgSnap.exists) throw new ValidationError("Tổ chức không tồn tại.");

    try {
      await this.firebase.auth.getUserByEmail(email);
      throw new ConflictError("Email đã tồn tại.");
    } catch (e) {
      if (e instanceof ConflictError) throw e;
      if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
    }

    const created = await this.firebase.auth.createUser({ email, password, displayName });
    const linked: string[] = [];
    for (const sid of input.linkedStudentIds ?? []) {
      const s = await this.db.collection("students").doc(sid).get();
      if (s.exists && (s.data()?.orgId as string) === orgId) linked.push(sid);
    }
    await this.db.collection("users").doc(created.uid).set({
      email,
      displayName,
      role,
      orgId,
      ...(linked.length > 0 ? { linkedStudentIds: linked } : {}),
      createdAt: new Date().toISOString(),
    });
    if (role === "owner") {
      await this.db.collection("organizations").doc(orgId).update({ ownerUid: created.uid });
    }
    return { uid: created.uid };
  }

  async setDisabled(caller: Caller, uid: string, disabled: boolean) {
    if (!uid || typeof disabled !== "boolean") throw new ValidationError("Thiếu uid/disabled.");
    const target = await this.db.collection("users").doc(uid).get();
    if (!target.exists) throw new NotFoundError("User không tồn tại.");
    const t = target.data() as UserDoc;
    const sameOrg = caller.role === "superadmin" || t.orgId === caller.orgId;
    if (!t.role || !this.canManage(caller.role, t.role, sameOrg)) {
      throw new PermissionError("Bạn không được thu hồi user này.");
    }
    await this.firebase.auth.updateUser(uid, { disabled });
    return { ok: true };
  }

  async studentAccounts(caller: Caller) {
    if (!MANAGER_ROLES.includes(caller.role)) throw new PermissionError("Chỉ GV/quản lý xem.");
    const orgId = requireOrg(caller);
    const [userSnap, classSnap] = await Promise.all([
      this.db.collection("users").where("orgId", "==", orgId).where("role", "==", "student").get(),
      this.db.collection("classes").where("orgId", "==", orgId).where("active", "==", true).get(),
    ]);
    const myClasses =
      caller.role === "teacher"
        ? classSnap.docs.filter((d) => (d.data().teacherId as string) === caller.uid)
        : classSnap.docs;
    const myStudentIds = new Set(myClasses.flatMap((d) => (d.data().studentIds as string[]) ?? []));
    const classOf = new Map<string, string[]>();
    for (const c of myClasses) {
      for (const sid of (c.data().studentIds as string[]) ?? []) {
        classOf.set(sid, [...(classOf.get(sid) ?? []), c.data().name as string]);
      }
    }
    const accounts = userSnap.docs
      .map((d) => {
        const v = d.data() as UserDoc;
        const linked = v.linkedStudentIds ?? [];
        return {
          uid: d.id,
          email: v.email ?? null,
          displayName: v.displayName ?? null,
          linkedStudentIds: linked,
          canSelfPay: v.canSelfPay === true,
          classNames: [...new Set(linked.flatMap((sid) => classOf.get(sid) ?? []))],
        };
      })
      .filter((a) =>
        caller.role === "teacher" ? a.linkedStudentIds.some((sid) => myStudentIds.has(sid)) : true,
      );
    return { accounts };
  }

  async setSelfPay(caller: Caller, uid: string, canSelfPay: boolean) {
    if (!MANAGER_ROLES.includes(caller.role)) throw new PermissionError("Chỉ GV/quản lý cấp quyền.");
    if (!uid || typeof canSelfPay !== "boolean") throw new ValidationError("Thiếu uid/canSelfPay.");
    const orgId = requireOrg(caller);
    const target = await this.db.collection("users").doc(uid).get();
    if (!target.exists) throw new NotFoundError("Tài khoản không tồn tại.");
    const t = target.data() as UserDoc;
    if (t.orgId !== orgId) throw new PermissionError();
    if (t.role !== "student") throw new ValidationError("Chỉ cấp quyền cho tài khoản học viên.");
    if (caller.role === "teacher") {
      const linked = t.linkedStudentIds ?? [];
      if (linked.length === 0) throw new PermissionError("HV chưa liên kết hồ sơ nào.");
      const classSnap = await this.db.collection("classes").where("orgId", "==", orgId).get();
      const mine = classSnap.docs
        .filter((d) => (d.data().teacherId as string) === caller.uid)
        .flatMap((d) => (d.data().studentIds as string[]) ?? []);
      if (!linked.some((sid) => mine.includes(sid))) {
        throw new PermissionError("Bạn chỉ được cấp quyền cho HV lớp mình dạy.");
      }
    }
    await this.db.collection("users").doc(uid).update({ canSelfPay });
    return { ok: true, canSelfPay };
  }
}
