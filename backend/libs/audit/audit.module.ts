import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';

/**
 * Global so any feature module can inject AuditService without importing this
 * one - the same pattern PrismaModule uses. Must still be imported once in
 * AppModule to enter the module graph.
 */
@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
