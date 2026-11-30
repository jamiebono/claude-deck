# Claude Deck

A Stream Deck plugin that shows Claude Code usage at a glance: how much has been spent, how full the active session is, and how long until the usage window resets.

## Language

**Session**:
One Claude Code conversation, identified by its session ID. Its main conversation counts toward context; sidechains (subagents) do not.

**Context window**:
The most tokens a session's model can hold at once (200k or 1M).
_Avoid_: Context size, max context

**Smart zone**:
The first stretch of a session's context, about 150k tokens, where the model still reasons well. It is the same absolute amount whatever the context window's size.
_Avoid_: Safe zone, good context
