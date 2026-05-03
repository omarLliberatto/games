import { ExecutionContext, UnauthorizedException } from '@nestjs/common';

import { ApiKeyGuard } from './api-key.guard';

describe('ApiKeyGuard', () => {
  const configService = {
    get: jest.fn().mockReturnValue('internal-secret'),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    configService.get.mockReturnValue('internal-secret');
  });

  it('accepts x-internal-secret', () => {
    const guard = new ApiKeyGuard(configService as any);

    expect(
      guard.canActivate(buildContext({ 'x-internal-secret': 'internal-secret' })),
    ).toBe(true);
  });

  it('accepts legacy internal API key headers', () => {
    const guard = new ApiKeyGuard(configService as any);

    expect(
      guard.canActivate(
        buildContext({ 'x-internal-api-key': 'internal-secret' }),
      ),
    ).toBe(true);
  });

  it('rejects missing internal secrets', () => {
    const guard = new ApiKeyGuard(configService as any);

    expect(() => guard.canActivate(buildContext({}))).toThrow(
      UnauthorizedException,
    );
  });

  it('rejects invalid internal secrets', () => {
    const guard = new ApiKeyGuard(configService as any);

    expect(() =>
      guard.canActivate(buildContext({ 'x-internal-secret': 'wrong-secret' })),
    ).toThrow(UnauthorizedException);
  });
});

function buildContext(headers: Record<string, string>): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ headers }),
    }),
  } as unknown as ExecutionContext;
}
