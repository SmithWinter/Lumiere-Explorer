import type { DatabaseService } from "../database.service";

export function onModuleDestroy(this: DatabaseService) {
  this.database?.close();
}
