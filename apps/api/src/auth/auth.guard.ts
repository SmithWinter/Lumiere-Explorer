import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import type { Request } from "express";

import { AuthService } from "./auth.service";
import type { AuthUser } from "../common/types";

export const SESSION_COOKIE_NAME = "lumiere_explorer_session";

export function sessionTokenFromRequest(request: Request) {
  const cookieHeader = request.headers.cookie ?? "";
  const cookie = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
  if (!cookie) {
    return undefined;
  }
  try {
    return decodeURIComponent(cookie.slice(SESSION_COOKIE_NAME.length + 1));
  } catch {
    return undefined;
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const user = this.authService.getUserForSessionToken(sessionTokenFromRequest(request));
    if (!user) {
      throw new UnauthorizedException("Bạn cần đăng nhập để sử dụng Lumiere Explorer.");
    }
    request.user = user;
    return true;
  }
}
