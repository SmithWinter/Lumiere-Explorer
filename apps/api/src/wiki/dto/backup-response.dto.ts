export class BackupCountsDto {
  categories!: number;
  flows!: number;
  documents!: number;
}

export class BackupInspectResponseDto {
  previewToken!: string;
  expiresAt!: string;
  encrypted!: boolean;
  counts!: BackupCountsDto;
}

export class BackupPrepareResponseDto {
  downloadToken!: string;
  fileName!: string;
  sizeBytes!: number;
  expiresAt!: string;
}

export class BackupRestoreSummaryDto {
  ok!: boolean;
  restoredAt!: string;
  before!: BackupCountsDto;
  after!: BackupCountsDto;
  sessionsRestored!: boolean;
  message!: string;
}
