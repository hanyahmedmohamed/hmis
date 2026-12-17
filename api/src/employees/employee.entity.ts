import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../users/user.entity';

@Entity('employees')
export class Employee {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // الكود الوظيفي (بصمة/كارت)
  @Column({ unique: true })
  code: string;

  @Column()
  fullName: string;

  @Column()
  department: string;

  @Column()
  jobTitle: string;

  @OneToOne(() => User, { nullable: true, eager: true, onDelete: 'SET NULL' })
  @JoinColumn()
  user: User | null;

  @Column({ default: true })
  isActive: boolean;

  @OneToMany(() => WorkSchedule, (s) => s.employee, { eager: true, cascade: true })
  schedule: WorkSchedule[];

 @Column({ default: false })
  overtimeEnabled: boolean;

  @Column({ type: 'int', default: 0, select: false })
  baseSalary: number;

  @CreateDateColumn()
  createdAt: Date;
}



@Entity('work_schedules')
@Unique(['employee', 'dayOfWeek'])
export class WorkSchedule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Employee, (e) => e.schedule, { onDelete: 'CASCADE' })
  employee: Employee;

  // 0 = الأحد ... 6 = السبت
  @Column({ type: 'int' })
  dayOfWeek: number;

  @Column({ type: 'time' })
  startTime: string;

  @Column({ type: 'time' })
  endTime: string;

  // فترة السماح بالدقائق قبل ما يتحسب تأخير
  @Column({ type: 'int', default: 0 })
  graceMinutes: number;
}


