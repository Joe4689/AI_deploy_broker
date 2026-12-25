# 7. The points table is edited from the site

**Context.** The owner wants to change the points of an intent without changing code. [ADR 5](0005-score-rules.md)
kept the points in code.

**Decision.** The formula stays in code, and the points move to a table in the database. Each save adds a
version and never changes an old one. Every score stores the version it used. New points apply from the next
run. The thesis points are the default. Changing one lead's final score by hand is not offered: the owner did
not want it.

**Rejected.** Points in a settings file: it needs a developer and a restart. Editing a row in place: old scores
could no longer be explained. Rescoring all leads at the moment of saving: scores would move with no press.

**Consequences.** Points can drift from the ones in Chapter 4, so the page shows the thesis value beside each
edited one. Scores made with different versions are not directly comparable, and training data for a later
model must keep the version.

**Cost to reverse.** Low: ignore the table and use the default points. Saved scores keep their version.
