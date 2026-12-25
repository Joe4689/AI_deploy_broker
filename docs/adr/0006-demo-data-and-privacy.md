# 6. Only invented chats go to outside models

**Context.** The project rule is that raw client text does not leave its own machines, and only redacted text
may go to a hosted model. Client consent and a full redaction tool are not settled.

**Decision.** The demo uses invented chats and messages typed live. Text is still redacted before it leaves,
so the protection is in place and tested.

**Rejected.** Sending the real chats after redaction: text that has been sent cannot be taken back, and names
of third people can slip through.

**Consequences.** Model quality is measured on invented messages only, which overstates real performance. Using
real chats later needs consent, a stronger redaction step and a new decision, or a locally hosted model.

**Cost to reverse.** Low before sending, impossible after.
