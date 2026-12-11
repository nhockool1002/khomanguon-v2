import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class WatermarkPresetDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,64}$/)
  id: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name: string;

  @Matches(/^[0-9a-f-]{36}\.png$/)
  watermarkId: string;

  @IsNumber()
  @Min(0)
  @Max(1)
  x: number;

  @IsNumber()
  @Min(0)
  @Max(1)
  y: number;

  @IsNumber()
  @Min(0.02)
  @Max(1)
  scale: number;

  @IsNumber()
  @Min(0.05)
  @Max(1)
  opacity: number;

  @IsNumber()
  @Min(0)
  @Max(0.25)
  margin: number;
}

export class WatermarkAutoApplyDto {
  @IsBoolean()
  enabled: boolean;

  @IsOptional()
  @IsString()
  presetId: string | null;
}

export class UpdateWatermarkConfigDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => WatermarkPresetDto)
  presets: WatermarkPresetDto[];

  @ValidateNested()
  @Type(() => WatermarkAutoApplyDto)
  autoApply: WatermarkAutoApplyDto;
}
