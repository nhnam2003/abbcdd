export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export class ValidationError extends DomainError {
  constructor(message: string) {
    super("VALIDATION", message);
    this.name = "ValidationError";
  }
}

export class PermissionError extends DomainError {
  constructor(message = "Bạn không có quyền thực hiện thao tác này.") {
    super("PERMISSION", message);
    this.name = "PermissionError";
  }
}

export class NotFoundError extends DomainError {
  constructor(message: string) {
    super("NOT_FOUND", message);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends DomainError {
  constructor(message: string) {
    super("CONFLICT", message);
    this.name = "ConflictError";
  }
}

export class UnauthorizedError extends DomainError {
  constructor(message = "Chưa đăng nhập.") {
    super("UNAUTHORIZED", message);
    this.name = "UnauthorizedError";
  }
}

export class ServiceUnavailableError extends DomainError {
  constructor(message = "Dịch vụ chưa sẵn sàng.") {
    super("UNAVAILABLE", message);
    this.name = "ServiceUnavailableError";
  }
}

export function toUserMessage(err: unknown): string {
  const code = (err as { code?: string })?.code ?? "";
  if (code === "permission-denied" || code === "firestore/permission-denied" || code === "PERMISSION") {
    return "Bạn không có quyền thực hiện thao tác này.";
  }
  if (code === "unavailable" || code === "firestore/unavailable") {
    return "Mất kết nối dữ liệu. Thử lại sau.";
  }
  if (err instanceof DomainError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return "Đã xảy ra lỗi. Vui lòng thử lại.";
}
