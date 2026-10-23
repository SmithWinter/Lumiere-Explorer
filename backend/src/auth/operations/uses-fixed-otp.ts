import type { AuthService } from "../auth.service";

export function usesFixedOtp(this: AuthService) {
  return this.isDevelopmentEnvironment();
}
