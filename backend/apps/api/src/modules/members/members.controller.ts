import { Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import { MembersService, type CreateMemberInput } from "./members.service";

@ApiTags("members")
@ApiBearerAuth()
@Controller("members")
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  @Roles("superadmin", "owner", "admin")
  list(@CurrentUser() caller: Caller, @Query("orgId") orgId?: string) {
    return this.members.list(caller, orgId);
  }

  @Post()
  @Roles("superadmin", "owner", "admin")
  create(@CurrentUser() caller: Caller, @Body() body: CreateMemberInput) {
    return this.members.create(caller, body);
  }

  @Get("students")
  @Roles("owner", "admin", "teacher")
  studentAccounts(@CurrentUser() caller: Caller) {
    return this.members.studentAccounts(caller);
  }

  @Patch("students/:uid/self-pay")
  @Roles("owner", "admin", "teacher")
  setSelfPay(
    @CurrentUser() caller: Caller,
    @Param("uid") uid: string,
    @Body() body: { canSelfPay?: boolean },
  ) {
    return this.members.setSelfPay(caller, uid, body?.canSelfPay === true);
  }

  @Patch(":uid")
  @Roles("superadmin", "owner", "admin")
  setDisabled(
    @CurrentUser() caller: Caller,
    @Param("uid") uid: string,
    @Body() body: { disabled?: boolean },
  ) {
    return this.members.setDisabled(caller, uid, body?.disabled === true);
  }
}
