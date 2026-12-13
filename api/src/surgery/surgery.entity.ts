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

export enum Anesthesia {
  None = 'none',
  Local = 'local',
  Spinal = 'spinal',
  General = 'general',
}

export enum SurgeryStatus {
  Scheduled = 'scheduled',
  InProgress = 'in_progress',
  Completed = 'completed',
  Cancelled = 'cancelled',
}

export enum TheatreStatus {
  Active = 'active',
  Maintenance = 'maintenance',
}

@Entity('theatres')
export class Theatre {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  name: string;

  @Column({ type: 'enum', enum: TheatreStatus, default: TheatreStatus.Active })
  status: TheatreStatus;
}

@Entity('surgeries')
@Index(['theatre', 'startsAt'])
@Index(['surgeon', 'startsAt'])
export class Surgery {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Patient, { eager: true })
  patient: Patient;

  @ManyToOne(() => Doctor, { eager: true })
  surgeon: Doctor;

  @ManyToOne(() => Theatre, { eager: true })
  theatre: Theatre;

  @Column()
  procedure: string;

  @Column({ type: 'timestamptz' })
  startsAt: Date;

  @Column({ type: 'timestamptz' })
  endsAt: Date;

  @Column({ type: 'enum', enum: Anesthesia, default: Anesthesia.None })
  anesthesia: Anesthesia;

  @Column({ type: 'enum', enum: SurgeryStatus, default: SurgeryStatus.Scheduled })
  status: SurgeryStatus;

  // قائمة الفحص قبل العملية
  @Column({ default: false })
  checkIdentity: boolean;

  @Column({ default: false })
  checkConsent: boolean;

  @Column({ default: false })
  checkFasting: boolean;

  @Column({ default: false })
  checkSiteMarked: boolean;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn()
  createdAt: Date;
}