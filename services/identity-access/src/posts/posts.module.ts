import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';

/**
 * M2-5-PST-02: the post catalog and the credit pre-flight.
 *
 * AuthModule is imported for RbacService, whose membership lookups say which
 * organisation or institution a signed-in account administers - the same rows
 * the guards read, so there is one definition of that rule. PrismaService is
 * global and needs no import.
 */
@Module({
  imports: [AuthModule],
  controllers: [PostsController],
  providers: [PostsService],
})
export class PostsModule {}
