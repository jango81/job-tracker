import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { IsWebLink } from '@/common/decorators/is-web-link.decorator.js';
import { APPLICATION_LIMITS } from '../../applications/applications.constants.js';
import { ExtractionLanguage } from '../enums/extraction-language.enum.js';

/**
 * Body of `POST /api/v1/applications/extract`. Only the link and the language are accepted;
 * any other field is rejected by the global validation pipe.
 */
export class ExtractVacancyDto {
  /**
   * Link to the vacancy page: an absolute `http` or `https` URL without credentials. The page
   * is read by the server, which refuses internal addresses and respects `robots.txt`.
   */
  @ApiProperty({
    type: String,
    format: 'uri',
    maxLength: APPLICATION_LIMITS.vacancyUrlMaxLength,
    example: 'https://jobs.example.com/backend-developer',
  })
  @IsWebLink(APPLICATION_LIMITS.vacancyUrlMaxLength)
  url: string;

  /** Language of `notes`. `company` and `role` stay as written on the page. */
  @ApiPropertyOptional({
    enum: ExtractionLanguage,
    default: ExtractionLanguage.ENGLISH,
    description: 'Language of `notes`. Defaults to `en`.',
  })
  @IsOptional()
  @IsEnum(ExtractionLanguage)
  language?: ExtractionLanguage;
}
