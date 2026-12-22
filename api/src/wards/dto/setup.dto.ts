import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, Min, MinLength, ValidateNested } from 'class-validator';

export class CreateFloorDto {
  @IsString() @MinLength(1) name: string;
}
export class CreateRoomDto {
  @IsUUID() floorId: string;
  @IsString() @MinLength(1) name: string;
  @IsUUID() typeId: string;
}
export class RoomTypeDto {
  @IsUUID() typeId: string;
}
export class CreateTypeDto {
  @IsUUID() serviceId: string;
  @IsOptional() @IsString() name?: string;
}
export class OperationDto {
  @IsInt() @Min(0) @Max(365) stayDays: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) suppliesLimit: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) drugsLimit: number;
}
export class TypeServiceLinkDto {
  @IsUUID() serviceId: string;
}
export class TypeServiceDto {
  @IsUUID() serviceId: string;
  @IsInt() @Min(1) @Max(100) qty: number;
}
export class TypeServicesDto {
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => TypeServiceDto)
  services: TypeServiceDto[];
}
