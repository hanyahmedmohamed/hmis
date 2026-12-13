import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Doctor } from '../doctors/doctor.entity';
import { Patient } from '../patients/patient.entity';

export enum UnitStatus {
  Available = 'available',
  Reserved = 'reserved',
  Transfused = 'transfused',
  Discarded = 'discarded',
}

@Entity('blood_units')
@Index(['bloodType', 'status', 'expiryDate'])
export class BloodUnit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  bagNumber: string;

  @Column({ type: 'varchar', length: 3 })
  bloodType: string;

  @Column({ type: 'date' })
  expiryDate: string;

  @Column({ type: 'enum', enum: UnitStatus, default: UnitStatus.Available })
  status: UnitStatus;

  @ManyToOne(() => BloodRequest, (r) => r.units, { nullable: true })
  request: BloodRequest | null;

  @CreateDateColumn()
  receivedAt: Date;
}

export enum RequestStatus {
  Pending = 'pending',
  Reserved = 'reserved',
  Transfused = 'transfused',
  Cancelled = 'cancelled',
}

@Entity('blood_requests')
export class BloodRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Patient, { eager: true })
  patient: Patient;

  @ManyToOne(() => Doctor, { eager: true })
  doctor: Doctor;

  @Column({ type: 'varchar', length: 3 })
  patientBloodType: string;

  @Column({ type: 'int' })
  unitsRequested: number;

  @Column({ type: 'enum', enum: RequestStatus, default: RequestStatus.Pending })
  status: RequestStatus;

  @OneToMany(() => BloodUnit, (u) => u.request, { eager: true })
  units: BloodUnit[];

  @CreateDateColumn()
  createdAt: Date;
}
