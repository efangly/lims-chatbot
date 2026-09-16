import { SetMetadata } from '@nestjs/common';

export const PERMISSION_KEY = 'requiredPermission';

/**
 * Marks a route handler as requiring a given `"module:action"` permission
 * string (e.g. `@RequirePermission('chatbot:view')`), checked by
 * PermissionsGuard against `request.user.permissions`.
 *
 * Must be combined with JwtAuthGuard (which populates `request.user`) --
 * apply both guards on the route, JwtAuthGuard first.
 */
export const RequirePermission = (permission: string) =>
  SetMetadata(PERMISSION_KEY, permission);
