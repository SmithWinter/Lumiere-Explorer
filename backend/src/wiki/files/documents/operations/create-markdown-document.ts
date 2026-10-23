import type { AuthUser } from "../../../../common/types";
import type { CreateMarkdownDocumentDto } from "../../../dto/create-markdown-document.dto";
import type { DocumentFiles } from "../document-files";

export async function createMarkdownDocument(this: DocumentFiles, user: AuthUser, input: CreateMarkdownDocumentDto) {
  const title = this.normalizeDocumentTitle(input.title);
  const categoryId = this.normalizeDocumentCategoryId(input.categoryId);
  const content = this.validateMarkdownContent(Buffer.from(input.content, "utf8"));
  return this.createDocumentFile(user, {
    title,
    categoryId,
    originalFileName: `${this.safeDocumentFileStem(title)}.md`,
    documentType: "markdown",
    mimeType: "text/markdown; charset=utf-8",
    fileExtension: ".md",
    content,
  });
}
