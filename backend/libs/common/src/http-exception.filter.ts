import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { DomainError, toUserMessage } from "./errors";

const STATUS_BY_CODE: Record<string, number> = {
  VALIDATION: HttpStatus.BAD_REQUEST,
  PERMISSION: HttpStatus.FORBIDDEN,
  UNAUTHORIZED: HttpStatus.UNAUTHORIZED,
  NOT_FOUND: HttpStatus.NOT_FOUND,
  CONFLICT: HttpStatus.CONFLICT,
  UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = "Đã xảy ra lỗi. Vui lòng thử lại.";

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === "string") {
        message = body;
      } else {
        const payload = body as { message?: string | string[]; error?: string };
        if (Array.isArray(payload.message)) message = payload.message.join("; ");
        else message = payload.message ?? payload.error ?? exception.message;
      }
    } else if (exception instanceof DomainError) {
      status = STATUS_BY_CODE[exception.code] ?? HttpStatus.BAD_REQUEST;
      message = exception.message;
    } else {
      message = toUserMessage(exception);
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    }

    res.status(status).json({
      error: message,
      statusCode: status,
      path: req.url,
      timestamp: new Date().toISOString(),
    });
  }
}
