import { IsOptional, IsString, IsUUID } from 'class-validator';

export class AdmitDto {
  @IsUUID()
  patientId: string;

  @IsUUID()
  bedId: string;

  @IsOptional()
  @IsUUID()
  companyId?: string;

  // للمريض النقدي: قايمة الأسعار (لو فيه شركة بناخد قايمتها)
  @IsOptional()
  @IsUUID()
  listId?: string;

  @IsOptional()
  @IsUUID()
  operationId?: string;

  @IsOptional()
  @IsString()
  reason?: string;
}
