import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

// Giới hạn mỗi request — frontend chia lô (WatermarkModal) để hiện tiến độ và để 1 request không
// giữ kết nối quá lâu khi xử lý hàng trăm ảnh.
export const WATERMARK_MAX_ITEMS_PER_REQUEST = 20;

export class ApplyWatermarkDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(WATERMARK_MAX_ITEMS_PER_REQUEST)
  @IsString({ each: true })
  paths: string[];

  @IsOptional()
  @IsString()
  storageProviderId?: string;

  // Tên file watermark đã tải lên (GET /media/watermarks) — chỉ nhận đúng định dạng uuid.png để
  // không thể trỏ ra file khác trên đĩa.
  @Matches(/^[0-9a-f-]{36}\.png$/)
  watermarkId: string;

  // overwrite = ghi đè lên chính ảnh gốc (giữ nguyên URL); copy = tạo ảnh mới, giữ nguyên ảnh gốc.
  @IsIn(['overwrite', 'copy'])
  mode: 'overwrite' | 'copy';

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
