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

@Entity('lab_tests')
export class LabTest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  name: string;

  @Column({ type: 'varchar', default: '' })
  unit: string;

  // المدى الطبيعي (اختياري)
  @Column({ type: 'numeric', precision: 12, scale: 3, nullable: true })
  refMin: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 3, nullable: true })
  refMax: string | null;
}

export enum LabOrderStatus {
  Ordered = 'ordered',
  Completed = 'completed',
  Cancelled = 'cancelled',
}

@Entity('lab_orders')
export class LabOrder {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Patient, { eager: true })
  patient: Patient;

  @ManyToOne(() => Doctor, { eager: true, nullable: true })
  doctor: Doctor;

  @OneToMany(() => LabOrderItem, (i) => i.order, { cascade: true, eager: true })
  items: LabOrderItem[];

  @Column({ type: 'enum', enum: LabOrderStatus, default: LabOrderStatus.Ordered })
  status: LabOrderStatus;

  // false = مستني الدفع، مش بيظهر للمعمل
  @Column({ type: 'boolean', default: true })
  released: boolean;

  @CreateDateColumn()
  createdAt: Date;
}

@Entity('lab_order_items')
export class LabOrderItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => LabOrder, (o) => o.items, { onDelete: 'CASCADE' })
  order: LabOrder;

  @ManyToOne(() => LabTest, { eager: true })
  test: LabTest;

  // النتيجة (فاضية لحد ما الفني يسجّلها)
  @Column({ type: 'numeric', precision: 12, scale: 3, nullable: true })
  value: string | null;

  // لقطة من المدى الطبيعي وقت تسجيل النتيجة
  @Column({ type: 'numeric', precision: 12, scale: 3, nullable: true })
  refMin: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 3, nullable: true })
  refMax: string | null;

  // true لو القيمة خارج المدى
  @Column({ type: 'boolean', default: false })
  abnormal: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  resultAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  enteredBy: string | null;
}