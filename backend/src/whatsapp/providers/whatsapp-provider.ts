/**
 * The one place that knows how WhatsApp is reached. Baileys (a linked device) is used now. Meta's
 * official Cloud API can replace it with another class here: the rest of the app sees no difference.
 */
export abstract class WhatsappProvider {
  /** Connects a user's WhatsApp. Resolves before a QR code is scanned: the state comes to the handlers. */
  abstract open(
    owner: WhatsappOwner,
    handlers: WhatsappHandlers,
  ): Promise<WhatsappLink>;

  /** Whose WhatsApp was connected when the server stopped. */
  abstract listSaved(): Promise<WhatsappOwner[]>;
}

export interface WhatsappOwner {
  brokerageId: string;
  userId: string;
}

export interface WhatsappHandlers {
  onState: (state: WhatsappState) => void;
  onMessage: (message: IncomingWhatsappMessage) => void;
}

export interface WhatsappLink {
  /** Stops here, and keeps the login for the next start. */
  close(): Promise<void>;
  /** Removes this device from the phone, and deletes the login. */
  unlink(): Promise<void>;
}

export type WhatsappState =
  | { status: 'CONNECTING' }
  | { status: 'SCAN_QR'; qr: string }
  | { status: 'CONNECTED'; phone: string | null }
  | { status: 'RECONNECTING' }
  // The connection ended for good, and nothing tries again by itself
  | { status: 'OFF'; reason: WhatsappOffReason };

export type WhatsappOffReason =
  | 'QR_EXPIRED'
  | 'LOGGED_OUT'
  | 'REFUSED_BY_WHATSAPP'
  | 'USED_ELSEWHERE'
  // WhatsApp changed, and Baileys needs an update
  | 'OUTDATED'
  | 'FAILED';

export interface IncomingWhatsappMessage {
  id: string;
  /** Written by the broker, on their phone. */
  fromMe: boolean;
  client: {
    phone: string | null;
    /** WhatsApp's own ID for a person, the only one when it hides the phone number. */
    hiddenId: string | null;
    name: string | null;
  };
  sentAt: Date;
  content:
    | { kind: 'text'; text: string }
    | {
        kind: 'voice';
        seconds: number;
        mimeType: string;
        download: () => Promise<Buffer>;
      };
}
