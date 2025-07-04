import { OmitType } from '@nestjs/swagger';
import { User } from '../model/user.model';

export class UserListDto extends OmitType(User, ['password', 'refreshToken']) {}
