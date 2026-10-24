import { WikiManagedUserDto, WikiUserDto } from "../../common/wiki-record.dto";

export class OtpRequestResponseDto {
  expiresInSeconds!: number;
  resendAvailableInSeconds!: number;
  /** Only present when the server is configured to expose the development code. */
  devCode?: string;
}

export class VerifyOtpResponseDto {
  ok!: boolean;
  user!: WikiUserDto;
}

export class SessionResponseDto {
  /** Null when the request carries no valid session. */
  user!: WikiUserDto | null;
}

export class OkResponseDto {
  ok!: boolean;
}

export class UserResponseDto {
  user!: WikiUserDto;
}

export class ManagedUserResponseDto {
  user!: WikiManagedUserDto;
}

export class ManagedUsersResponseDto {
  users!: WikiManagedUserDto[];
}

export class DeleteUserResponseDto {
  deleted!: boolean;
  userId!: string;
  email!: string;
}
