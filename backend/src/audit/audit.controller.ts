import { Controller, Get, Query, UseGuards } from "@nestjs/common";

import { AdminGuard } from "../auth/admin.guard";
import { AuthGuard } from "../auth/auth.guard";
import { AuditQueryDto } from "./audit-query.dto";
import { AuditService } from "./audit.service";

@Controller("audit")
@UseGuards(AuthGuard, AdminGuard)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  list(@Query() query: AuditQueryDto) {
    return this.auditService.list(query);
  }
}
