import { LogoImageType } from '@/vacancy-extraction/logo/enums/logo-image-type.enum.js';
import type { LogoImage } from '@/vacancy-extraction/logo/interfaces/logo-image.interface.js';
import type { LogoImageLoader } from '@/vacancy-extraction/logo/logo-image-loader.js';

/** The image every fake download gives. */
export const FAKE_LOGO: LogoImage = {
  bytes: Buffer.from('fake logo bytes'),
  type: LogoImageType.PNG,
};

/** A `LogoImageLoader` double: no network, every download gives `FAKE_LOGO`. */
export class FakeLogoImageLoader implements Pick<LogoImageLoader, 'loadFirst'> {
  /** {@inheritDoc LogoImageLoader.loadFirst} */
  async loadFirst(
    _urls: readonly string[],
    _signal: AbortSignal,
  ): Promise<LogoImage | undefined> {
    return FAKE_LOGO;
  }
}
