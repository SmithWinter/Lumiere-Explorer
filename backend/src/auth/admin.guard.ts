import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import type { Request } from "express";

import type { AuthUser } from "../common/types";

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    if (request.user?.role !== "admin") {
      throw new ForbiddenException("Chỉ quản trị viên mới có quyền thay đổi Lumiere Explorer.");
    }
    return true;
  }
}
