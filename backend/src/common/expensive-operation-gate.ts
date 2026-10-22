import { ConflictException, Injectable } from "@nestjs/common";

export const EXPENSIVE_OPERATION_CONFLICT_MESSAGE = "Đang có một thao tác lưu trữ khác. Vui lòng thử lại sau.";

@Injectable()
export class ExpensiveOperationGate {
  private operationInProgress = false;

  enter() {
    if (this.operationInProgress) {
      throw new ConflictException(EXPENSIVE_OPERATION_CONFLICT_MESSAGE);
    }

    this.operationInProgress = true;
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      this.operationInProgress = false;
    };
  }
}
