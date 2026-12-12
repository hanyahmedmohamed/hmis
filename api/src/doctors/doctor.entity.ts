import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../users/user.entity';
import { DoctorSchedule } from './doctor-schedule.entity';

@Entity('doctors')
export class Doctor {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @OneToOne(() => User, { eager: true, onDelete: 'CASCADE' })
  @JoinColumn()
  user: User;

  @Column()
  specialization: string;

  // مدة الكشف بالدقائق
  @Column({ type: 'int', default: 30 })
  slotMinutes: number;

  @OneToMany(() => DoctorSchedule, (s) => s.doctor, { cascade: true })
  schedules: DoctorSchedule[];

  @CreateDateColumn()
  createdAt: Date;
}