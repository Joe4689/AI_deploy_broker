import {
  IncomingWhatsappMessage,
  WhatsappHandlers,
  WhatsappLink,
  WhatsappOwner,
  WhatsappProvider,
} from './whatsapp-provider';

/**
 * Stands in for WhatsApp in tests, and in a demo without a phone. Nothing leaves this server. Messages
 * come from POST /whatsapp/simulated/*, and then take the same way as real ones.
 */
export class SimulatedProvider extends WhatsappProvider {
  private readonly handlers = new Map<string, WhatsappHandlers>();

  listSaved(): Promise<WhatsappOwner[]> {
    return Promise.resolve([]);
  }

  open(
    { userId }: WhatsappOwner,
    handlers: WhatsappHandlers,
  ): Promise<WhatsappLink> {
    this.handlers.set(userId, handlers);
    handlers.onState({ status: 'SCAN_QR', qr: 'simulated-whatsapp' });
    const stop = () => {
      this.handlers.delete(userId);
      return Promise.resolve();
    };
    return Promise.resolve({ close: stop, unlink: stop });
  }

  /** False when this user has no open connection. */
  scan(userId: string): boolean {
    const user = this.handlers.get(userId);
    user?.onState({ status: 'CONNECTED', phone: '+201000000000' });
    return user !== undefined;
  }

  deliver(userId: string, message: IncomingWhatsappMessage): boolean {
    const user = this.handlers.get(userId);
    user?.onMessage(message);
    return user !== undefined;
  }
}
