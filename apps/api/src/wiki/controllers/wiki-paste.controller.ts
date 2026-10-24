import { Body, Controller, Post, UseGuards } from "@nestjs/common";
import { ApiCreatedResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import type { AuthUser } from "../../common/types";
import { ApiErrorResponses, ApiSessionAuth } from "../../common/api-docs";
import { PasteItemsResponseDto } from "../dto/wiki-response.dto";
import { PasteItemsDto } from "../dto/paste-items.dto";
import { WikiService } from "../wiki.service";

@ApiTags("wiki")
@ApiSessionAuth({ admin: true })
@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiPasteController {
  constructor(
    private readonly wikiService: WikiService,
  ) {}

  @Post("items/paste")
  @UseGuards(AuthGuard, AdminGuard)
  @ApiCreatedResponse({ type: PasteItemsResponseDto })
  @ApiErrorResponses(400, 404, 409)
  async pasteItems(@CurrentUser() user: AuthUser, @Body() body: PasteItemsDto): Promise<PasteItemsResponseDto> {
    return this.wikiService.pasteItems(user, body);
  }
}
