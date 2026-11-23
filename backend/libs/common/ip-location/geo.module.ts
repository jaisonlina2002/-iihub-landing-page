import { Module } from '@nestjs/common';

import { GeoLocationService } from './geo-location.service';

/** Offline city lookup for sessions and sign-ins (see GeoLocationService). */
@Module({
  providers: [GeoLocationService],
  exports: [GeoLocationService],
})
export class GeoModule {}
