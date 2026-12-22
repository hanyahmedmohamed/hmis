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

export enum Modality {
  XRay = 'xray',
  CT = 'ct',
  MRI = 'mri',
  Ultrasound = 'ultrasound',
}

export enum RadOrderStatus {
  Ordered = 'ordered',
  Reported = 'reported',
  Cancelled = 'cancelled',
}

@Entity('radiology_orders')
export class RadiologyOrder {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Patient, { eager: true })
  patient: Patient;

  @ManyToOne(() => Doctor, { eager: true, nullable: true })
  doctor: Doctor;

  @Column({ type: 'enum', enum: Modality })
  modality: Modality;

  // منطقة الجسم: صدر، ركبة...
  @Column()
  bodyPart: string;

  @Column({ type: 'varchar', nullable: true })
  clinicalNotes: string | null;

  @Column({
    type: 'enum',
    enum: RadOrderStatus,
    default: RadOrderStatus.Ordered,
  })
  status: RadOrderStatus;

  // false = مستني الدفع، مش بيظهر للأشعة
  @Column({ type: 'boolean', default: true })
  released: boolean;

  @OneToMany(() => RadiologyImage, (i) => i.order, { eager: true })
  images: RadiologyImage[];

  @Column({ type: 'text', nullable: true })
  findings: string | null;

  @Column({ type: 'text', nullable: true })
  impression: string | null;

  @Column({ type: 'varchar', nullable: true })
  reportedBy: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  reportedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}

@Entity('radiology_images')
export class RadiologyImage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => RadiologyOrder, (o) => o.images, { onDelete: 'CASCADE' })
  order: RadiologyOrder;

  // الاسم على القرص (عشوائي)، والاسم الأصلي للعرض بس
  @Column()
  storedName: string;

  @Column()
  originalName: string;

  @Column()
  mimeType: string;

  @Column({ type: 'int' })
  size: number;

  @CreateDateColumn()
  uploadedAt: Date;
}