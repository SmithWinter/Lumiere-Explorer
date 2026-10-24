import { UploadIdField } from "../../uploads/upload-policy";

/** Body of routes that take a file only: the file arrives either as multipart or as a finished resumable upload. */
export class UploadReferenceDto {
  @UploadIdField()
  uploadId?: string;
}
