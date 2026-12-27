# 13. Live WhatsApp messages through Baileys, for the demo

**Context.** Brokers logged each client message by hand. The owner asked for real WhatsApp messages in BrokerIQ
within 5 seconds, read and scored as they arrive, with a place for a voice transcription module that comes later.

**Decision.**

- **Baileys for the demo, with a spare number and invented chats.** The backend becomes a linked device, like WhatsApp
  Web. It only receives: BrokerIQ never sends a message, marks one as read or shows the broker as online.
- **Meta's official API for a real brokerage.** Everything after `WhatsappProvider`
  (`backend/src/whatsapp/providers/`) works with either, so only that class changes.
- **Each arriving client message is read and scored at once.** This replaces the button-only part of
  [2](0002-scoring-runs-on-demand.md) for WhatsApp messages. The **Score leads** button stays, and reads whatever
  could not be read on arrival.
- **Only chats with the broker's own leads are saved,** found by phone number. When WhatsApp hides the number, the
  broker picks the lead once. Until then only the sender's WhatsApp name is saved, and up to 20 messages wait in memory.
  Groups are never opened.
- **The server pushes to the page** (server-sent events). The message travels in the event, so the page does not have to
  ask for it.
- **Voice notes are stored encrypted in PostgreSQL and marked "Not transcribed yet".** The transcription module replaces
  `NoTranscriber` in `whatsapp.module.ts`. Its text is then read and scored like a typed message.

**Rejected.** The official API for the demo: it needs a Meta business account and a public address. Asking the server
every few seconds for news: slower, and it uses up the limit of 100 requests a minute. An outside speech service: sound
stays on our own machines (rule C2).

**Consequences.**

- Baileys is not affiliated with WhatsApp. WhatsApp's terms forbid it, and WhatsApp can ban the number. After a ban or a
  refusal the backend does not try again by itself.
- A login is a file in `WHATSAPP_SESSION_DIR` that only the server's user can open. Whoever has it can read and send
  messages as that number. Git ignores the folder.
- The connections, the open pages and the waiting messages live in the memory of one backend process. Several servers
  need PostgreSQL `LISTEN/NOTIFY` or Redis for the events, and one owner for each connection.
- An open page keeps one connection to the server. Browsers allow 6 per site over HTTP/1.1, so a user with more than
  about 5 open tabs needs HTTP/2.
- Reading on arrival costs the same per message as reading on a press.
- The version of Baileys is fixed at 7.3.1. When WhatsApp changes, Settings says that the connection needs an update.

**Cost to reverse.** Low: with `WHATSAPP_PROVIDER` empty, BrokerIQ works as before. Two tables and one column stay
behind.
