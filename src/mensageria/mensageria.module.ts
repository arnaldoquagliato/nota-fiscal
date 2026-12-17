import { Global, Module } from '@nestjs/common';
import { InProcessBroker } from './in-process-broker';
import { MessageBroker } from './message-broker';
import { OutboxRelay } from './outbox-relay.service';

@Global()
@Module({
  providers: [{ provide: MessageBroker, useClass: InProcessBroker }, OutboxRelay],
  exports: [MessageBroker, OutboxRelay],
})
export class MensageriaModule {}
