// Module identity — DOMAIN (thuần, không Supabase/next/react).
// Auth thật do Supabase Auth quản; role đọc từ public.users. Policy role +
// map lỗi sang tiếng Việt nằm ở đây để presentation dùng chung.

export type UserRole = "superadmin" | "owner" | "admin" | "teacher" | "student" | "parent";
export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  role: UserRole;
  orgId?: string;
  linkedStudentIds?: string[];
  // HV người lớn do GV cấp quyền: tự đóng phí/nộp bill/xin nghỉ như PH.
  canSelfPay?: boolean;
  phoneNumber?: string;
  createdAt?: string;
}

const ROLE_RANK: Record<UserRole, number> = { student: 1, parent: 1, teacher: 2, admin: 3, owner: 3, superadmin: 4 };

export function hasRole(user: UserProfile | null, allowed: UserRole[]): boolean {
  if (!user) return false;
  return allowed.includes(user.role);
}

export function requireRole(user: UserProfile | null, allowed: UserRole[]): void {
  if (!user) throw new Error("Chưa đăng nhập.");
  if (!allowed.includes(user.role)) throw new Error("Bạn không có quyền truy cập trang này.");
}

export function canManageStudents(role: UserRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK.admin;
}

export function canTakeAttendance(role: UserRole): boolean {
  return role === "admin" || role === "teacher" || role === "owner";
}

// Chủ quán có toàn quyền trong org mình (tương đương admin).
export function canManageOrg(role: UserRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK.admin;
}

export function isSuperadmin(role: UserRole): boolean {
  return role === "superadmin";
}

// HV người lớn được GV cấp quyền thì hành xử như PH ở portal
// (tự xem bill, nộp biên lai, xin nghỉ cho chính mình).
export function canActAsParent(user: Pick<UserProfile, "role" | "canSelfPay"> | null): boolean {
  if (!user) return false;
  if (user.role === "parent") return true;
  return user.role === "student" && user.canSelfPay === true;
}

export interface OrgProfile {
  id: string;
  name: string;
  active: boolean;
  setupCompleted: boolean;
  logoUrl?: string;
  bannerUrl?: string;
  address?: string;
  phone?: string;
  plan?: string;
  ownerUid?: string;
  bankBin?: string;
  accountNumber?: string;
  accountName?: string;
  createdAt?: string;
}

export function normalizeRole(v: unknown): UserRole {
  return v === "superadmin" || v === "owner" || v === "admin" || v === "teacher" || v === "student" || v === "parent"
    ? v
    : "student";
}

export function toVietnameseAuthError(code?: string): string {
  switch (code) {
    case "auth/invalid-email":
      return "Định dạng email không hợp lệ.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Email hoặc mật khẩu không đúng.";
    case "auth/email-already-in-use":
      return "Email này đã được đăng ký. Hãy đăng nhập hoặc dùng email khác.";
    case "auth/weak-password":
      return "Mật khẩu quá yếu (tối thiểu 6 ký tự).";
    case "auth/too-many-requests":
      return "Tài khoản tạm khóa do đăng nhập sai nhiều lần. Vui lòng thử lại sau.";
    case "auth/popup-closed-by-user":
      return "Bạn đã đóng cửa sổ Google. Hãy thử lại.";
    case "auth/unauthorized-domain":
      return "Domain chưa được cho phép trong Firebase Auth (Authorized domains). Thêm localhost/domain này trong Console.";
    case "auth/network-request-failed":
      return "Mất mạng. Kiểm tra kết nối rồi thử lại.";
    case "auth/requires-recent-login":
      return "Phiên đăng nhập đã cũ. Hãy đăng xuất rồi đăng nhập lại trước khi đổi mật khẩu.";
    case "app/firebase-not-configured":
      return "Chưa cấu hình Firebase (.env.local). Liên hệ quản trị viên.";
    case "app/profile-missing":
      return "Tài khoản chưa có hồ sơ trong Firestore. Liên hệ admin để gán quyền.";
    case "permission-denied":
    case "firestore/permission-denied":
      return "Bạn không có quyền đọc hồ sơ (Rules chặn). Liên hệ admin kiểm tra role trong users/{uid}.";
    case "unavailable":
    case "firestore/unavailable":
      return "Mất kết nối Firestore. Kiểm tra mạng rồi thử lại.";
    case "invalid_credentials":
      return "Email hoặc mật khẩu không đúng.";
    case "email_not_confirmed":
      return "Email chưa xác nhận. Kiểm tra hộp thư rồi thử lại.";
    case "user_already_exists":
    case "email_exists":
      return "Email này đã được đăng ký. Hãy đăng nhập hoặc dùng email khác.";
    case "weak_password":
      return "Mật khẩu quá yếu (tối thiểu 6 ký tự).";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.";
    case "same_password":
      return "Mật khẩu mới phải khác mật khẩu hiện tại.";
    case "session_not_found":
    case "refresh_token_not_found":
      return "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.";
    case "app/supabase-not-configured":
      return "Chưa cấu hình Supabase (.env.local). Liên hệ quản trị viên.";
    default:
      return "Đã xảy ra lỗi khi xác thực. Vui lòng thử lại.";
  }
}
