import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';

import { PrismaModule } from '../../../../libs/database/postgres/prisma.module';
import { jwtOptionsFromConfig } from './jwt.config';
import { SessionActivityController } from './session-activity.controller';
import { SessionService } from './session.service';

/**
 * The session store and the JWT it signs with, on their own.
 *
 * This module exists so the notifications module can take the SessionService
 * without taking the whole AuthModule. The gateway authenticates a socket by
 * asking the session service, and AuthModule registers the global guards, so
 * importing AuthModule from NotificationsModule made the dependency
 * one-way - and would have made AuthModule unable to reach NotificationsService
 * for a security alert written at sign-in.
 *
 * AuthModule re-exports this module, so every existing importer of AuthModule
 * still gets the SessionService exactly as before.
 */
@Module({
  imports: [
    PrismaModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: jwtOptionsFromConfig,
    }),
  ],
  controllers: [SessionActivityController],
  providers: [SessionService],
  exports: [SessionService, JwtModule],
})
export class SessionModule {}
