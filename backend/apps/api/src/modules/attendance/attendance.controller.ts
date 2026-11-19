import { Body, Controller, Delete, Get, Param, Put, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import { AttendanceService, type SaveAttendanceInput } from "./attendance.service";

@ApiTags("attendance")
@ApiBearerAuth()
@Controller("attendance")
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get()
  @Roles("owner", "admin", "teacher")
  get(
    @CurrentUser() caller: Caller,
    @Query("classId") classId: string,
    @Query("date") date: string,
  ) {
    return this.attendance.get(caller, classId, date);
  }

  @Get("by-class/:classId")
  @Roles("owner", "admin", "teacher")
  listByMonth(
    @CurrentUser() caller: Caller,
    @Param("classId") classId: string,
    @Query("month") month?: string,
  ) {
    return this.attendance.listByClassMonth(caller, classId, month);
  }

  @Put()
  @Roles("owner", "admin", "teacher")
  save(@CurrentUser() caller: Caller, @Body() body: SaveAttendanceInput) {
    return this.attendance.save(caller, body);
  }

  @Delete()
  @Roles("owner", "admin")
  remove(
    @CurrentUser() caller: Caller,
    @Query("classId") classId: string,
    @Query("date") date: string,
  ) {
    return this.attendance.remove(caller, classId, date);
  }
}
