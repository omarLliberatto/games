import { ForbiddenException } from '@nestjs/common';

import { PlayerStatus } from '@common/dtos/player-data.dto';

export type ResponsibleGamingRestrictionType = 'TIMEOUT' | 'SELF_EXCLUDED';

type ResponsibleGamingPlayerData = {
  active?: boolean;
  exclusionEndDate?: string | null;
  exclusion_end_date?: string | null;
  restrictionEndsAt?: string | null;
  restriction_ends_at?: string | null;
  restrictionType?: string | null;
  restriction_type?: string | null;
  status?: PlayerStatus | string | null;
  status_type?: string | null;
  statusType?: string | null;
};

export function getResponsibleGamingRestriction(
  playerData: ResponsibleGamingPlayerData,
): {
  restrictionEndsAt: string | null;
  restrictionType: ResponsibleGamingRestrictionType;
} | null {
  if (playerData.active === false) {
    return null;
  }

  const status = normalizeStatus(
    playerData.restrictionType ??
      playerData.restriction_type ??
      playerData.status_type ??
      playerData.statusType ??
      playerData.status,
  );

  if (!status) {
    return null;
  }

  return {
    restrictionEndsAt:
      playerData.exclusion_end_date ??
      playerData.exclusionEndDate ??
      playerData.restriction_ends_at ??
      playerData.restrictionEndsAt ??
      null,
    restrictionType: status,
  };
}

export function buildResponsibleGamingRestrictedException(restriction: {
  restrictionEndsAt: string | null;
  restrictionType: ResponsibleGamingRestrictionType;
}): ForbiddenException {
  return new ForbiddenException({
    isRaw: true,
    body: {
      code: 'RESPONSIBLE_GAMING_RESTRICTED',
      restrictionType: restriction.restrictionType,
      restrictionEndsAt: restriction.restrictionEndsAt,
      message: 'Cuenta restringida por Autoexclusión o Periodo de Descanso',
    },
  });
}

function normalizeStatus(
  status: PlayerStatus | string | null | undefined,
): ResponsibleGamingRestrictionType | null {
  if (status === PlayerStatus.SELF_EXCLUDED || status === 'SELF_EXCLUDED') {
    return 'SELF_EXCLUDED';
  }

  if (
    status === PlayerStatus.TIMED_OUT ||
    status === 'TIMED_OUT' ||
    status === 'TIMEOUT'
  ) {
    return 'TIMEOUT';
  }

  return null;
}
