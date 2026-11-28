import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import { Logger, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import depthLimit from 'graphql-depth-limit';

import { PrismaService } from '../../libs/database/postgres/prisma.service';
import { RateLimitModule } from '../../libs/rate-limit/rate-limit.module';
import { PostsModule } from '../feed-service/posts/posts.module';
import type { AuthenticatedRequest } from '../identity-service/auth/session/session.types';
import { PeopleModule } from '../profile-service/people/people.module';
import { RelationshipsModule } from '../relationship-service/relationships/relationships.module';
import { RelationshipsService } from '../relationship-service/relationships/relationships.service';
import { createGraphqlLoaders } from './loaders/graphql-loaders';
import { PersonResolver } from './resolvers/person.resolver';
import { PostResolver } from './resolvers/post.resolver';
import { SearchResolver } from './resolvers/search.resolver';
import {
  createGraphqlSafetyPlugin,
  GRAPHQL_MAX_DEPTH,
  GraphqlRateLimitService,
} from './safety/graphql-safety';
import { PersistedQueryMiddleware } from './safety/persisted-query.middleware';

const gqlLogger = new Logger('GraphQL');

@Module({
  imports: [
    RateLimitModule,
    PostsModule,
    PeopleModule,
    RelationshipsModule,
    GraphQLModule.forRootAsync<ApolloDriverConfig>({
      driver: ApolloDriver,
      imports: [RelationshipsModule],
      inject: [PrismaService, RelationshipsService],
      useFactory: (prisma: PrismaService, relationships: RelationshipsService): Omit<ApolloDriverConfig, 'driver'> => ({
        path: '/api/graphql',
        autoSchemaFile: true,
        sortSchema: true,
        playground: false,
        introspection: process.env.NODE_ENV !== 'production',
        status400ForVariableCoercionErrors: true,
        validationRules: [depthLimit(GRAPHQL_MAX_DEPTH)],
        plugins: [createGraphqlSafetyPlugin(gqlLogger)] as ApolloDriverConfig['plugins'],
        context: ({ req, res }: { req: AuthenticatedRequest; res: unknown }) => ({
          req,
          res,
          loaders: createGraphqlLoaders(prisma, relationships, req?.auth?.userId ?? null),
        }),
      }),
    }),
  ],
  providers: [GraphqlRateLimitService, SearchResolver, PostResolver, PersonResolver],
})
export class GraphqlApiModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(PersistedQueryMiddleware).forRoutes('/api/graphql');
  }
}
