import { BadRequestException, Body, Controller, Delete, Get, Param, Post, UseGuards } from "@nestjs/common";
import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import type { AuthUser } from "../../common/types";
import { TrashItemDto } from "../dto/trash-item.dto";
import { WikiService } from "../wiki.service";

@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiTrashController {
  constructor(
    private readonly wikiService: WikiService,
  ) {}

  @Get("trash")
  @UseGuards(AuthGuard, AdminGuard)
  getTrash() {
    return this.wikiService.getTrash();
  }

  @Post("trash/restore")
  @UseGuards(AuthGuard, AdminGuard)
  async restoreTrash(@CurrentUser() user: AuthUser, @Body() body: TrashItemDto) {
    const restored = await this.wikiService.restoreTrashItem(user, body.kind, body.id);
    return { restored, ...this.wikiService.getWorkspace(user) };
  }

  @Delete("trash/items/:kind/:id")
  @UseGuards(AuthGuard, AdminGuard)
  async purgeTrashItem(@CurrentUser() user: AuthUser, @Param("kind") kind: TrashItemDto["kind"], @Param("id") id: string) {
    if (!["category", "flow", "document"].includes(kind)) {
      throw new BadRequestException("Loại mục trong Trash không hợp lệ.");
    }
    const purged = await this.wikiService.purgeTrashItem(user, kind, id);
    return { purged, ...this.wikiService.getWorkspace(user) };
  }

  @Delete("trash")
  @UseGuards(AuthGuard, AdminGuard)
  async emptyTrash(@CurrentUser() user: AuthUser) {
    const purged = await this.wikiService.emptyTrash(user);
    return { purged, ...this.wikiService.getWorkspace(user) };
  }
}
