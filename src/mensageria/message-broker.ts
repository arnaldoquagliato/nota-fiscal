export type MessageHandler<T = unknown> = (mensagem: T) => Promise<void>;

/**
 * Porta do barramento. Em produção seria SQS/Kafka/RabbitMQ; aqui a
 * implementação é em processo (InProcessBroker). Usada como token de DI.
 */
export abstract class MessageBroker {
  abstract publish(topico: string, mensagem: unknown): Promise<void>;
  abstract subscribe<T = unknown>(topico: string, handler: MessageHandler<T>): void;
}
