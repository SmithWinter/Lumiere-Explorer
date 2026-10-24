import { Body, Controller, Post, UseGuards } from "@nestjs/common";
import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import type { AuthUser } from "../../common/types";
import { PasteItemsDto } from "../dto/paste-items.dto";
import { WikiService } from "../wiki.service";

@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiPasteController {
  constructor(
    private readonly wikiService: WikiService,
  ) {}

  @Post("items/paste")
  @UseGuards(AuthGuard, AdminGuard)
  async pasteItems(@CurrentUser() user: AuthUser, @Body() body: PasteItemsDto) {
    return this.wikiService.pasteItems(user, body);
  }
}
