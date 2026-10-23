import type { AuthUser } from "../../../common/types";
import type { PasteItemsDto } from "../../dto/paste-items.dto";
import type { PasteDomain } from "../paste-domain";
import { copyItems } from "./copy-items";
import { moveItems } from "./move-items";
import { resolvePasteScope } from "./resolve-paste-scope";

export async function pasteItems(this: PasteDomain, user: AuthUser, input: PasteItemsDto) {
  const scope = resolvePasteScope(this.database, input);
  if (input.mode === "cut") {
    return moveItems.call(this, user, input, scope);
  }
  return copyItems.call(this, user, input, scope);
}
