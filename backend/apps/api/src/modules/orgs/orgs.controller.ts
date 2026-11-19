import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import { OrgsService, type OrgPatch } from "./orgs.service";

@ApiTags("orgs")
@ApiBearerAuth()
@Controller("orgs")
export class OrgsController {
  constructor(private readonly orgs: OrgsService) {}

  @Get()
  @Roles("superadmin")
  list() {
    return this.orgs.list();
  }

  @Post()
  @Roles("superadmin")
  create(@Body() body: { name?: string }, @CurrentUser() caller: Caller) {
    return this.orgs.create(body?.name ?? "", caller);
  }

  @Get("current")
  @Roles("owner", "admin", "teacher")
  current(@CurrentUser() caller: Caller) {
    return this.orgs.current(caller);
  }

  @Patch("current")
  @Roles("owner", "admin")
  updateCurrent(@Body() body: OrgPatch, @CurrentUser() caller: Caller) {
    return this.orgs.updateCurrent(caller, body);
  }

  @Patch(":id")
  @Roles("superadmin")
  update(@Param("id") id: string, @Body() body: OrgPatch) {
    return this.orgs.update(id, body);
  }
}
