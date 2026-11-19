import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import {
  EnrollmentsService,
  type HoldInput,
  type TransferInput,
} from "./enrollments.service";

@ApiTags("enrollments")
@ApiBearerAuth()
@Controller("enrollments")
export class EnrollmentsController {
  constructor(private readonly enrollments: EnrollmentsService) {}

  @Get()
  @Roles("owner", "admin")
  list(
    @CurrentUser() caller: Caller,
    @Query("studentId") studentId?: string,
    @Query("classId") classId?: string,
  ) {
    return this.enrollments.list(caller, studentId, classId);
  }

  @Get("suggest/:studentId")
  @Roles("owner", "admin")
  suggest(@CurrentUser() caller: Caller, @Param("studentId") studentId: string) {
    return this.enrollments.suggest(caller, studentId);
  }

  @Post("transfer")
  @Roles("owner", "admin")
  transfer(@CurrentUser() caller: Caller, @Body() body: TransferInput) {
    return this.enrollments.transfer(caller, body);
  }

  @Post("hold")
  @Roles("owner", "admin")
  hold(@CurrentUser() caller: Caller, @Body() body: HoldInput) {
    return this.enrollments.hold(caller, body);
  }
}
