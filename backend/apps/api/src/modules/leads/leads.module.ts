import { Module } from "@nestjs/common";
import { ClassesModule } from "../classes/classes.module";
import { StudentsModule } from "../students/students.module";
import { LeadsController } from "./leads.controller";
import { LeadsService } from "./leads.service";

@Module({
  imports: [StudentsModule, ClassesModule],
  controllers: [LeadsController],
  providers: [LeadsService],
  exports: [LeadsService],
})
export class LeadsModule {}
