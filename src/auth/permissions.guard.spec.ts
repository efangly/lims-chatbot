import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from './permissions.guard';
import { JwtClaims } from './jwt-claims.interface';

function buildContext(user?: JwtClaims): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

describe('PermissionsGuard', () => {
  it('passes when the required permission is present', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue('chatbot:view'),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    const context = buildContext({
      user_id: 1,
      name: 'Test',
      role: 'admin',
      permissions: ['chatbot:view'],
      iat: 0,
      exp: 0,
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('rejects with 403 when the permission is absent', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue('chatbot:view'),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    const context = buildContext({
      user_id: 1,
      name: 'Test',
      role: 'general',
      permissions: ['sample:view'],
      iat: 0,
      exp: 0,
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('passes through when no permission metadata is set on the route', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(undefined),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    const context = buildContext(undefined);

    expect(guard.canActivate(context)).toBe(true);
  });
});
