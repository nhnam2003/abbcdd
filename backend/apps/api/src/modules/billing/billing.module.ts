import { Module } from "@nestjs/common";
import { ClassesModule } from "../classes/classes.module";
import { BillingController } from "./billing.controller";
import { BillingService } from "./billing.service";
import { ReportsController } from "./reports.controller";

@Module({
  imports: [ClassesModule],
  controllers: [BillingController, ReportsController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
