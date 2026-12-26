import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Appointment } from '../appointments/appointment.entity';
import { Patient } from '../patients/patient.entity';

export enum InvoiceStatus {
  Unpaid = 'unpaid',
  Partial = 'partial',
  Paid = 'paid',
  Void = 'void',
}

@Entity('invoices')
export class Invoice {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // رقم الفاتورة، بيتولّد تلقائي
  @Column({ unique: true })
  number: string;

  @ManyToOne(() => Patient, { eager: true })
  patient: Patient;

  @ManyToOne(() => Appointment, { nullable: true })
  appointment: Appointment | null;

  @OneToMany(() => InvoiceItem, (i) => i.invoice, { cascade: true, eager: true })
  items: InvoiceItem[];

  @OneToMany(() => Payment, (p) => p.invoice, { eager: true })
  payments: Payment[];

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  total: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  paid: string;

  @Column({ type: 'enum', enum: InvoiceStatus, default: InvoiceStatus.Unpaid })
  status: InvoiceStatus;

  @Column({ type: 'varchar', nullable: true })
  insurerName: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  insurerShare: string;

  @CreateDateColumn()
  createdAt: Date;
}

@Entity('invoice_items')
export class InvoiceItem {
  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  companyShare: string | null;

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Invoice, (i) => i.items, { onDelete: 'CASCADE' })
  invoice: Invoice;

  @Column()
  description: string;

  @Column({ type: 'int' })
  quantity: number;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  unitPrice: string;
}

@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Invoice, (i) => i.payments, { onDelete: 'CASCADE' })
  invoice: Invoice;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount: string;

  @Column({ type: 'varchar', default: 'cash' })
  method: string;

  @CreateDateColumn()
  paidAt: Date;
}
