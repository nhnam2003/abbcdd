import { Module } from "@nestjs/common";
import { AdvancesController, PayrollController } from "./payroll.controller";
import { PayrollService } from "./payroll.service";

@Module({
  controllers: [PayrollController, AdvancesController],
  providers: [PayrollService],
  exports: [PayrollService],
})
export class PayrollModule {}
