import { Body, Controller, Delete, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import type { AuthUser } from "../../common/types";
import { CreateCategoryDto } from "../dto/create-category.dto";
import { UpdateCategoryDto } from "../dto/update-category.dto";
import { WikiService } from "../wiki.service";

@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiFoldersController {
  constructor(
    private readonly wikiService: WikiService,
  ) {}

  @Post("categories")
  @UseGuards(AuthGuard, AdminGuard)
  createCategory(@CurrentUser() user: AuthUser, @Body() body: CreateCategoryDto) {
    return { category: this.wikiService.createCategory(user, body) };
  }

  @Patch("categories/:id")
  @UseGuards(AuthGuard, AdminGuard)
  updateCategory(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: UpdateCategoryDto) {
    return { category: this.wikiService.updateCategory(user, id, body) };
  }

  @Delete("categories/:id")
  @UseGuards(AuthGuard, AdminGuard)
  async deleteCategory(@CurrentUser() user: AuthUser, @Param("id") id: string) {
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
