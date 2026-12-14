# Claude Deck

A Stream Deck plugin that shows Claude Code usage at a glance: how much has been spent, how full the active session is, and how long until the usage window resets.

## Language

**Session**:
One Claude Code conversation, identified by its session ID. Its main conversation counts toward context; sidechains (subagents) do not.

_Avoid_: Agent, conversation, chat

**Live session**:
A session that has started and not yet ended. A session waiting for your next prompt is still live.

**Session status**:
What a live session is doing right now, from your point of view: **Working** (in the middle of a turn), **Needs you** (blocked mid-turn on a permission prompt or a question), or **Done** (the turn finished; waiting for your next prompt). A Done session you have pressed is **seen**.
_Avoid_: State, activity, busy/idle

**Slot**:
A numbered position on the deck that holds one live session from the moment the session first appears until it ends. A new session takes the lowest free slot; a session never changes slots. When every slot is taken, a new session waits, and the oldest waiting session takes the next slot to come free.
_Avoid_: Lane, channel, position

**Session title**:
The name Claude Code gives a session: the one set with `/rename`, or else the one Claude Code generates. Titles are not unique; two sessions can share one.
_Avoid_: Session name, label

**Usage limit**:
The cap a Claude plan puts on how much an account can use within one usage window. It is account-wide: it counts every Claude app and every machine, not only Claude Code here.
_Avoid_: Rate limit, quota, allowance

**5-hour limit**:
The usage limit over a five-hour usage window. Claude Code calls it the "current session" limit, but it has nothing to do with a session as defined here.
_Avoid_: Session limit

**Weekly limit**:
The usage limit over a weekly usage window, counting every model.

**Fable limit**:
A second weekly usage limit that counts only use of the Fable model. Not every plan has one.
_Avoid_: Model limit, scoped limit

**Usage window**:
The period one usage limit covers: five hours or a week. The usage limit resets when it ends.
_Avoid_: Block, billing period

**Usage left**:
The share of a usage limit not yet used in its current usage window, as a percentage. 100% is a fresh usage window; 0% means the limit has been reached.
_Avoid_: Usage remaining, headroom, budget

**Context window**:
The most tokens a session's model can hold at once (200k or 1M).
_Avoid_: Context size, max context

**Smart zone**:
The first stretch of a session's context, about 150k tokens, where the model still reasons well. It is the same absolute amount whatever the context window's size.
_Avoid_: Safe zone, good context
