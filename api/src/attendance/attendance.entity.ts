import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Employee } from '../employees/employee.entity';

export enum OvertimeStatus {
  None = 'none',
  Pending = 'pending',
  Approved = 'approved',
  Rejected = 'rejected',
}

@Entity('attendance')
@Unique(['employee', 'shiftDate'])
export class Attendance {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Employee, { eager: true, onDelete: 'CASCADE' })
  employee: Employee;

  // تاريخ بداية الوردية بتوقيت القاهرة
  @Column({ type: 'date' })
  shiftDate: string;

  @Column({ type: 'timestamptz' })
  checkIn: Date;

  @Column({ type: 'timestamptz', nullable: true })
  checkOut: Date | null;

  @Column({ type: 'int', default: 0 })
  lateMinutes: number;

  @Column({ type: 'int', default: 0 })
  earlyLeaveMinutes: number;

  @Column({ type: 'int', default: 0 })
  overtimeMinutes: number;

  @Column({ type: 'enum', enum: OvertimeStatus, default: OvertimeStatus.None })
  overtimeStatus: OvertimeStatus;

  @Column({ type: 'varchar', nullable: true })
  recordedBy: string | null;

  @Column({ type: 'varchar', nullable: true })
  editedBy: string | null;

  @CreateDateColumn()
  createdAt: Date;
}