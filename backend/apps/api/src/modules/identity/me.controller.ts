import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser, type Caller } from "@app/auth";

@ApiTags("identity")
@ApiBearerAuth()
@Controller("me")
export class MeController {
  @Get()
  me(@CurrentUser() caller: Caller) {
    return { user: caller };
  }
}
