import { IsIn, IsNotEmpty, IsString } from "class-validator";

export class TrashItemDto {
  @IsIn(["category", "flow", "document"], { message: "Loại mục trong Trash không hợp lệ." })
  kind!: "category" | "flow" | "document";

  @IsString({ message: "ID mục trong Trash không hợp lệ." })
  @IsNotEmpty({ message: "ID mục trong Trash không được để trống." })
  id!: string;
}
