/** Body of every failed request. `code` is only present for errors the client reacts to by name. */
export class ErrorResponseDto {
  message!: string;
  code?: string;
}
