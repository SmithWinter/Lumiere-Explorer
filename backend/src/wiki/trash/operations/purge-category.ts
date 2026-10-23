import type { AuthUser } from "../../../common/types";
import type { TrashDomain } from "../trash-domain";

export async function purgeCategory(this: TrashDomain, user: AuthUser, categoryId: string) {
  return this.purgeTrashItem(user, "category", categoryId);
}
