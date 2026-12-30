import { Column, CreateDateColumn, Entity, JoinTable, ManyToMany, PrimaryGeneratedColumn } from 'typeorm';
import { Role } from './role.enum';
import { UserGroup } from './user-group.entity';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  email: string;

  @Column()
  fullName: string;

  @Column({ select: false })
  passwordHash: string;

  @Column({ type: 'enum', enum: Role, default: Role.Receptionist })
  role: Role;

  @Column({ default: true })
  isActive: boolean;

   @Column({ type: 'varchar', nullable: true, select: false })
  refreshTokenHash: string | null; 

@Column({ type: 'text', array: true, default: () => "'{}'" })
  permissions: string[];

  @Column({ type: 'varchar', unique: true, nullable: true })
  username: string | null;

  @Column({ type: 'varchar', nullable: true })
  nameEn: string | null;

  @Column({ type: 'varchar', nullable: true })
  nameAr: string | null;

  // بريد التواصل. عمود email فوق ثابت لأن باقي النظام بيعرف المستخدم بيه
  @Column({ type: 'varchar', nullable: true })
  contactEmail: string | null;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @ManyToMany(() => UserGroup)
  @JoinTable({ name: 'user_group_members', joinColumn: { name: 'userId' }, inverseJoinColumn: { name: 'groupId' } })
  groups?: UserGroup[];

  @CreateDateColumn()
  createdAt: Date;
}