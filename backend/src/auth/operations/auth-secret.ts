import { InternalServerErrorException } from "@nestjs/common";
import type { AuthService } from "../auth.service";

export function authSecret(this: AuthService) {
  const secret = process.env.WIKIEXPLORER_AUTH_SECRET?.trim();
  if (!secret) {
    throw new InternalServerErrorException("WIKIEXPLORER_AUTH_SECRET chưa được cấu hình.");
  }
  return secret;
}
