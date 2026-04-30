const REDACTED_VALUE = '[REDACTED]';

const NON_SECRET_TOKEN_KEYS = new Set([
  'tokenversion',
  'activationtokenversion',
  'tokentype',
]);

const SENSITIVE_KEYS = new Set([
  'password',
  'currentpassword',
  'newpassword',
  'oldpassword',
  'confirmpassword',
  'repeatpassword',
  'temporarypassword',
  'passwordhash',
  'hashedpassword',
  'authorization',
  'cookie',
  'setcookie',
  'apikey',
  'xapikey',
  'clientsecret',
  'privatekey',
  'secretkey',
  'mfa',
  'mfacode',
  'mfatoken',
  'otp',
  'otpcode',
  'twofactorcode',
  'twofactortoken',
  'verificationcode',
  'recoverycode',
]);

export function sanitizeAuditData<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditData(item)) as T;
  }

  if (value instanceof Date) {
    return value;
  }

  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).reduce<
      Record<string, unknown>
    >((accumulator, [key, nestedValue]) => {
      accumulator[key] = isSensitiveAuditKey(key)
        ? REDACTED_VALUE
        : sanitizeAuditData(nestedValue);
      return accumulator;
    }, {}) as T;
  }

  return value;
}

function isSensitiveAuditKey(key: string): boolean {
  const normalized = key.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

  if (NON_SECRET_TOKEN_KEYS.has(normalized)) {
    return false;
  }

  return (
    SENSITIVE_KEYS.has(normalized) ||
    normalized.includes('secret') ||
    normalized.includes('privatekey') ||
    normalized.includes('token')
  );
}
