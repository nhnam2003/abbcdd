import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import { TeachersService, type CreateTeacherInput, type UpdateTeacherInput } from "./teachers.service";

@ApiTags("teachers")
@ApiBearerAuth()
@Controller("teachers")
export class TeachersController {
  constructor(private readonly teachers: TeachersService) {}

  @Get()
  @Roles("owner", "admin")
  list(@CurrentUser() caller: Caller) {
    return this.teachers.list(caller);
  }

  @Get(":id")
  @Roles("owner", "admin")
  get(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.teachers.get(caller, id);
  }

  @Post()
  @Roles("owner", "admin")
  create(@CurrentUser() caller: Caller, @Body() body: CreateTeacherInput) {
    return this.teachers.create(caller, body);
  }

  @Patch(":id")
  @Roles("owner", "admin")
  update(@CurrentUser() caller: Caller, @Param("id") id: string, @Body() body: UpdateTeacherInput) {
    return this.teachers.update(caller, id, body);
  }

  @Delete(":id")
  @Roles("owner", "admin")
  remove(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.teachers.remove(caller, id);
  }
}
