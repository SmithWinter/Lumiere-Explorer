import { Body, Controller, Delete, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import type { AuthUser } from "../../common/types";
import { ApiErrorResponses, ApiSessionAuth } from "../../common/api-docs";
import { CreateCategoryDto } from "../dto/create-category.dto";
import { UpdateCategoryDto } from "../dto/update-category.dto";
import { DeleteCategoryResponseDto, WikiCategoryResponseDto } from "../dto/wiki-response.dto";
import { WikiService } from "../wiki.service";

@ApiTags("wiki")
@ApiSessionAuth({ admin: true })
@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiFoldersController {
  constructor(
    private readonly wikiService: WikiService,
  ) {}

  @Post("categories")
  @UseGuards(AuthGuard, AdminGuard)
  @ApiCreatedResponse({ type: WikiCategoryResponseDto })
  @ApiErrorResponses(400, 404, 409)
  createCategory(@CurrentUser() user: AuthUser, @Body() body: CreateCategoryDto): WikiCategoryResponseDto {
    return { category: this.wikiService.createCategory(user, body) };
  }

  @Patch("categories/:id")
  @UseGuards(AuthGuard, AdminGuard)
  @ApiOkResponse({ type: WikiCategoryResponseDto })
  @ApiErrorResponses(400, 404, 409)
  updateCategory(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: UpdateCategoryDto): WikiCategoryResponseDto {
    return { category: this.wikiService.updateCategory(user, id, body) };
  }

  @Delete("categories/:id")
  @UseGuards(AuthGuard, AdminGuard)
  @ApiOkResponse({ type: DeleteCategoryResponseDto })
  @ApiErrorResponses(404)
  async deleteCategory(@CurrentUser() user: AuthUser, @Param("id") id: string): Promise<DeleteCategoryResponseDto> {
    const category = await this.wikiService.deleteCategory(user, id);
    return {
      deletedCategoryId: category.id,
      trashedCategoryIds: category.trashedCategoryIds,
      trashedFlowIds: category.trashedFlowIds,
      trashedDocumentIds: category.trashedDocumentIds,
      ...this.wikiService.getWorkspace(user),
    };
  }
}
