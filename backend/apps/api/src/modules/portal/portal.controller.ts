import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import {
  PortalService,
  type CreateLeaveInput,
  type SubmitProofInput,
} from "./portal.service";

@ApiTags("portal")
@ApiBearerAuth()
@Controller("portal")
export class PortalController {
  constructor(private readonly portal: PortalService) {}

  @Get("summary")
  @Roles("parent", "student")
  summary(@CurrentUser() caller: Caller) {
    return this.portal.summary(caller);
  }

  @Get("leaves")
  @Roles("owner", "admin", "teacher")
  listLeaves(@CurrentUser() caller: Caller) {
    return this.portal.listLeaves(caller);
  }

  @Post("leaves")
  @Roles("parent", "student")
  createLeave(@CurrentUser() caller: Caller, @Body() body: CreateLeaveInput) {
    return this.portal.createLeave(caller, body);
  }

  @Patch("leaves/:id")
  @Roles("owner", "admin", "teacher")
  reviewLeave(
    @CurrentUser() caller: Caller,
    @Param("id") id: string,
    @Body() body: { status?: string },
  ) {
    return this.portal.reviewLeave(caller, id, body?.status ?? "");
  }

  @Post("payment-proof")
  @Roles("parent", "student")
  submitProof(@CurrentUser() caller: Caller, @Body() body: SubmitProofInput) {
    return this.portal.submitProof(caller, body);
  }
}
