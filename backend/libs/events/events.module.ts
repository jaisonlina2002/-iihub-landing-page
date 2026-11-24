import { Global, Module } from '@nestjs/common';

import { EventDispatcherWorker } from './event-dispatcher.worker';
import { EventOutboxService } from './event-outbox.service';
import { NatsEventPublisher } from './event-publisher';
import { ProcessedEventsService } from './processed-events.service';

/**
 * Events between services: the outbox (EventOutboxService.add inside your
 * transaction), idempotent consumers (ProcessedEventsService.once) and the
 * dispatcher that publishes the outbox to NATS JetStream. Global, so any
 * service module can inject the outbox.
 */
@Global()
@Module({
  providers: [EventOutboxService, NatsEventPublisher, ProcessedEventsService, EventDispatcherWorker],
  exports: [EventOutboxService, ProcessedEventsService],
})
export class EventsModule {}
