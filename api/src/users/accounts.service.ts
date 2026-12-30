import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { DataSource, EntityManager, In } from 'typeorm';
import { AccountDto, GroupDto } from './dto/account.dto';
import { UserGroup } from './user-group.entity';
import { User } from './user.entity';
import { primaryRole } from './primary-role';
import { Role } from './role.enum';

// لو المستخدم من غير بريد بنعمل له معرّف داخلي، ومش بيظهر في الشاشة
const NO_EMAIL = '@no-email.local';

const isDuplicate = (e: any) => e?.code === '23505' || e?.driverError?.code === '23505';

@Injectable()
export class AccountsService {
  constructor(private db: DataSource) {}

  list() {
    return this.db.query(
      `SELECT u."id", u."username", u."nameEn", COALESCE(u."nameAr", u."fullName") AS "nameAr",
              u."isActive", u."permissions",
              ARRAY(SELECT m."groupId"::text FROM "user_group_members" m WHERE m."userId" = u."id") AS "groupIds",
              CASE WHEN u."contactEmail" IS NULL AND u."email" NOT LIKE '%' || $1 AND u."username" IS NULL
                   THEN u."email" ELSE u."contactEmail" END AS "email",
              u."email" AS "loginEmail", u."phone", u."notes",
              e."code" AS "employeeCode", e."isActive" AS "employeeActive"
       FROM "users" u
       LEFT JOIN "employees" e ON e."userId" = u."id"
       ORDER BY u."createdAt"`,
      [NO_EMAIL],
    );
  }

  employees() {
    return this.db.query(
      `SELECT "code", "fullName", "userId", "isActive",
              concat_ws(' ', profile->>'firstEn', profile->>'middleEn', profile->>'lastEn', profile->>'familyEn') AS "nameEn"
       FROM "employees" ORDER BY "fullName"`,
    );
  }

  async save(id: string | null, dto: AccountDto, currentUserId: string) {
    const username = dto.username.toLowerCase();
    const contactEmail = dto.email?.trim().toLowerCase() || null;
    if (!id && !dto.password) throw new BadRequestException('كلمة المرور مطلوبة');

    try {
      return await this.db.transaction(async (m) => {
        const groups = await m.findBy(UserGroup, { id: In(dto.groupIds) });
        if (groups.length !== dto.groupIds.length) throw new BadRequestException('مجموعة المستخدم غير موجودة');
        const role = primaryRole(groups);

        const existing = id ? await m.findOne(User, { where: { id } }) : null;
        if (id && !existing) throw new NotFoundException('المستخدم غير موجود');
        if (id === currentUserId && (!dto.isActive || role !== Role.Admin)) {
          throw new BadRequestException('مينفعش توقف حسابك أو تشيل عنه صلاحية مدير النظام');
        }

        // اسم المستخدم ميتكررش مع بريد دخول حد تاني
        const [clash] = await m.query(
          `SELECT 1 FROM "users" WHERE ("username" = $1 OR ($2::text IS NOT NULL AND "email" = $2))
             AND ($3::uuid IS NULL OR "id" <> $3)`,
          [username, contactEmail, id],
        );
        if (clash) throw new ConflictException('اسم المستخدم أو البريد الإلكتروني مستخدم بالفعل');

        const values: Partial<User> = {
          username,
          nameEn: dto.nameEn.trim(),
          nameAr: dto.nameAr.trim(),
          fullName: dto.nameAr.trim(),
          contactEmail,
          phone: dto.phone?.trim() || null,
          notes: dto.notes?.trim() || null,
          isActive: dto.isActive,
          role,
          groups,
          permissions: dto.permissions,
        };
        if (dto.password) values.passwordHash = await bcrypt.hash(dto.password, 10);
        // تغيير الباسورد أو الإيقاف بيقفل الجلسة
        if (id && (dto.password || !dto.isActive)) values.refreshTokenHash = null;

        const saved = await m.save(
          User,
          m.create(User, { ...values, ...(id ? { id } : { email: contactEmail ?? username + NO_EMAIL }) }),
        );
        await this.link(m, saved.id, dto.employeeCode?.trim());
        return { id: saved.id };
      });
    } catch (e) {
      if (isDuplicate(e)) throw new ConflictException('اسم المستخدم أو البريد الإلكتروني مستخدم بالفعل');
      throw e;
    }
  }

  private async link(m: EntityManager, userId: string, code?: string) {
    let employeeId: string | null = null;
    if (code) {
      const [e] = await m.query(`SELECT "id", "userId" FROM "employees" WHERE "code" = $1 FOR UPDATE`, [code]);
      if (!e) throw new BadRequestException('رقم الموظف غير موجود في شؤون الموظفين');
      if (e.userId && e.userId !== userId) throw new ConflictException('الموظف مربوط بمستخدم آخر');
      employeeId = e.id;
    }
    await m.query(`UPDATE "employees" SET "userId" = NULL WHERE "userId" = $1`, [userId]);
    if (employeeId) await m.query(`UPDATE "employees" SET "userId" = $1 WHERE "id" = $2`, [userId, employeeId]);
  }

  groups() {
    return this.db.getRepository(UserGroup).find({ order: { nameAr: 'ASC' } });
  }

  async saveGroup(id: string | null, dto: GroupDto, currentUserId: string) {
    try {
      return await this.db.transaction(async (m) => {
        if (id) {
          if (!(await m.findOne(UserGroup, { where: { id } }))) throw new NotFoundException('المجموعة غير موجودة');
          const me = await m.findOne(User, { where: { id: currentUserId }, relations: { groups: true } });
          const after = me?.groups?.map((g) => (g.id === id ? dto.role : g.role)) ?? [];
          if (after.length && !after.includes(Role.Admin)) {
            throw new BadRequestException('دي مجموعتك، ومينفعش تشيل عنها صلاحية مدير النظام');
          }
        }
        const saved = await m.save(UserGroup, m.create(UserGroup, { ...dto, ...(id ? { id } : {}) }));
        // نوع الحساب بيتنقل لكل أعضاء المجموعة
        const members = await m.find(User, {
          where: { groups: { id: saved.id } },
          select: { id: true },
        });
        for (const { id: userId } of members) {
          const u = await m.findOneOrFail(User, { where: { id: userId }, relations: { groups: true } });
          await m.update(User, userId, { role: primaryRole(u.groups!) });
        }
        return saved;
      });
    } catch (e) {
      if (isDuplicate(e)) throw new ConflictException('اسم المجموعة مستخدم بالفعل');
      throw e;
    }
  }
}
