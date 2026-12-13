import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Doctor } from '../doctors/doctor.entity';
import { Patient } from '../patients/patient.entity';

@Entity('drugs')
export class Drug {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  name: string;

  // الوحدة: علبة، شريط، أمبول...
  @Column({ default: 'علبة' })
  unit: string;

  // حد إعادة الطلب: لو المخزون أقل منه يظهر تنبيه
  @Column({ type: 'int', default: 10 })
  reorderLevel: number;

  @OneToMany(() => DrugBatch, (b) => b.drug)
  batches: DrugBatch[];

  @CreateDateColumn()
  createdAt: Date;
}

@Entity('drug_batches')
export class DrugBatch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Drug, (d) => d.batches, { eager: true, onDelete: 'CASCADE' })
  drug: Drug;

  @Column()
  batchNumber: string;

  @Column({ type: 'int' })
  quantity: number;

  @Column({ type: 'date' })
  expiryDate: string;

  @CreateDateColumn()
  receivedAt: Date;
}

export enum PrescriptionStatus {
  Pending = 'pending',
  Dispensed = 'dispensed',
  Cancelled = 'cancelled',
}

@Entity('prescriptions')
export class Prescription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Patient, { eager: true })
  patient: Patient;

  @ManyToOne(() => Doctor, { eager: true })
  doctor: Doctor;

  @OneToMany(() => PrescriptionItem, (i) => i.prescription, {
    cascade: true,
    eager: true,
  })
  items: PrescriptionItem[];

  @Column({
    type: 'enum',
    enum: PrescriptionStatus,
    default: PrescriptionStatus.Pending,
  })
  status: PrescriptionStatus;

  @Column({ type: 'timestamptz', nullable: true })
  dispensedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}

@Entity('prescription_items')
export class PrescriptionItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Prescription, (p) => p.items, { onDelete: 'CASCADE' })
  prescription: Prescription;

  @ManyToOne(() => Drug, { eager: true })
  drug: Drug;

  @Column({ type: 'int' })
  quantity: number;

  @Column({ type: 'varchar', nullable: true })
  instructions: string | null;
}