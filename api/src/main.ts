import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { BillClosedFilter } from './common/bill-closed.filter';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new BillClosedFilter(app.get(HttpAdapterHost).httpAdapter));
  app.enableCors({ origin: 'http://localhost:5173' });
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();