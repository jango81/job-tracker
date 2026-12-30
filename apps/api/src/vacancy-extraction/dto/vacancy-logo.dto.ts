import { ApiProperty } from '@nestjs/swagger';

/**
 * Company logo found on the vacancy page. Nothing is saved yet: the logo waits 24 hours, so
 * that it can be attached when the application is created with `logoDraftId`.
 */
export class VacancyLogoDto {
  /** Id of the waiting logo. Send it as `logoDraftId` when creating the application. */
  @ApiProperty({
    type: String,
    format: 'uuid',
    description:
      'Id of the waiting logo. Send it as `logoDraftId` when creating the application, within 24 hours. The logo belongs to the user who asked for the extraction.',
    example: '6f1c2b8e-3d4a-4e5f-9a7b-1c2d3e4f5a6b',
  })
  draftId: string;

  /** The logo image as a data URL, for showing it before the save. */
  @ApiProperty({
    type: String,
    description:
      'The logo as a WebP image in a `data:image/webp;base64,` URL, at most 128 pixels wide and high. Show it as an image only.',
    example:
      'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=',
  })
  dataUrl: string;
}
