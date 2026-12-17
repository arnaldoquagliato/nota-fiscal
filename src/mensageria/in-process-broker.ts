import { Injectable } from '@nestjs/common';
import { MessageBroker, MessageHandler } from './message-broker';

/**
 * Broker em memória. `publish` só resolve depois que todos os assinantes
 * terminam, o que deixa os testes determinísticos. Se um assinante falha,
 * `publish` rejeita: num broker real isso equivale a não confirmar (nack)
 * e a mensagem seria reentregue.
 */
@Injectable()
export class InProcessBroker extends MessageBroker {
  private readonly handlers = new Map<string, MessageHandler[]>();

  async publish(topico: string, mensagem: unknown): Promise<void> {
    const assinantes = this.handlers.get(topico) ?? [];
    // Cada assinante recebe uma cópia, como se a mensagem tivesse sido serializada.
    await Promise.all(assinantes.map((h) => h(structuredClone(mensagem))));
  }

  subscribe<T>(topico: string, handler: MessageHandler<T>): void {
    const lista = this.handlers.get(topico) ?? [];
    lista.push(handler as MessageHandler);
    this.handlers.set(topico, lista);
  }
}
