import { ConflictException, Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './user.entity';
import { Role } from './role.enum';

@Injectable()
export class UsersService implements OnModuleInit {
  constructor(@InjectRepository(User) private repo: Repository<User>) {}


async onModuleInit() {
    try {
      if ((await this.count()) === 0) {
        await this.create({
          email: 'admin@hmis.local',
          fullName: 'System Admin',
          password: 'Admin@12345',
          role: Role.Admin,
        });
        console.log('تم إنشاء حساب الأدمن: admin@hmis.local');
      }
    } catch {
      // الأدمن موجود بالفعل، مفيش مشكلة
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

  findByEmailWithPassword(email: string) {
    return this.repo
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.email = :email', { email: email.toLowerCase() })
      .getOne();
  }

  findById(id: string) {
    return this.repo.findOne({ where: { id } });
  }

  count() {
    return this.repo.count();
  }
}