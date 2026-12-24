import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'crypto';
import type { Response } from 'express';
import { mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { CreateRadOrderDto } from './dto/create-rad-order.dto';
import { ReportDto } from './dto/report.dto';
import { RadiologyService, UPLOAD_DIR } from './radiology.service';

const ALLOWED: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'application/pdf': ['.pdf'],
};

mkdirSync(UPLOAD_DIR, { recursive: true });

const uploadOptions = {
  storage: diskStorage({
    destination: UPLOAD_DIR,
    // اسم عشوائي، مش بنستخدم اسم المستخدم أبداً على القرص
    filename: (_req, file, cb) =>
      cb(null, randomUUID() + extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (
    _req: unknown,
    file: Express.Multer.File,
    cb: (err: Error | null, ok: boolean) => void,
  ) => {
    const exts = ALLOWED[file.mimetype];
    const ok = !!exts && exts.includes(extname(file.originalname).toLowerCase());
    cb(ok ? null : new BadRequestException('مسموح JPG وPNG وPDF فقط'), ok);
  },
};

@Controller()
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class RadiologyController {
  constructor(private service: RadiologyService) {}

  @Post('radiology-orders')
  @Roles(Role.Admin, Role.Doctor)
  create(@Body() dto: CreateRadOrderDto, @Req() req: { user: { email: string } }) {
    return this.service.createOrder(dto, req.user.email);
  }

  @Get('radiology-orders')
  @Roles(Role.Admin, Role.Radiologist, Role.Doctor, Role.Nurse)
  findAll(@Query('status') status?: string) {
    return this.service.findOrders(status);
  }

  @Post('radiology-orders/:id/images')
  @Roles(Role.Admin, Role.Radiologist)
  @UseInterceptors(FileInterceptor('file', uploadOptions))
  upload(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('لازم ترفع ملف');
    return this.service.addImage(id, file);
  }

  // تحميل الصورة: محمي بالتوكن والدور
  @Get('radiology-images/:id')
  @Roles(Role.Admin, Role.Radiologist, Role.Doctor, Role.Nurse)
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const { path, image } = await this.service.getImageFile(id);
    res.setHeader('Content-Type', image.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(path);
  }

  @Patch('radiology-orders/:id/report')
  @Roles(Role.Admin, Role.Radiologist)
  report(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReportDto,
    @Req() req: { user: { email: string } },
  ) {
    return this.service.report(id, dto, req.user.email);
  }

  @Patch('radiology-orders/:id/cancel')
  @Roles(Role.Admin, Role.Doctor)
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancel(id);
  }
}