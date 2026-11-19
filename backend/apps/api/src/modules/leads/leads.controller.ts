import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Public, Roles, type Caller } from "@app/auth";
import {
  LeadsService,
  type ConvertLeadInput,
  type CreateLeadInput,
  type UpdateLeadInput,
} from "./leads.service";

@ApiTags("leads")
@Controller("leads")
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Public()
  @Post()
  create(@Body() body: CreateLeadInput) {
    return this.leads.createPublic(body);
  }

  @ApiBearerAuth()
  @Get()
  @Roles("owner", "admin")
  list(@CurrentUser() caller: Caller) {
    return this.leads.list(caller);
  }

  @ApiBearerAuth()
  @Post("convert")
  @Roles("owner", "admin")
  convert(@CurrentUser() caller: Caller, @Body() body: ConvertLeadInput) {
    return this.leads.convert(caller, body);
  }

  @ApiBearerAuth()
  @Patch(":id")
  @Roles("owner", "admin")
  update(
    @CurrentUser() caller: Caller,
    @Param("id") id: string,
    @Body() body: UpdateLeadInput,
  ) {
    return this.leads.update(caller, id, body);
  }
}
