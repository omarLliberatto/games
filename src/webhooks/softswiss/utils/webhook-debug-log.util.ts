import { HttpException, Logger } from '@nestjs/common';
import { Request } from 'express';

type LogMetadata = Record<string, unknown>;

const SENSITIVE_KEYS = [
  'authorization',
  'cookie',
  'password',
  'secret',
  'signature',
  'token',
  'x-api-key',
  'x-internal-secret',
  'x-request-sign',
];

export function logSoftswissWebhookReceived(
  logger: Logger,
  webhook: string,
  request: Request,
  body: unknown,
  metadata: LogMetadata = {},
) {
  logger.log(
    `[SOFTSWISS WEBHOOK] ${webhook} received ${safeStringify({
      ...getRequestContext(request),
      ...metadata,
      body: sanitizeValue(body),
    })}`,
  );
}

export function logSoftswissWebhookSuccess(
  logger: Logger,
  webhook: string,
  response: unknown,
  metadata: LogMetadata = {},
) {
  logger.log(
    `[SOFTSWISS WEBHOOK] ${webhook} success ${safeStringify({
      ...metadata,
      response: sanitizeValue(response),
    })}`,
  );
}

export function logSoftswissWebhookError(
  logger: Logger,
  webhook: string,
  error: unknown,
  metadata: LogMetadata = {},
) {
  logger.error(
    `[SOFTSWISS WEBHOOK] ${webhook} error ${safeStringify({
      ...metadata,
      error: getErrorContext(error),
    })}`,
  );
}

export function getRequestContext(request: Request) {
  return {
    method: request.method,
    path: request.originalUrl || request.url,
    ip: request.ip,
    headers: sanitizeValue(request.headers),
    rawBodyLength: request.rawBody?.length ?? null,
  };
}

function getErrorContext(error: unknown) {
  if (error instanceof HttpException) {
    return {
      name: error.name,
      message: error.message,
      status: error.getStatus(),
      response: sanitizeValue(error.getResponse()),
    };
  }

  if (error && typeof error === 'object') {
    const maybeError = error as {
      name?: unknown;
      message?: unknown;
      response?: { data?: unknown; status?: unknown };
      status?: unknown;
    };

    return {
      name: maybeError.name,
      message: maybeError.message,
      status: maybeError.status ?? maybeError.response?.status,
      responseData: sanitizeValue(maybeError.response?.data),
    };
  }

  return error;
}

function sanitizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
      key,
      isSensitiveKey(key) ? '[REDACTED]' : sanitizeValue(entry),
    ]),
  );
}

function isSensitiveKey(key: string) {
  const normalized = key.toLowerCase();
  return SENSITIVE_KEYS.some((sensitiveKey) =>
    normalized.includes(sensitiveKey),
  );
}

function safeStringify(value: unknown) {
  try {
    return JSON.stringify(value);
  } catch {
    return '[Unserializable softswiss webhook log payload]';
  }
}
