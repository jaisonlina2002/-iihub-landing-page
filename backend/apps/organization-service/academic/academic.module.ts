import { Module } from '@nestjs/common';

import { InstitutionAcademicController } from './institution-academic.controller';
import { InstitutionAcademicService } from './institution-academic.service';

/** Institution departments and courses & programmes. PrismaService is global. */
@Module({
  controllers: [InstitutionAcademicController],
  providers: [InstitutionAcademicService],
})
export class AcademicModule {}
