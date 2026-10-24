import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import type { AuthUser } from "../../common/types";
import { SearchIndexQueryDto } from "../search/search-index.dto";
import { WikiService } from "../wiki.service";
import { BackupService } from "../../database/backup/backup.service";
import { SearchIndexService } from "../search/search-index.service";

@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiWorkspaceController {
  constructor(
    private readonly wikiService: WikiService,
    private readonly backupService: BackupService,
    private readonly searchIndex: SearchIndexService,
  ) {}

  @Get()
  async getWorkspace(@CurrentUser() user: AuthUser) {
    await this.backupService.recoverPendingRestore();
    return this.wikiService.getWorkspace(user);
  }

  @Get("search")
  search(@Query() query: SearchIndexQueryDto) {
    return this.searchIndex.search(query);
  }
}
