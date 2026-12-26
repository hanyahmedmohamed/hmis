import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Patient } from '../patients/patient.entity';
import type { Segment } from './stay';

export interface OperationSnapshot {
  services?: { serviceId: string; qty: number }[];
  serviceId: string;
  name: string;
  priceCents: number;
  category?: string;
  feeCents?: number; // الخدمة الطبية، من ضمن priceCents
  stayDays: number;
  addedAt?: string; // يوم العملية
  suppliesLimit: string;
  drugsLimit: string;
}

export enum BedStatus {
  Available = 'available',
  Occupied = 'occupied',
  Maintenance = 'maintenance',
}

@Entity('floors')
export class Floor {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  name: string;
}

// نوع الإقامة: سعر اليوم بتاعه جاي من الخدمة المربوطة بيه في قوايم الأسعار
@Entity('accommodation_types')
export class AccommodationType {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  name: string;

  @Column({ type: 'uuid' })
  serviceId: string;
}

@Entity('rooms')
export class Room {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @ManyToOne(() => Floor, { eager: true })
  @JoinColumn({ name: 'floorId' })
  floor: Floor;

  @ManyToOne(() => AccommodationType, { eager: true })
  @JoinColumn({ name: 'typeId' })
  type: AccommodationType;
}

@Entity('beds')
export class Bed {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Room, { eager: true })
  @JoinColumn({ name: 'roomId' })
  room: Room;

  @Column()
  number: string;

  @Column({ type: 'enum', enum: BedStatus, default: BedStatus.Available })
  status: BedStatus;
}

@Entity('admissions')
// المريض الواحد ميبقاش عنده غير دخول مفتوح واحد، والسرير كمان
@Index('uq_open_admission_patient', ['patient'], { unique: true, where: '"dischargedAt" IS NULL' })
@Index('uq_open_admission_bed', ['bed'], { unique: true, where: '"dischargedAt" IS NULL' })
export class Admission {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Patient, { eager: true })
  patient: Patient;

  @ManyToOne(() => Bed, { eager: true })
  bed: Bed;

  @Column({ type: 'varchar', nullable: true })
  reason: string | null;

  // الشركة اللي بيتحاسب على قايمتها (فاضي = القايمة الأساسية)
  @Column({ type: 'uuid', nullable: true })
  companyId: string | null;

  @Column({ type: 'uuid', nullable: true })
  listId: string | null;

  // العملية وحدودها متثبّتة وقت الدخول
  @Column({ type: 'jsonb', nullable: true })
  operation: OperationSnapshot[] | null;

  // إجمالي بنود اليوم الواحد على السرير الحالي
  @Column({ type: 'numeric', precision: 12, scale: 2 })
  dailyRate: string;

  // رصيد من تحويلات اتعملت بالنظام القديم
  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  accruedCharge: string;

  // أسعار وخدمات كل فترة متثبّتة وقت الدخول/التحويل
  @Column({ type: 'jsonb', nullable: true })
  segments: Segment[] | null;

  @Column({ type: 'timestamptz' })
  currentSince: Date;

  @Column({ type: 'timestamptz' })
  admittedAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  dischargedAt: Date | null;
}
