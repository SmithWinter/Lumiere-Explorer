import { randomInt } from "node:crypto";
import { OTP_DIGIT_ALPHABET, OTP_ALPHABET, OTP_CODE_LENGTH, OTP_LETTER_ALPHABET } from "../auth.constants";
import type { AuthService } from "../auth.service";

export function generateOtpCode(this: AuthService) {
  const code = [
    OTP_LETTER_ALPHABET[randomInt(0, OTP_LETTER_ALPHABET.length)],
    OTP_DIGIT_ALPHABET[randomInt(0, OTP_DIGIT_ALPHABET.length)],
    ...Array.from({ length: OTP_CODE_LENGTH - 2 }, () => OTP_ALPHABET[randomInt(0, OTP_ALPHABET.length)]),
  ];
  for (let index = code.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(0, index + 1);
    [code[index], code[swapIndex]] = [code[swapIndex], code[index]];
  }
  return code.join("");
}
