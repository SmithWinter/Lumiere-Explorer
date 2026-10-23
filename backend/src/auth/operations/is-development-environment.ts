import type { AuthService } from "../auth.service";

export function isDevelopmentEnvironment(this: AuthService) {
  return process.env.NODE_ENV === "development";
}
