import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiOkResponse, ApiTags } from "@nestjs/swagger";

import { AdminGuard } from "../auth/admin.guard";
import { AuthGuard } from "../auth/auth.guard";
import { ApiErrorResponses, ApiSessionAuth } from "../common/api-docs";
import { AuditQueryDto } from "./audit-query.dto";
import { AuditListResponseDto } from "./audit-response.dto";
import { AuditService } from "./audit.service";

@ApiTags("audit")
@ApiSessionAuth({ admin: true })
@Controller("audit")
@UseGuards(AuthGuard, AdminGuard)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @ApiOkResponse({ type: AuditListResponseDto })
  @ApiErrorResponses(400)
  list(@Query() query: AuditQueryDto): AuditListResponseDto {
    return this.auditService.list(query);
  }
}
