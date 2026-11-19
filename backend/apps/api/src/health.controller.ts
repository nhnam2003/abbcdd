import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Public } from "@app/auth";
import { FirebaseService } from "@app/firebase";

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(private readonly firebase: FirebaseService) {}

  @Public()
  @Get()
  health() {
    return {
      ok: true,
      service: "may-guitar-backend",
      firebaseConfigured: this.firebase.isConfigured,
      timestamp: new Date().toISOString(),
    };
  }
}
