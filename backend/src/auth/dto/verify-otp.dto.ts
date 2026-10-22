import { IsEmail, Matches } from "class-validator";

export class VerifyOtpDto {
  @IsEmail({}, { message: "Vui lòng nhập email hợp lệ (ví dụ: you@company.com)." })
  email!: string;

  @Matches(/^[A-Za-z0-9]{6}$/, { message: "Mã OTP phải gồm 6 ký tự chữ và số." })
  code!: string;
}
