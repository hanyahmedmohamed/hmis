import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../users/users.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: { sub: string; email: string; role: string }) {
    const user = await this.usersService.findById(payload.sub);
    if (!user || !(await this.usersService.canSignIn(user))) {
      throw new UnauthorizedException();
    }
    return {
      id: user.id,
      email: user.email,
      username: user.username ?? user.email,
      role: user.role,
      roles: user.groups?.length ? [...new Set(user.groups.map((g) => g.role))] : [user.role],
      // صلاحيات كل المجموعات + أي صلاحيات إضافية للمستخدم نفسه
      permissions: [...new Set([...(user.groups ?? []).flatMap((g) => g.permissions), ...(user.permissions ?? [])])],
    };
  }
}