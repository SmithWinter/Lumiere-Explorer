import { ApiProperty } from "@nestjs/swagger";

export class AuditActorDto {
  id!: string;
  email!: string;
}

export class AuditItemDto {
  id!: string;
  action!: string;
  entityKind!: "category" | "flow" | "document" | "user" | "backup" | "workspace" | "version" | "upload";
  entityId!: string | null;
  @ApiProperty({ type: "object", additionalProperties: true })
  metadata!: Record<string, unknown>;
  createdAt!: string;
  actor!: AuditActorDto;
}

export class AuditListResponseDto {
  page!: number;
  limit!: number;
  total!: number;
  items!: AuditItemDto[];
}
