import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { UnauthorizedError } from "@app/common";
import { FirebaseService } from "@app/firebase";
import { PUBLIC_KEY } from "./decorators";
import type { AuthenticatedRequest, Caller, Role } from "./types";

@Injectable()
export class FirebaseAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly firebase: FirebaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = req.headers.authorization;
    const raw = Array.isArray(header) ? header[0] : header;
    const token = raw?.startsWith("Bearer ") ? raw.slice(7) : "";
    if (!token) throw new UnauthorizedError();

    let uid: string;
    try {
      const decoded = await this.firebase.auth.verifyIdToken(token);
      uid = decoded.uid;
    } catch {
      throw new UnauthorizedError("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.");
    }

    const snap = await this.firebase.db.collection("users").doc(uid).get();
    if (!snap.exists) throw new UnauthorizedError("Tài khoản chưa có hồ sơ trong hệ thống.");
    const data = snap.data() as Record<string, unknown>;
    const role = data.role as Role | undefined;
    if (!role) throw new UnauthorizedError("Tài khoản chưa được gán quyền.");
    if (data.orgId === undefined && role !== "superadmin") {
      throw new UnauthorizedError("Tài khoản chưa thuộc tổ chức nào.");
    }

    const caller: Caller = {
      uid,
      role,
      orgId: data.orgId as string | undefined,
      email: (data.email as string) ?? null,
      displayName: (data.displayName as string) ?? null,
      canSelfPay: (data.canSelfPay as boolean) ?? false,
      linkedStudentIds: (data.linkedStudentIds as string[]) ?? [],
    };
    req.user = caller;
    return true;
  }
}
