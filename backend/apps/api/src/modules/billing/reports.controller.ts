import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Roles, type Caller } from "@app/auth";
import { BillingService } from "./billing.service";

@ApiTags("reports")
@ApiBearerAuth()
@Controller("reports")
export class ReportsController {
  constructor(private readonly billing: BillingService) {}

  @Get("revenue")
  @Roles("owner", "admin")
  revenue(@CurrentUser() caller: Caller) {
    return this.billing.revenue(caller);
  }
}
