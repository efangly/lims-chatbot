import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from './jwt-auth.guard';
import { JwtClaims } from './jwt-claims.interface';

const SECRET = 'test-secret';

function buildContext(authHeader?: string): {
  context: ExecutionContext;
  request: { headers: Record<string, string>; user?: JwtClaims };
} {
  const request: { headers: Record<string, string>; user?: JwtClaims } = {
    headers: authHeader ? { authorization: authHeader } : {},
  };
  const context = {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
  return { context, request };
}

describe('JwtAuthGuard', () => {
  let jwtService: JwtService;
  let configService: ConfigService;
  let guard: JwtAuthGuard;

  beforeEach(() => {
    jwtService = new JwtService({ secret: SECRET });
    configService = {
      get: jest.fn().mockReturnValue(SECRET),
    } as unknown as ConfigService;
    guard = new JwtAuthGuard(jwtService, configService);
  });

  it('passes and populates request.user for a valid token', async () => {
    const claims: Omit<JwtClaims, 'iat' | 'exp'> = {
      user_id: 1,
      name: 'Test User',
      role: 'admin',
      permissions: ['chatbot:view'],
    };
    const token = jwtService.sign(claims, {
      algorithm: 'HS256',
      expiresIn: '1h',
    });
    const { context, request } = buildContext(`Bearer ${token}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toMatchObject(claims);
  });

  it('rejects an expired token', async () => {
    const token = jwtService.sign(
      { user_id: 1, name: 'Test User', role: 'admin', permissions: [] },
      { algorithm: 'HS256', expiresIn: -10 },
    );
    const { context } = buildContext(`Bearer ${token}`);

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects a malformed/wrong-signature token', async () => {
    const otherJwtService = new JwtService({ secret: 'wrong-secret' });
    const token = otherJwtService.sign(
      { user_id: 1, name: 'Test User', role: 'admin' },
      { algorithm: 'HS256', expiresIn: '1h' },
    );
    const { context } = buildContext(`Bearer ${token}`);

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects when the Authorization header is missing', async () => {
    const { context } = buildContext(undefined);

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
