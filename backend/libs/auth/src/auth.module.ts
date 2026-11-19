import { Global, Module } from "@nestjs/common";
import { FirebaseModule } from "@app/firebase";
import { FirebaseAuthGuard } from "./firebase-auth.guard";
import { RolesGuard } from "./roles.guard";

@Global()
@Module({
  imports: [FirebaseModule],
  providers: [FirebaseAuthGuard, RolesGuard],
  exports: [FirebaseAuthGuard, RolesGuard, FirebaseModule],
})
export class AuthModule {}
