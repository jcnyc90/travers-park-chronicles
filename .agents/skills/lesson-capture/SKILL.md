---
name: lesson-capture
description: Use after a user corrects a miss, reveals a skipped source or action, or identifies a reusable method. Keep project learning shared across Codex and Gemini.
---

# Capture a useful project lesson

The agent who received the correction owns the first reflection and record. Do not hand it to another agent by default: the current agent has the context and should preserve it before it is lost. A second agent may periodically review several entries for recurring themes, but is not required for routine feedback.

1. State the concrete source and observation: what did the user correct, what was missed, and what evidence changed the answer?
2. Separate the user's explicit direction from the agent's own interpretation. Keep hypotheses labeled; do not turn a single correction into a permanent creative preference.
3. Record meaningful, reusable lessons in `docs/DIRECTOR_COLLABORATION_LOG.md` with the date, source, miss, lesson, correction, and follow-up. If no durable lesson applies, do not create one just to satisfy a checklist.
4. Update `AGENTS.md` and `GEMINI.md` together only when a process rule should guide both agents. Update a topic guide when the lesson is limited to that topic. Avoid duplicate or contradictory instructions.
5. For photo and visual research, inspect the image itself, not just page text or snippets. Record visible text and storefront/building details separately from inferred identity, date, and bay placement.
6. Close the loop in very simple language: use short sentences, say what changed and what happens next, and explain any necessary technical term. Leave out routine internal housekeeping such as mirror exports or lock status. Do not ask the user to review code or technical records.

Use the same collaboration log and skill whether Codex or Gemini receives the correction. Platform-specific hooks only remind the active agent; this shared procedure and project files are the portable source of truth.
