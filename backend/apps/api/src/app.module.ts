import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { AuthModule, FirebaseAuthGuard, RolesGuard } from "@app/auth";
import { FirebaseModule } from "@app/firebase";
import { HealthController } from "./health.controller";
import { IdentityModule } from "./modules/identity/identity.module";
import { OrgsModule } from "./modules/orgs/orgs.module";
import { MembersModule } from "./modules/members/members.module";
import { StudentsModule } from "./modules/students/students.module";
import { TeachersModule } from "./modules/teachers/teachers.module";
import { ClassesModule } from "./modules/classes/classes.module";
import { EnrollmentsModule } from "./modules/enrollments/enrollments.module";
import { AttendanceModule } from "./modules/attendance/attendance.module";
import { BillingModule } from "./modules/billing/billing.module";
import { PackagesModule } from "./modules/packages/packages.module";
import { PayrollModule } from "./modules/payroll/payroll.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { LeadsModule } from "./modules/leads/leads.module";
import { PortalModule } from "./modules/portal/portal.module";
import { MaterialsModule } from "./modules/materials/materials.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: [".env", ".env.local"] }),
    FirebaseModule,
    AuthModule,
    IdentityModule,
    OrgsModule,
    MembersModule,
    StudentsModule,
    TeachersModule,
    ClassesModule,
    EnrollmentsModule,
    AttendanceModule,
    BillingModule,
    PackagesModule,
    PayrollModule,
    NotificationsModule,
    LeadsModule,
    PortalModule,
    MaterialsModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: FirebaseAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
