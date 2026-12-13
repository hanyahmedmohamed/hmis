import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Patient } from '../patients/patient.entity';

export enum BedType {
  General = 'general',
  SemiDeluxe = 'semi_deluxe',
  Deluxe = 'deluxe',
}

export enum BedStatus {
  Available = 'available',
  Occupied = 'occupied',
  Maintenance = 'maintenance',
}

@Entity('wards')
export class Ward {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  name: string;

  @OneToMany(() => Bed, (b) => b.ward)
  beds: Bed[];

  @CreateDateColumn()
  createdAt: Date;
}

@Entity('beds')
@Index(['ward', 'number'], { unique: true })
export class Bed {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Ward, (w) => w.beds, { eager: true, onDelete: 'CASCADE' })
  ward: Ward;

  @Column()
  number: string;

  @Column({ type: 'enum', enum: BedType, default: BedType.General })
  type: BedType;

  @Column({ type: 'enum', enum: BedStatus, default: BedStatus.Available })
  status: BedStatus;
}

@Entity('bed_rates')
export class BedRate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'enum', enum: BedType, unique: true })
  type: BedType;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  dailyRate: string;
}

@Entity('admissions')
// المريض الواحد ميبقاش عنده غير دخول مفتوح واحد، والسرير كمان
@Index('uq_open_admission_patient', ['patient'], {
  unique: true,
  where: '"dischargedAt" IS NULL',
})
@Index('uq_open_admission_bed', ['bed'], {
  unique: true,
  where: '"dischargedAt" IS NULL',
})
export class Admission {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Patient, { eager: true })
  patient: Patient;

  @ManyToOne(() => Bed, { eager: true })
  bed: Bed;

  @Column({ type: 'varchar', nullable: true })
  reason: string | null;

  // سعر اليوم وقت الدخول (بيتحدّث لو اتعمل تحويل لسرير بنوع تاني)
  @Column({ type: 'numeric', precision: 12, scale: 2 })
  dailyRate: string;

  // تكلفة الإقامة اللي اتحسبت على أسرّة سابقة قبل أي تحويل
  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  accruedCharge: string;

  // وقت بداية الفترة الحالية على السرير الحالي
  @Column({ type: 'timestamptz' })
  currentSince: Date;

  @Column({ type: 'timestamptz' })
  admittedAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  dischargedAt: Date | null;
}