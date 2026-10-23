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
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { createReadStream } from "node:fs";
import type { Response } from "express";
import { AdminGuard } from "../../auth/admin.guard";
import { AuthGuard } from "../../auth/auth.guard";
import { CurrentUser } from "../../auth/current-user.decorator";
import type { AuthUser } from "../../common/types";
import { StagedUploadCleanupInterceptor, stagedUploadStorage } from "../../common/staged-upload";
import { CreateFlowDto } from "../dto/create-flow.dto";
import { UpdateFlowDetailsDto } from "../dto/update-flow-details.dto";
import { MAX_WIKI_UPLOAD_BYTES } from "../uploads/upload-limits";
import { WikiService } from "../wiki.service";

@Controller("wiki")
@UseGuards(AuthGuard)
export class WikiArchifyController {
  constructor(
    private readonly wikiService: WikiService,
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
  async downloadFlow(@Param("id") id: string, @Res({ passthrough: true }) response: Response) {
    const result = await this.wikiService.getFlowArchive(id);
    const fileName = result.flow.originalFileName.replace(/["\\\r\n]/g, "_");
    response.setHeader("Content-Type", "application/zip");
    response.setHeader("Content-Length", String(result.sizeBytes));
    response.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    response.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(createReadStream(result.filePath));
  }

  @Get("flows/:id/view")
  async viewFlow(
    @Param("id") id: string,
    @Query("controls") controls: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.wikiService.getFlowEntrypoint(id, { showZoomControls: controls === "zoom" });
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.setHeader("Content-Length", String(result.html.byteLength));
    response.setHeader("Content-Disposition", "inline");
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("Content-Security-Policy", "sandbox allow-scripts");
    return new StreamableFile(result.html);
  }
}
