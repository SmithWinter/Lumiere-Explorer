import { IsEmail } from "class-validator";

export class RequestOtpDto {
  @IsEmail({}, { message: "Vui lòng nhập email hợp lệ (ví dụ: you@company.com)." })
  email!: string;
}
