import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
} from 'class-validator';

// Xoá hàng loạt ảnh không dùng ("Dọn ảnh" ở Thư viện Media) — frontend chia lô <= 100 ảnh/request.
export class BulkDeleteMediaDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  paths: string[];

  @IsOptional()
  @IsString()
  storageProviderId?: string;
}
