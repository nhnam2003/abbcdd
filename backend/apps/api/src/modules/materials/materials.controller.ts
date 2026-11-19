import { Body, Controller, Delete, Get, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import { MaterialsService } from "./materials.service";

@ApiTags("materials")
@ApiBearerAuth()
@Controller("materials")
export class MaterialsController {
  constructor(private readonly materials: MaterialsService) {}

  @Get()
  @Roles("parent", "student", "owner", "admin", "teacher")
  list(@CurrentUser() caller: Caller) {
    return this.materials.list(caller);
  }

  @Post()
  @Roles("owner", "admin")
  create(@CurrentUser() caller: Caller, @Body() body: { title?: string; url?: string }) {
    return this.materials.create(caller, body);
  }

  @Delete(":id")
  @Roles("owner", "admin")
  remove(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.materials.remove(caller, id);
  }
}
