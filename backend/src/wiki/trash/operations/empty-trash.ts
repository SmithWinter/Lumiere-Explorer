import { eq } from "drizzle-orm";
import type { AuthUser } from "../../../common/types";
import { categories, documents, flows } from "../../../database/schema";
import { CategoryRow, FlowRow, DocumentRow } from "../../shared/wiki-records";
import type { TrashDomain } from "../trash-domain";

export async function emptyTrash(this: TrashDomain, user: AuthUser) {
  const flowRows = (this.database.orm.select().from(flows).all() as FlowRow[]).filter((row) => row.trashedAt !== null);
  const documentRows = (this.database.orm.select().from(documents).all() as DocumentRow[]).filter((row) => row.trashedAt !== null);
  const categoryRows = (this.database.orm.select().from(categories).all() as CategoryRow[]).filter((row) => row.trashedAt !== null);
  for (const flow of flowRows) {
    await this.files.archifyLifecycle.purgeFlow(user, flow.id);
  }
  for (const document of documentRows) {
    await this.files.documents.purgeDocument(user, document.id);
  }
  this.database.orm.transaction((tx) => {
    for (const category of [...categoryRows].reverse()) {
      tx.delete(categories).where(eq(categories.id, category.id)).run();
    }
  });
  this.workspace.invalidateWorkspaceCache();
  this.auditService.record({
    actorId: user.id,
    action: "trash.emptied",
    entityKind: "workspace",
    metadata: { purgedCategoryCount: categoryRows.length, purgedFlowCount: flowRows.length, purgedDocumentCount: documentRows.length },
  });
  return { purgedCategoryCount: categoryRows.length, purgedFlowCount: flowRows.length, purgedDocumentCount: documentRows.length };
}
