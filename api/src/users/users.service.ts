
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './user.entity';
import { Role } from './role.enum';
import { ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
@Injectable()
export class UsersService implements OnModuleInit {
  constructor(
    @InjectRepository(User) private repo: Repository<User>,
    private config: ConfigService,
  ) {}

  async onModuleInit() {
    try {
      if ((await this.count()) === 0) {
        await this.create({
          email: this.config.get<string>('ADMIN_EMAIL') ?? 'admin@hmis.local',
          fullName: 'System Admin',
          password: this.config.getOrThrow<string>('ADMIN_PASSWORD'),
          role: Role.Admin,
        });
        console.log('تم إنشاء حساب الأدمن');
      }
    } catch (err) {
      if (!(err instanceof ConflictException)) throw err;
    }
  }

  async create(data: { email: string; fullName: string; password: string; role?: Role }) {
    const email = data.email.toLowerCase();
    const exists = await this.repo.findOne({ where: { email } });
    if (exists) throw new ConflictException('البريد الإلكتروني مستخدم بالفعل');

    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = this.repo.create({
      email,
      fullName: data.fullName,
      passwordHash,
      role: data.role,
    });
    const saved = await this.repo.save(user);
    const { passwordHash: _omit, ...result } = saved;
    return result;
  }

  findByLoginWithPassword(login: string) {
    return this.repo
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.username = :login OR u.email = :login', { login: login.toLowerCase() })
      .getOne();
  }

  findById(id: string) {
    return this.repo.findOne({ where: { id }, relations: { groups: true } });
  }

  // الموظف الموقوف في شؤون الموظفين حسابه مايدخلش (ماعدا مدير النظام عشان مايتقفلش برة)
  async canSignIn(user: Pick<User, 'id' | 'role' | 'isActive'>) {
    if (!user.isActive) return false;
    if (user.role === Role.Admin) return true;
    const rows = await this.repo.query(
      `SELECT 1 FROM "employees" WHERE "userId" = $1 AND NOT "isActive"`,
      [user.id],
    );
    return rows.length === 0;
  }

   async setRefreshHash(id: string, hash: string | null) {
    await this.repo.update(id, { refreshTokenHash: hash });
  }

  findByIdWithRefresh(id: string) {
    return this.repo
      .createQueryBuilder('u')
      .addSelect('u.refreshTokenHash')
      .where('u.id = :id', { id })
      .getOne();
  }


   list() {
    return this.repo.find({ order: { createdAt: 'ASC' } });
  }

  async setPermissions(id: string, permissions: string[]) {
    const user = await this.repo.findOne({ where: { id } });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    await this.repo.update(id, { permissions: [...new Set(permissions)] });
    return this.repo.findOne({ where: { id } });
  }

  count() {
    
    return this.repo.count();
  }
}