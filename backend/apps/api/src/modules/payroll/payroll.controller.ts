import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import { PayrollService, type CreateAdvanceInput } from "./payroll.service";

@ApiTags("payroll")
@ApiBearerAuth()
@Controller("payroll")
export class PayrollController {
  constructor(private readonly payroll: PayrollService) {}

  @Get()
  @Roles("owner", "admin")
  list(@CurrentUser() caller: Caller, @Query("month") month: string) {
    return this.payroll.compute(caller, month);
  }

  @Patch(":teacherId/:month/bonus")
  @Roles("owner", "admin")
  bonus(
    @CurrentUser() caller: Caller,
    @Param("teacherId") teacherId: string,
    @Param("month") month: string,
    @Body() body: { bonus?: number },
  ) {
    return this.payroll.setBonus(caller, teacherId, month, Number(body?.bonus ?? 0));
  }

  @Post(":teacherId/:month/approve")
  @Roles("owner", "admin")
  approve(
    @CurrentUser() caller: Caller,
    @Param("teacherId") teacherId: string,
    @Param("month") month: string,
  ) {
    return this.payroll.approve(caller, teacherId, month);
  }

  @Post(":teacherId/:month/pay")
  @Roles("owner", "admin")
  pay(
    @CurrentUser() caller: Caller,
    @Param("teacherId") teacherId: string,
    @Param("month") month: string,
  ) {
    return this.payroll.pay(caller, teacherId, month);
  }

  @Post(":teacherId/:month/unlock")
  @Roles("owner", "admin")
  unlock(
    @CurrentUser() caller: Caller,
    @Param("teacherId") teacherId: string,
    @Param("month") month: string,
  ) {
    return this.payroll.unlock(caller, teacherId, month);
  }
}

@ApiTags("payroll")
@ApiBearerAuth()
@Controller("advances")
export class AdvancesController {
  constructor(private readonly payroll: PayrollService) {}

  @Get()
  @Roles("owner", "admin")
  list(@CurrentUser() caller: Caller, @Query("teacherId") teacherId?: string) {
    return this.payroll.listAdvances(caller, teacherId);
  }

  @Post()
  @Roles("owner", "admin")
  create(@CurrentUser() caller: Caller, @Body() body: CreateAdvanceInput) {
    return this.payroll.createAdvance(caller, body);
  }

  @Delete(":id")
  @Roles("owner", "admin")
  remove(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.payroll.deleteAdvance(caller, id);
  }
}
