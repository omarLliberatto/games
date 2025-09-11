import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'is-public-api';

export const IsPublicApi = () => SetMetadata(IS_PUBLIC_KEY, true);
