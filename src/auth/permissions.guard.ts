import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { PERMISSION_KEY } from './require-permission.decorator';

/**
 * Reads the permission set by @RequirePermission(...) and checks it against
 * `request.user.permissions` (populated earlier by JwtAuthGuard). Must run
 * after JwtAuthGuard in the guard chain.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermission = this.reflector.getAllAndOverride<
      string | undefined
    >(PERMISSION_KEY, [context.getHandler(), context.getClass()]);

    if (!requiredPermission) {
      // No permission required on this route.
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const permissions = request.user?.permissions ?? [];

    if (!permissions.includes(requiredPermission)) {
      throw new ForbiddenException(
        `Missing required permission: ${requiredPermission}`,
      );
    }

    return true;
  }
}
