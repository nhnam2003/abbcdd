import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import {
  PackagesService,
  type CreatePackageInput,
  type UpdatePackageInput,
} from "./packages.service";

@ApiTags("packages")
@ApiBearerAuth()
@Controller("packages")
export class PackagesController {
  constructor(private readonly packages: PackagesService) {}

  @Get("by-student/:studentId")
  @Roles("owner", "admin", "teacher")
  listByStudent(@CurrentUser() caller: Caller, @Param("studentId") studentId: string) {
    return this.packages.listByStudent(caller, studentId);
  }

  @Post()
  @Roles("owner", "admin")
  create(@CurrentUser() caller: Caller, @Body() body: CreatePackageInput) {
    return this.packages.create(caller, body);
  }

  @Patch(":id")
  @Roles("owner", "admin")
  update(@CurrentUser() caller: Caller, @Param("id") id: string, @Body() body: UpdatePackageInput) {
    return this.packages.update(caller, id, body);
  }
}
