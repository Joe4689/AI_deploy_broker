# 5. Points formula where interest fades and rejections stay

**Context.** No sales outcomes are recorded, so a learned model is not possible yet. The thesis defines a
points formula starting at 50, in which all intent points halve every 48 hours. Because the base is 50, a
fading rejection lifts the lead back to Warm. A test on labelled chats confirmed it.

**Changed later.** [Decision 12](0012-lower-start-and-complaints.md) starts at 40 and separates complaints from opt-outs.

**Decision.** Use the thesis points. Positive points halve every 48 hours. Negative points and details do not
fade. The formula is plain code in the backend with a version number, and every run saves its inputs.

**Rejected.** Fading everything: clients who said no return to Warm. Fixed penalties for silence: a larger
change to the thesis, and the thesis already found that mixing them with fading counts silence twice.

**Consequences.** Chapter 4 needs its fading rule updated. A returning client still carries old negative
points, but new interest outweighs most of them. Silence alone never makes a lead Cold.

**Cost to reverse.** Low: one function. Scores already saved keep their rules version.
