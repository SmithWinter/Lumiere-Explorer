import { Controller, Get, HttpStatus, Res } from "@nestjs/common";
import { ApiOkResponse, ApiResponse, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";

import { LivenessResponseDto, ReadinessResponseDto } from "./health-response.dto";
import { HealthService } from "./health.service";

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOkResponse({ type: LivenessResponseDto })
  liveness(): LivenessResponseDto {
    return this.healthService.liveness();
  }

  @Get("ready")
  @ApiOkResponse({ type: ReadinessResponseDto })
  @ApiResponse({ status: 503, description: "A dependency is unavailable.", type: ReadinessResponseDto })
  readiness(@Res({ passthrough: true }) response: Response): ReadinessResponseDto {
    const result = this.healthService.readiness();
    if (result.status !== "ok") {
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return result;
  }
}
