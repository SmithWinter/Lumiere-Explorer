export class LivenessResponseDto {
  status!: "ok";
}

export class ReadinessChecksDto {
  database!: "ok" | "failed";
  storage!: "ok" | "failed";
}

export class ReadinessResponseDto {
  status!: "ok" | "unavailable";
  checks!: ReadinessChecksDto;
}
