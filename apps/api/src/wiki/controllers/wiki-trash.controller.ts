import { BadRequestException, Body, Controller, Delete, Get, Param, Post, UseGuards } from "@nestjs/common";
import { ApiCreatedResponse, ApiOkResponse, ApiParam, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import type { AuthUser } from "../../common/types";
import { ApiErrorResponses, ApiSessionAuth } from "../../common/api-docs";
import {
  EmptyTrashResponseDto,
  PurgeTrashItemResponseDto,
  RestoreTrashResponseDto,
  WikiTrashDto,
} from "../dto/trash-response.dto";
import { TrashItemDto } from "../dto/trash-item.dto";
import { WikiService } from "../wiki.service";

@ApiTags("wiki")
@ApiSessionAuth({ admin: true })
@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiTrashController {
  constructor(
    private readonly wikiService: WikiService,
  ) {}

  @Get("trash")
  @UseGuards(AuthGuard, AdminGuard)
  @ApiOkResponse({ type: WikiTrashDto })
  getTrash(): WikiTrashDto {
    return this.wikiService.getTrash();
  }

  @Post("trash/restore")
  @UseGuards(AuthGuard, AdminGuard)
  @ApiCreatedResponse({ type: RestoreTrashResponseDto })
  @ApiErrorResponses(400, 404, 409)
  async restoreTrash(@CurrentUser() user: AuthUser, @Body() body: TrashItemDto): Promise<RestoreTrashResponseDto> {
    const restored = await this.wikiService.restoreTrashItem(user, body.kind, body.id);
    return { restored, ...this.wikiService.getWorkspace(user) };
  }

  @Delete("trash/items/:kind/:id")
  @UseGuards(AuthGuard, AdminGuard)
  @ApiParam({ name: "kind", enum: ["category", "flow", "document"] })
  @ApiOkResponse({ type: PurgeTrashItemResponseDto })
  @ApiErrorResponses(400, 404)
  async purgeTrashItem(
    @CurrentUser() user: AuthUser,
    @Param("kind") kind: TrashItemDto["kind"],
    @Param("id") id: string,
  ): Promise<PurgeTrashItemResponseDto> {
    if (!["category", "flow", "document"].includes(kind)) {
      throw new BadRequestException("Loại mục trong Trash không hợp lệ.");
    }
    const purged = await this.wikiService.purgeTrashItem(user, kind, id);
    return { purged, ...this.wikiService.getWorkspace(user) };
  }

  @Delete("trash")
  @UseGuards(AuthGuard, AdminGuard)
  @ApiOkResponse({ type: EmptyTrashResponseDto })
  async emptyTrash(@CurrentUser() user: AuthUser): Promise<EmptyTrashResponseDto> {
    const purged = await this.wikiService.emptyTrash(user);
    return { purged, ...this.wikiService.getWorkspace(user) };
  }
}
