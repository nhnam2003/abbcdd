export type Role = "superadmin" | "owner" | "admin" | "teacher" | "student" | "parent";

export interface Caller {
  uid: string;
  role: Role;
  orgId?: string;
  email: string | null;
  displayName: string | null;
  canSelfPay?: boolean;
  linkedStudentIds?: string[];
}

export interface AuthenticatedRequest {
  user?: Caller;
  headers: Record<string, string | string[] | undefined>;
}
