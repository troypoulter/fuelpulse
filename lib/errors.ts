export const USER_FACING_FUEL_ERROR =
  "We couldn't load fuel prices right now. Please try again in a moment.";

const UNSAFE_ERROR_PATTERN =
  /failed query:|sqlite_|select\s+.+\s+from\s+|drizzle|libsql|turso|econnrefused|auth.?token/i;

export function isUnsafeErrorMessage(message: string): boolean {
  return UNSAFE_ERROR_PATTERN.test(message);
}

export function toUserFacingFuelError(_error?: unknown): Error {
  return new Error(USER_FACING_FUEL_ERROR);
}

export function getSafeErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message === USER_FACING_FUEL_ERROR) {
    return USER_FACING_FUEL_ERROR;
  }
  return USER_FACING_FUEL_ERROR;
}
