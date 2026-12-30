import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { Role } from './role.enum';

@Entity('user_groups')
export class UserGroup {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', unique: true })
  nameAr: string;

  @Column({ type: 'varchar' })
  nameEn: string;

  // نوع الحساب اللي بيعتمد عليه @Roles في باقي النظام
  @Column({ type: 'varchar' })
  role: Role;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  permissions: string[];
}
