import {
  IsArray,
  IsDefined,
  IsInt,
  IsNumber,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class IntegrationValidateTimeDto {
  @IsDefined()
  @IsNumber()
  time: number;

  // the UTC weekday of the slot (0 is Sunday); without it the slot is every day
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(6)
  day?: number;

  // minutes after `time` a post may land on, at random; without it the exact time
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(720)
  window?: number;
}
export class IntegrationTimeDto {
  @Type(() => IntegrationValidateTimeDto)
  @IsArray()
  @IsDefined()
  @ValidateNested({ each: true })
  time: IntegrationValidateTimeDto[];
}
