import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import { ClassesService, type CreateClassInput, type UpdateClassInput } from "./classes.service";

@ApiTags("classes")
@ApiBearerAuth()
@Controller("classes")
export class ClassesController {
  constructor(private readonly classes: ClassesService) {}

  @Get()
  @Roles("owner", "admin", "teacher")
  list(@CurrentUser() caller: Caller, @Query("active") active?: string) {
    return this.classes.list(caller, active === "true");
  }

  @Get(":id")
  @Roles("owner", "admin", "teacher")
  get(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.classes.get(caller, id);
  }

  @Post()
  @Roles("owner", "admin")
  create(@CurrentUser() caller: Caller, @Body() body: CreateClassInput) {
    return this.classes.create(caller, body);
  }

  @Patch(":id")
  @Roles("owner", "admin")
  update(@CurrentUser() caller: Caller, @Param("id") id: string, @Body() body: UpdateClassInput) {
    return this.classes.update(caller, id, body);
  }

  @Delete(":id")
  @Roles("owner", "admin")
  remove(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.classes.remove(caller, id);
  }

  @Post(":id/students/:studentId")
  @Roles("owner", "admin")
  enroll(
    @CurrentUser() caller: Caller,
    @Param("id") id: string,
    @Param("studentId") studentId: string,
  ) {
    return this.classes.enroll(caller, id, studentId);
  }

  @Delete(":id/students/:studentId")
  @Roles("owner", "admin")
  unenroll(
    @CurrentUser() caller: Caller,
    @Param("id") id: string,
    @Param("studentId") studentId: string,
  ) {
    return this.classes.unenroll(caller, id, studentId);
  }
}
