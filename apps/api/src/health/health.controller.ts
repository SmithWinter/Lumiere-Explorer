import { Controller, Get, HttpStatus, Res } from "@nestjs/common";
import type { Response } from "express";

import { HealthService } from "./health.service";

@Controller("health")
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  liveness() {
    return this.healthService.liveness();
  }

  @Get("ready")
  readiness(@Res({ passthrough: true }) response: Response) {
    const result = this.healthService.readiness();
    if (result.status !== "ok") {
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return result;
  }
}
