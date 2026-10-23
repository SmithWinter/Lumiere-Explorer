import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { stagedUploadDirectory } from "../../common/staged-upload";

/** Mirrors what the disk-backed multer storage hands to the services. */
export async function stagedUpload(originalname: string, mimetype: string, payload: Buffer) {
  await mkdir(stagedUploadDirectory(), { recursive: true });
  const uploadPath = path.join(stagedUploadDirectory(), `upload-${originalname}.part`);
  await writeFile(uploadPath, payload);
  return { originalname, mimetype, size: payload.byteLength, path: uploadPath } as Express.Multer.File;
}
