import { ApiError } from './http';

export const SERVER_SIDE_HINT = "This is on Testosaurus's side, not your connection.";

const SERVER_ERROR_STATUS = 500;

export function serverSideHint(error: unknown): string | null {
  return error instanceof ApiError && error.status >= SERVER_ERROR_STATUS ? SERVER_SIDE_HINT : null;
}
