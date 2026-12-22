import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('patients')
export class Patient {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // رقم الملف الطبي، بيتولّد تلقائي
  @Column({ unique: true })
  mrn: string;

  @Column()
  fullName: string;

  @Column({ type: 'varchar', unique: true, nullable: true })
  nationalId: string | null;

  @Column({ type: 'date' })
  dob: string;

  @Column({ type: 'varchar', length: 1 })
  gender: string;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', nullable: true })
  address: string | null;

  
  @Column({ type: 'varchar', nullable: true })
  fullNameEn: string | null;

  @Column({ default: false })
  isVip: boolean;

  // الفئة المالية (الشركة المتعاقدة)، فاضي = نقدي
  @Column({ type: 'uuid', nullable: true })
  companyId: string | null;

  @Column({ type: 'jsonb', nullable: true })
  details: Record<string, unknown> | null;

  @Column({ type: 'text', nullable: true, select: false })
  photo: string | null;

  @CreateDateColumn()
  createdAt: Date;
  // فصيلة الدم (اختياري، بتتسجّل بعد تحليل مؤكد)
  @Column({ type: 'varchar', length: 3, nullable: true })
  bloodType: string | null;
}