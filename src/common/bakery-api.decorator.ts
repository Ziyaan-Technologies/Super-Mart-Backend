import { SetMetadata } from '@nestjs/common';

export const BAKERY_API_KEY = 'bakeryApi';

export const BakeryApi = () => SetMetadata(BAKERY_API_KEY, true);
