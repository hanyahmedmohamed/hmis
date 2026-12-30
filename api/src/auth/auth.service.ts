import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID, timingSafeEqual } from 'crypto';
import { User } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private config: ConfigService,
  ) {}

  private async issueTokens(user: Pick<User, 'id' | 'email' | 'role'>) {
    const payload = { sub: user.id, email: user.email, role: user.role };
    const accessToken = await this.jwtService.signAsync(payload);
    const refreshToken = await this.jwtService.signAsync(
      { sub: user.id, jti: randomUUID() },
      {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
        expiresIn: 7 * 24 * 60 * 60, // 7 أيام بالثواني
      },
    );
    await this.usersService.setRefreshHash(user.id, sha256(refreshToken));
    return { accessToken, refreshToken };
  }

  async login(dto: LoginDto) {
    const user = await this.usersService.findByLoginWithPassword(dto.username);
    if (!user || !(await this.usersService.canSignIn(user))) {
      throw new UnauthorizedException('اسم المستخدم أو الباسورد غلط');
    }
    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('اسم المستخدم أو الباسورد غلط');

    return {
      ...(await this.issueTokens(user)),
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    };
  }

  async refresh(refreshToken: string) {
    let sub: string;
    try {
      const p = await this.jwtService.verifyAsync<{ sub: string }>(
        refreshToken,
        { secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET') },
      );
      sub = p.sub;
    } catch {
      throw new UnauthorizedException();
    }

    const user = await this.usersService.findByIdWithRefresh(sub);
    if (!user || !(await this.usersService.canSignIn(user)) || !user.refreshTokenHash) {
      throw new UnauthorizedException();
    }
    const match = safeEqual(sha256(refreshToken), user.refreshTokenHash);
    if (!match) {
      // توكن قديم أو مسروق: نقفل الجلسة بالكامل
      await this.usersService.setRefreshHash(user.id, null);
      throw new UnauthorizedException();
    }
    return this.issueTokens(user);
  }

  async logout(userId: string) {
    await this.usersService.setRefreshHash(userId, null);
    return { ok: true };
  }
}