import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Doctor } from '../doctors/doctor.entity';
import { Patient } from '../patients/patient.entity';

export enum AppointmentStatus {
  Booked = 'booked',
  Completed = 'completed',
  Cancelled = 'cancelled',
}

@Entity('appointments')
@Index(['doctor', 'startsAt'])
export class Appointment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Patient, { eager: true })
  patient: Patient;

  @ManyToOne(() => Doctor, { eager: true })
  doctor: Doctor;

  @Column({ type: 'timestamptz' })
  startsAt: Date;

  @Column({ type: 'timestamptz' })
  endsAt: Date;

  @Column({
    type: 'enum',
    enum: AppointmentStatus,
    default: AppointmentStatus.Booked,
  })
  status: AppointmentStatus;

  @Column({ type: 'varchar', nullable: true })
  notes: string | null;

  // بيانات الحجز: العيادة، نوع الزيارة، التأمين والرسوم
  @Column({ type: 'jsonb', nullable: true })
  booking: Record<string, unknown> | null;

  @CreateDateColumn()
  createdAt: Date;
}