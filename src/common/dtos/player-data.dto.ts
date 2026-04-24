export enum PlayerStatus {
  PENDING_VERIFICATION = 'PENDING_VERIFICATION',
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  CLOSED = 'CLOSED',
  INACTIVE = 'INACTIVE',
  SELF_EXCLUDED = 'SELF_EXCLUDED',
  BLOCKED = 'BLOCKED',
  BANNED = 'BANNED',
  TIMED_OUT = 'TIMED_OUT',
  TIMEOUT = 'TIMEOUT',
}

export interface PlayerData {
  id: string;
  readableId: number;
  username: string;
  email: string;
  tenantId: string;
  firstName: string;
  lastName: string;
  nickName: string;
  birthDate: string;
  registeredAt: string;
  registrationIpAddress: string | null;
  placeOfBirth: string | null;
  residentialAddress: string | null;
  city: string | null;
  postalCode: string | null;
  country: string;
  phone: string;
  status: PlayerStatus; // <--- Ahora tipado con el Enum
  status_type?: PlayerStatus | 'TIMEOUT' | null;
  statusType?: PlayerStatus | 'TIMEOUT' | null;
  exclusion_end_date?: string | null;
  exclusionEndDate?: string | null;
  restriction_ends_at?: string | null;
  restrictionEndsAt?: string | null;
  verificationLevel: string;
  assignedCashierId: string;
  createdAt: string;
  updatedAt: string;
  categoryId: string | null;
  cognitoUserId: string;
  documentType: string | null;
  documentNumber: string | null;
  documentValidationStatus: string | null;
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  failedLoginAttempts: number;
  lockoutUntil: string | null;
  lastLoginAt: string | null;
  allowMultiAccount: boolean;
  singleSignup: boolean;
  currentSegmentId: string | null;
}
