import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import type { InvoiceStatus } from "@app/domain";
import {
  BillingService,
  type CreateInvoiceInput,
  type MonthlyInvoicePick,
} from "./billing.service";

@ApiTags("billing")
@ApiBearerAuth()
@Controller("invoices")
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  @Roles("owner", "admin", "teacher")
  list(@CurrentUser() caller: Caller) {
    return this.billing.list(caller);
  }

  @Get("by-student/:studentId")
  @Roles("owner", "admin", "teacher")
  byStudent(@CurrentUser() caller: Caller, @Param("studentId") studentId: string) {
    return this.billing.byStudent(caller, studentId);
  }

  @Post("monthly")
  @Roles("owner", "admin")
  monthly(
    @CurrentUser() caller: Caller,
    @Body() body: { month?: string; picks?: MonthlyInvoicePick[] },
  ) {
    return this.billing.createMonthly(caller, body?.month ?? "", body?.picks ?? []);
  }

  @Post(":id/print-log")
  @Roles("owner", "admin", "teacher")
  printLog(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.billing.logPrint(caller, id);
  }

  @Get(":id/receipt")
  @Roles("owner", "admin", "teacher")
  receipt(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.billing.receipt(caller, id);
  }

  @Get(":id")
  @Roles("owner", "admin", "teacher")
  get(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.billing.get(caller, id);
  }

  @Post()
  @Roles("owner", "admin")
  create(@CurrentUser() caller: Caller, @Body() body: CreateInvoiceInput) {
    return this.billing.create(caller, body);
  }

  @Patch(":id/status")
  @Roles("owner", "admin")
  updateStatus(
    @CurrentUser() caller: Caller,
    @Param("id") id: string,
    @Body() body: { status?: InvoiceStatus },
  ) {
    return this.billing.updateStatus(caller, id, body?.status as InvoiceStatus);
  }

  @Patch(":id")
  @Roles("owner", "admin")
  update(
    @CurrentUser() caller: Caller,
    @Param("id") id: string,
    @Body() body: Partial<CreateInvoiceInput>,
  ) {
    return this.billing.update(caller, id, body);
  }

  @Delete(":id")
  @Roles("owner", "admin")
  remove(@CurrentUser() caller: Caller, @Param("id") id: string) {
    return this.billing.remove(caller, id);
  }
}
