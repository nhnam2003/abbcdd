import { createParamDecorator, ExecutionContext, SetMetadata } from "@nestjs/common";
import type { Caller, Role } from "./types";

export const PUBLIC_KEY = "isPublic";
export const ROLES_KEY = "roles";

/** Route không cần Firebase ID token (landing, health). */
export const Public = () => SetMetadata(PUBLIC_KEY, true);

/** Giới hạn role được phép gọi route. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): Caller => {
  const req = ctx.switchToHttp().getRequest<{ user: Caller }>();
  return req.user;
});
