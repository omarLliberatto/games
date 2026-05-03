import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { IS_PUBLIC_KEY } from 'src/submodules/sm-play-common';

import { JwtGuard } from './jwt-auth.guard';

describe('JwtGuard', () => {
  const reflector = {
    getAllAndOverride: jest.fn(),
  } as unknown as Reflector;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('allows public routes', () => {
    (reflector.getAllAndOverride as jest.Mock).mockImplementation((key) =>
      key === IS_PUBLIC_KEY ? true : undefined,
    );
    const guard = new JwtGuard(reflector);

    expect(guard.canActivate(buildContext({}))).toBe(true);
  });

  it('allows USERS authorizer requests', () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    const guard = new JwtGuard(reflector);

    expect(guard.canActivate(buildContext({ 'x-authorizer': 'USERS' }))).toBe(
      true,
    );
  });

  it('rejects PLAYERS authorizer requests', () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    const guard = new JwtGuard(reflector);

    expect(() =>
      guard.canActivate(buildContext({ 'x-authorizer': 'PLAYERS' })),
    ).toThrow(ForbiddenException);
  });
});

function buildContext(headers: Record<string, string>): ExecutionContext {
  return {
    getClass: jest.fn(),
    getHandler: jest.fn(),
    switchToHttp: () => ({
      getRequest: () => ({ headers }),
    }),
  } as unknown as ExecutionContext;
}
