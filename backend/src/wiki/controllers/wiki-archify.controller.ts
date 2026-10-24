import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import { FileLoggerService } from "../../common/file-logger.service";
import { sendStoredFile, storedFileAt } from "../../common/stored-file-response";
import type { AuthUser } from "../../common/types";
import { StagedUploadCleanupInterceptor, stagedUploadStorage } from "../../common/staged-upload";
import { CreateFlowDto } from "../dto/create-flow.dto";
import { UpdateFlowDetailsDto } from "../dto/update-flow-details.dto";
import { sendFlowEntrypoint } from "../files/archify/html-head-injector";
import { MAX_WIKI_UPLOAD_BYTES } from "../uploads/upload-limits";
import { WikiService } from "../wiki.service";

@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiArchifyController {
  constructor(
    private readonly wikiService: WikiService,
    private readonly logger: FileLoggerService,
  ) {}

  @Post("flows")
  @UseGuards(AuthGuard, AdminGuard)
  @UseInterceptors(FileInterceptor("file", {
    storage: stagedUploadStorage,
    limits: { fileSize: MAX_WIKI_UPLOAD_BYTES },
  }), StagedUploadCleanupInterceptor)
  async createFlow(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateFlowDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException("Vui lòng chọn một tệp .archify.");
    }
    return { flow: await this.wikiService.createFlow(user, { ...body, file }) };
  }

  @Post("flows/inspect")
  @UseGuards(AuthGuard, AdminGuard)
  @UseInterceptors(FileInterceptor("file", {
    storage: stagedUploadStorage,
    limits: { fileSize: MAX_WIKI_UPLOAD_BYTES },
  }), StagedUploadCleanupInterceptor)
  async inspectFlow(@UploadedFile() file: Express.Multer.File | undefined) {
    if (!file) {
      throw new BadRequestException("Vui lòng chọn một tệp .archify để kiểm tra.");
    }
    return { inspection: await this.wikiService.inspectFlow(file) };
  }

  @Put("flows/:id")
  @UseGuards(AuthGuard, AdminGuard)
  @UseInterceptors(FileInterceptor("file", {
    storage: stagedUploadStorage,
    limits: { fileSize: MAX_WIKI_UPLOAD_BYTES },
  }), StagedUploadCleanupInterceptor)
  async updateFlow(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException("Vui lòng chọn File .archify mới cho File Archify.");
    }
    return { flow: await this.wikiService.updateFlow(user, id, { file }) };
  }

  @Patch("flows/:id")
  @UseGuards(AuthGuard, AdminGuard)
  async updateFlowDetails(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: UpdateFlowDetailsDto) {
    return { flow: await this.wikiService.updateFlowDetails(user, id, body) };
  }

  @Delete("flows/:id")
  @UseGuards(AuthGuard, AdminGuard)
  async deleteFlow(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const flow = await this.wikiService.deleteFlow(user, id);
    return {
      deletedFlowId: flow.id,
      trashedFlowId: flow.id,
      ...this.wikiService.getWorkspace(user),
    };
  }

  @Post("flows/:id/extract")
  @UseGuards(AuthGuard, AdminGuard)
  async extractFlow(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return { flow: await this.wikiService.extractExistingFlow(user, id) };
  }

  @Get("flows/:id/download")
  async downloadFlow(@Param("id") id: string, @Res() response: Response) {
    const result = await this.wikiService.getFlowArchive(id);
    await sendStoredFile(
      response,
      storedFileAt(result.filePath, result.flow.originalFileName, "application/zip"),
      "attachment",
      this.logger,
    );
  }

  @Get("flows/:id/view")
  async viewFlow(
    @Param("id") id: string,
    @Query("controls") controls: string | undefined,
    @Res() response: Response,
  ) {
    const result = await this.wikiService.getFlowEntrypoint(id);
    await sendFlowEntrypoint(response, result.filePath, { showZoomControls: controls === "zoom" }, this.logger);
  }
}
