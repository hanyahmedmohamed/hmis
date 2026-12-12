import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('audit_logs')
@Index(['createdAt'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', nullable: true })
  userId: string | null;

  @Column({ type: 'varchar', nullable: true })
  userEmail: string | null;

  @Column({ type: 'varchar', nullable: true })
  role: string | null;

  // مثال: CREATE / UPDATE / READ / CANCEL
  @Column()
  action: string;

  // مثال: patients / doctors / appointments / invoices
  @Column()
  entity: string;

  @Column({ type: 'varchar', nullable: true })
  entityId: string | null;

  @Column()
  method: string;

  @Column()
  path: string;

  @Column({ type: 'int' })
  statusCode: number;

  @Column({ type: 'varchar', nullable: true })
  ip: string | null;

  @CreateDateColumn()
  createdAt: Date;
}