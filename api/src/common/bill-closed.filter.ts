import { ArgumentsHost, BadRequestException, Catch } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { QueryFailedError } from 'typeorm';

@Catch(QueryFailedError)
export class BillClosedFilter extends BaseExceptionFilter {
  catch(e: QueryFailedError, host: ArgumentsHost) {
    super.catch(e.message.includes('BILL_CLOSED') ? new BadRequestException('الفاتورة مقفولة، لازم حد معاه صلاحية يفتحها الأول') : e, host);
  }
}
