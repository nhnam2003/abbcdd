import { PermissionError, ValidationError } from "@app/common";
import type { Caller } from "@app/auth";

export function requireOrg(caller: Caller): string {
  if (!caller.orgId) {
    throw new PermissionError("Tài khoản chưa thuộc tổ chức nào. Liên hệ quản trị viên.");
  }
  return caller.orgId;
}

export function resolveOrg(caller: Caller, requested?: string): string {
  if (caller.role === "superadmin") {
    if (!requested) throw new ValidationError("Thiếu orgId.");
    return requested;
  }
  const orgId = requireOrg(caller);
  if (requested && requested !== orgId) throw new PermissionError();
  return orgId;
}

export function assertSameOrg(caller: Caller, orgId?: string): void {
  if (caller.role === "superadmin") return;
  if (!orgId || orgId !== caller.orgId) throw new PermissionError();
}

export function toIso(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && value !== null && "toDate" in value) {
    const fn = (value as { toDate?: () => Date }).toDate;
    if (typeof fn === "function") return fn.call(value).toISOString();
  }
  return undefined;
}
