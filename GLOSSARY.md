# Claude Deck

A Stream Deck plugin that shows Claude Code usage at a glance: how much has been spent, how full the active session is, and how long until the usage window resets.

## Language

**Session**:
One Claude Code conversation, identified by its session ID. Its main conversation counts toward context; sidechains (subagents) do not.

_Avoid_: Agent, conversation, chat

**Live session**:
A session that has started and not yet ended. A session waiting for your next prompt is still live.

**Session status**:
What a live session is doing right now, from your point of view: **Working** (in the middle of a turn), **Needs you** (blocked mid-turn on a permission prompt or a question), or **Done** (the turn finished; waiting for your next prompt). A Done or Needs you session you have pressed, on its Session Status key or on the Attention key, is **seen** until its status next changes.
_Avoid_: State, activity, busy/idle

**Permission prompt**:
One kind of Needs you: the session asks whether it may use a tool, and waits for allow or deny. Sandbox and worker requests count as permission prompts.
_Avoid_: Approval, permission request, dialog

**Held permission prompt**:
A permission prompt that the PermissionRequest hook has sent to the plugin, and that the deck can still answer. The plugin **drops** it, letting go with no decision so only the app's answer counts, when its session stops waiting on it or ends, when the hook's request closes, or after 590 seconds.
_Avoid_: Pending request, approval, queued request

**Pending prompt**:
The oldest held permission prompt: the one the Pending key shows, and the one the Approve and Deny keys answer.
_Avoid_: Current prompt, next approval

**Question**:
The other kind of Needs you: the session waits for an answer that isn't allow or deny, such as a multiple-choice question or an open dialog.
_Avoid_: Input needed, prompt

**Slot**:
A numbered position on the deck that holds one live session from the moment the session first appears until it ends. A new session takes the lowest free slot; a session never changes slots. When every slot is taken, a new session waits, and the oldest waiting session takes the next slot to come free. A Session Context key can follow one slot instead of the latest reply.
_Avoid_: Lane, channel, position

**Hidden session**:
A live session taken off the Session Status keys, by a long press or because it was Done for longer than the Hide idle sessions setting allows. It frees its slot, and comes back when its status changes or when you undo. Claude Code itself is unchanged.
_Avoid_: Dismissed, closed, archived session

**Session title**:
The name Claude Code gives a session: the one set with `/rename`, or else the one Claude Code generates. Titles are not unique; two sessions can share one. Claude Code's list of live sessions shows the same title.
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

**Pace**:
The share of a usage window that has already passed, as a percentage. You are **on pace** while usage left is at least the share of the window still to come (100% minus pace), and **ahead of pace** when you have used more than that.
_Avoid_: Burn rate, elapsed, schedule

**Context window**:
The most tokens a session's model can hold at once (200k or 1M).
_Avoid_: Context size, max context

**Smart zone**:
The first stretch of a session's context, about 150k tokens, where the model still reasons well. It is the same absolute amount whatever the context window's size.
_Avoid_: Safe zone, good context

**Service status**:
What Anthropic's public status page says about Claude as a whole: no incident, or an incident that is minor, major or critical. It is about Anthropic's services, not about anything on this computer.
_Avoid_: Health, uptime, outage (for the status as a whole)

**Incident**:
A problem with Claude's services that Anthropic has posted on its status page. The service status shows how serious the worst current one is.
_Avoid_: Outage, downtime

**Default profile**:
The Stream Deck profile the plugin installs beside your own: a daily layout of the keys, with Gauges and Skills folders (ADR 0011).
_Avoid_: Template, preset
