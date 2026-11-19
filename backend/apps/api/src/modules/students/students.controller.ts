import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import { StudentsService, type CreateStudentInput, type UpdateStudentInput } from "./students.service";

@ApiTags("students")
@ApiBearerAuth()
@Controller("students")
export class StudentsController {
  constructor(private readonly students: StudentsService) {}

  @Get()
  @Roles("owner", "admin", "teacher")
  list(@CurrentUser() caller: Caller) {
    return this.students.list(caller);
  }

  @Get(":id/stats")
  @Roles("owner", "admin", "teacher")
  stats(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.students.stats(caller, id);
  }

  @Get(":id")
  @Roles("owner", "admin", "teacher")
  get(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.students.get(caller, id);
  }

  @Post()
  @Roles("owner", "admin")
  create(@CurrentUser() caller: Caller, @Body() body: CreateStudentInput) {
    return this.students.create(caller, body);
  }

  @Patch(":id")
  @Roles("owner", "admin")
  update(@CurrentUser() caller: Caller, @Param("id") id: string, @Body() body: UpdateStudentInput) {
    return this.students.update(caller, id, body);
  }

  @Delete(":id")
  @Roles("owner", "admin")
  remove(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.students.remove(caller, id);
  }
}
