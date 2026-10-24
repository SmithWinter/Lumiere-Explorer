import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import type { AuthUser } from "../../common/types";
import { ApiErrorResponses, ApiSessionAuth } from "../../common/api-docs";
import { WikiWorkspaceDto } from "../dto/wiki-response.dto";
import { SearchIndexQueryDto } from "../search/search-index.dto";
import { SearchResponseDto } from "../search/search-response.dto";
import { WikiService } from "../wiki.service";
import { BackupService } from "../../database/backup/backup.service";
import { SearchIndexService } from "../search/search-index.service";

@ApiTags("wiki")
@ApiSessionAuth()
@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiWorkspaceController {
  constructor(
    private readonly wikiService: WikiService,
    private readonly backupService: BackupService,
    private readonly searchIndex: SearchIndexService,
  ) {}

  @Get()
  @ApiOkResponse({ type: WikiWorkspaceDto })
  async getWorkspace(@CurrentUser() user: AuthUser): Promise<WikiWorkspaceDto> {
    await this.backupService.recoverPendingRestore();
    return this.wikiService.getWorkspace(user);
  }

  @Get("search")
  @ApiOkResponse({ type: SearchResponseDto })
  @ApiErrorResponses(400)
  search(@Query() query: SearchIndexQueryDto): SearchResponseDto {
    return this.searchIndex.search(query);
  }
}
