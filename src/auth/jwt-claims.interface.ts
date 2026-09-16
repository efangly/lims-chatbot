/**
 * Shape of the JWT claims issued by the Go LIMS backend
 * (`internal/adapters/jwt/token_service.go`), signed HS256 with the shared
 * secret `JWT_ACCESS_SECRET`. Field names/casing here must match the Go side
 * exactly, since this service parses the SAME tokens the Go backend issues
 * -- it does not mint its own tokens.
 */
export interface JwtClaims {
  user_id: number;
  name: string;
  role: string;
  /**
   * Only present on access tokens. Each entry is `"module:action"`,
   * e.g. "chatbot:view", "sample:view".
   */
  permissions?: string[];
  /** Standard registered claims (added by the JWT library itself). */
  iat: number;
  exp: number;
  [key: string]: unknown;
}

/**
 * Augments Express's Request with the decoded claims attached by
 * JwtAuthGuard.
 */
declare module 'express' {
  interface Request {
    user?: JwtClaims;
  }
}
