# Plan usage data sources

## 1. Question, date, version

**Question.** Where can a separate local process (the Stream Deck plugin) read Claude Code's real remaining plan usage: the 5-hour limit, the weekly limit, a model-specific limit for Fable, and their reset times, as `/usage` shows them?

- **Date:** 2026-12-07
- **Claude Code observed locally:** 2.1.337, native install, Windows 11 (`claude --version`). The status line sample in `~/.claude/statusline-debug.json` was captured by 2.1.332.
- **Account observed locally:** a claude.ai Team seat (`oauthAccount.organizationType = claude_team` in `~/.claude.json`). No Pro, Max, API-key or macOS machine was observed.
- **Method:** official docs (fetched as Markdown on the date above), the official changelog, the published Agent SDK type definitions, and read-only inspection of this machine. Nothing was run against Anthropic with the user's credentials, so nothing below was confirmed by a live `/usage` read. Section 6 lists what that leaves open.

Citation shorthand:

- **[changelog X]** means the entry under version X in <https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md>. The copy fetched from GitHub matched `~/.claude/cache/changelog.md` in size and line numbers.
- **[sdk.d.ts]** means <https://unpkg.com/@anthropic-ai/claude-agent-sdk@0.3.337/sdk.d.ts>. npm reported 0.3.337 as `latest`, bundling Claude Code 2.1.337.
- **[binary 2.1.337]** means string literals read from the installed executable `~/.local/share/claude/versions/2.1.337`. This is local observation of internals, not documentation.

All sources report percentage **used**. "Remaining" is always `100 - used`, computed by the reader.

## 2. Short answer

Two sources are viable. They cover different things.

| Need | Source | Status |
| - | - | - |
| 5-hour and weekly (all models) used % and reset time | `rate_limits` in the status line script's stdin JSON | Documented and supported since 2.1.80 |
| Fable (model-specific weekly) used % and reset time, and usage-credits state | The structured `/usage` report: `usage_report` on the reply to a `/usage` prompt, or the Agent SDK's `get_usage` control request | Documented but explicitly experimental |

**Recommendation.** Use the status line `rate_limits` block as the base source for the 5-hour and weekly keys. A status line script writes the JSON it receives to a file and the plugin reads that file. It is the only documented, stable source, it costs no extra network calls, and the plugin never touches credentials.

**Main trade-off.** The status line carries no model-specific window, so it cannot supply a Fable key, and it only updates while an interactive session is rendering. The only source that carries the Fable row is the structured `/usage` report, which needs the plugin to start a Claude Code process, is labelled experimental, and reads a usage endpoint that is itself rate limited. If the Fable key is required, add that source behind its own module and let the key show "unknown" when it fails.

Not viable: hooks, OpenTelemetry, transcripts and a CLI subcommand carry no limit percentages. A cached usage snapshot in `~/.claude.json` and the HTTP endpoint behind `/usage` exist but are undocumented internals.

## 3. Candidate sources

### 3.0 Does a Fable-specific limit exist, and what happens at a limit?

This applies to every source below.

**Fable limit.** Primary sources show a model-specific weekly limit for Fable on at least some subscription plans. Which plans and seat tiers have it is not documented.

- The error reference lists the model-specific messages `You've hit your Opus limit` and `You've hit your Sonnet limit`, and says "The Opus and Sonnet limits each apply only to requests to that model family" (<https://code.claude.com/docs/en/errors#youve-hit-your-session-limit>). It calls these "a per-model weekly limit such as the Opus limit" (<https://code.claude.com/docs/en/errors#tune-retry-behavior>, row `CLAUDE_CODE_RETRY_WATCHDOG_MAX_SUBAGENT_MODEL_LIMIT_WAIT_MS`).
- For Fable the same page documents `Fable limit reached · continuing on Fable 5.1 uses usage credits ...` (<https://code.claude.com/docs/en/errors#the-prompt-to-confirm-went-unanswered>).
- The changelog names the window as weekly: "Fixed the weekly Fable limit not appearing in `/usage` and the VS Code usage meters when telemetry is disabled" [changelog 2.1.283], and "Fixed Fable's weekly limit showing no reset time and no options menu in the terminal" [changelog 2.1.323].
- Plan dependence: "Depending on your plan and seat tier, Fable usage can bill to usage credits instead of drawing on your plan's included limits" (<https://code.claude.com/docs/en/model-config#fable-and-usage-credits>).
- `/usage` hides a redundant per-model bar on some plans: "`/usage` now hides redundant "Current week (Sonnet only)" bar for Pro and Enterprise plans" [changelog 2.1.89]. A per-model row can also disappear: "Fixed the sidebar usage meter keeping a stale per-model weekly limit row after the account loses that limit" [changelog 2.1.269].

Unverified: whether the Team seat on this machine has a Fable weekly limit. No source inspected locally contained one.

**What happens at a limit.**

- Session and weekly limits block: "Claude Code blocks further requests until the reset time shown in the message. The session and weekly limits are shared across all models, so switching models doesn't restore access" (<https://code.claude.com/docs/en/errors#youve-hit-your-session-limit>). Usage credits are the way past them (same section, `/usage-credits`).
- At the Fable limit the session can continue on Fable billed to usage credits. Interactive sessions ask for consent first. Headless sessions do not: "In non-interactive mode with the `-p` flag, and in an Agent SDK application that doesn't show the prompt, Claude Code never asks for consent. When a Fable request there would bill to usage credits, Claude Code bills it without asking" (<https://code.claude.com/docs/en/model-config#fable-and-usage-credits>).

### 3.1 Status line script input (`rate_limits`)

**Verdict: confirmed. Recommended base source. No Fable key.**

**What it exposes.** Claude Code passes a JSON object on stdin to the configured status line command. The documented fields (<https://code.claude.com/docs/en/statusline#available-data>):

| Field | Documented meaning |
| - | - |
| `rate_limits.five_hour.used_percentage`, `rate_limits.seven_day.used_percentage` | "Percentage of the 5-hour or 7-day rate limit consumed, from 0 to 100" |
| `rate_limits.five_hour.resets_at`, `rate_limits.seven_day.resets_at` | "Unix epoch seconds when the 5-hour or 7-day rate limit window resets" |
| `rate_limits.spend_limit.*` | Only behind a Claude apps gateway with spend limits. Not a subscription limit |

Documented example:

```json
"rate_limits": {
  "five_hour": { "used_percentage": 23.5, "resets_at": 1738425600 },
  "seven_day": { "used_percentage": 41.2, "resets_at": 1738857600 }
}
```

Observed on this machine (2.1.332, Team seat, `~/.claude/statusline-debug.json`):

```json
"rate_limits": {"five_hour":{"used_percentage":5,"resets_at":1796059800},"seven_day":{"used_percentage":1,"resets_at":1796245200}}
```

- Units: percentage used, one decimal place, capped at 100 [binary 2.1.337: `Math.min(Math.round(t*1000)/10, 100)`]. `resets_at` is epoch seconds, not milliseconds.
- **Fable / per-model:** not exposed. The documented schema has only `five_hour`, `seven_day` and `spend_limit`. The 2.1.337 builder emits only those three keys, although the same process tracks a fourth header-derived window, `seven_day_overage_included`, internally [binary 2.1.337]. There is no model naming because there is no per-model key.
- **Usage credits / lockout state:** not exposed for subscribers.

**Absence.** "`rate_limits`: appears only for claude.ai Pro, Max, and Ultra subscribers, or behind a Claude apps gateway that sets a spend limit for you. Even then, it appears only after the first API response in the session. Each window (`five_hour`, `seven_day`, `spend_limit`) may be independently absent, and Claude Code drops a window once its `resets_at` time passes" (<https://code.claude.com/docs/en/statusline#available-data>). Absence means the key is missing, not `null`.

**How a background process gets it.** It cannot read it directly. A status line script must write its stdin to a file that the plugin reads. Consequences:

- The `statusLine` setting holds a single command (<https://code.claude.com/docs/en/statusline#manually-configure-a-status-line>). This machine already has one: `bash ~/.claude/statusline-command.sh`, which already reads `.rate_limits.five_hour.used_percentage`. The bridge has to be added to, or wrapped around, the user's existing script. The plugin cannot install its own beside it.
- "If a new update triggers while your script is still running, Claude Code cancels the in-flight script" (<https://code.claude.com/docs/en/statusline#when-the-status-line-updates>). Write the file atomically.
- The status line is blank until workspace trust is accepted, and is off when `disableAllHooks` is `true` (<https://code.claude.com/docs/en/statusline#status-line-not-appearing>, <https://code.claude.com/docs/en/statusline#workspace-trust-required>).

**Freshness.** The script runs at session start and then when "A new assistant message arrives", `/compact` finishes, the permission mode changes, a `refreshInterval` timer elapses, or "A rate-limit window in the data your script last received reaches its `resets_at` time". Updates are debounced at 300 ms (<https://code.claude.com/docs/en/statusline#when-the-status-line-updates>).

- The figures come from the `anthropic-ratelimit-unified-*` response headers: Claude Code "reads them on successful responses to show usage against plan limits to developers signed in with claude.ai" (<https://code.claude.com/docs/en/llm-gateway-protocol#response-headers>). So the value is the account-wide figure as of that session's last API response.
- It does not update when no interactive session is running. With no session open the file goes stale, and usage from another device or claude.ai is not reflected until a local session gets its next response.
- A window that reset while the session sat idle used to keep its old percentage; fixed in [changelog 2.1.243].
- Unverified: whether the status line command runs in `claude -p`, background, or Desktop-app sessions. The docs describe it only for the terminal interface.

**Version and plans.** Added in 2.1.80: "Added `rate_limits` field to statusline scripts for displaying Claude.ai rate limit usage (5-hour and 7-day windows with `used_percentage` and `resets_at`)" [changelog 2.1.80]. Values above 100% were fixed in [changelog 2.1.299].

- Docs say Pro, Max and Ultra only. Local observation contradicts the docs for Team: the block was present on this Team seat under 2.1.332.
- Absent for API-key sessions. Enterprise is unverified.

**Supported?** Yes. Documented, with examples in Bash, Python and Node.js.

**Platforms.** macOS and Windows. "On Windows, Claude Code runs status line commands through Git Bash when Git Bash is installed, or through PowerShell when Git Bash is absent" and paths in `command` need forward slashes (<https://code.claude.com/docs/en/statusline#windows-configuration>).

### 3.2 Hooks

**Verdict: refuted. No hook input carries limit percentages or reset times.**

Searching the hooks reference (<https://code.claude.com/docs/en/hooks>) for rate-limit and usage-limit terms finds only two things, under [StopFailure input](https://code.claude.com/docs/en/hooks#stopfailure-input) and [Notification](https://code.claude.com/docs/en/hooks#notification):

- `StopFailure` has an `error` field whose values include `rate_limit`, plus `last_assistant_message` holding the error text such as `"API Error: Rate limit reached"`. It fires only after a failure and carries no percentage or timestamp field.
- `Notification` has types `quota_auto_resume_fired`, `quota_auto_resume_stale` and `quota_auto_resume_disabled` (2.1.234 or later). They report that a usage-limit wait ended. They carry no utilisation.

Hooks could signal "a limit was just hit". They cannot show how much is left.

### 3.3 Files on disk under `~/.claude`

**Verdict: no documented file. One undocumented cache exists in the code but was not present on this machine.**

- The documented layout (<https://code.claude.com/docs/en/claude-directory>) lists no limit state. The nearest entries are `stats-cache.json`, "Aggregated token and cost counts shown by `/usage`" (local totals, not plan limits; absent on this machine), and `policy-limits.json`, "Cached feature policy settings for your organization" (feature restrictions, not usage; confirmed by reading it).
- Local listing on 2.1.337: nothing under `~/.claude` holds utilisation apart from the user's own `statusline-debug.json`. `sessions/<pid>.json` holds session status fields only. `telemetry/` is empty.
- Transcripts: 283 local `*.jsonl` files contain no top-level `rate_limit_event` record. Transcripts are not a source.
- **Undocumented cache.** Claude Code persists the last `/usage` endpoint reply in its global config under the key `cachedUsageUtilization`, shaped `{ fetchedAtMs, accountUuid, utilization }`. `utilization` holds `five_hour`, `seven_day`, `seven_day_opus`, `seven_day_sonnet`, `extra_usage` and a `limits[]` array of `{ kind, group, percent, resets_at, severity, is_active, scope: { model: { display_name } } }` [binary 2.1.337]. This is the mechanism behind the documented behaviour that `/usage` "shows the last usage bars it loaded on this machine within the past 60 minutes" (<https://code.claude.com/docs/en/costs#when-the-usage-request-fails>) and "editor windows and non-interactive sessions on one machine now share a read made in the last minute" [changelog 2.1.275].
  - It would contain a Fable row when the server sent one.
  - It is written only after a successful usage-endpoint read (opening `/usage`, an IDE usage meter, a `get_usage` call). A routine that resets the account-scoped caches clears it too; that looks like logout or an account change, but the trigger was not traced [binary 2.1.337].
  - The key was **not present** in `~/.claude.json` on this machine at inspection time, so its on-disk shape is unverified.
  - Unsupported and liable to break. `~/.claude.json` also holds account details.
- **Usage-credits hints, also undocumented.** `~/.claude.json` held `cachedExtraUsageDisabledReason` (value observed: `out_of_credits`) and `oauthAccount.hasExtraUsageEnabled` (observed: `true`) on 2.1.337.

### 3.4 CLI and headless mode

**Verdict: no subcommand or flag. Two headless routes exist: the `/usage` prompt (has the Fable row) and `rate_limit_event` (needs a model request).**

- No `claude usage` subcommand or usage flag appears in the CLI reference (<https://code.claude.com/docs/en/cli-reference>) or in `claude --help` on 2.1.337.
- **`/usage` as a prompt.** "When you send `/usage` as a prompt, Claude Code delivers the report as an assistant message whose `message.content` holds the text. It attaches `usage_report` to that same message" when the session meets all of: "The session authenticates with a claude.ai credential", "The credential shows a known plan type or carries the `user:profile` scope", "The account isn't on usage-based billing" (<https://code.claude.com/docs/en/agent-sdk/typescript#sdkassistantmessage>). The schema is in 3.5.
  - It is a local command: results "from local commands such as `/voice` or `/usage` ... bypass the query loop" (<https://code.claude.com/docs/en/agent-sdk/python#resultmessage>). That implies no model request, so no plan usage consumed. Unverified by running.
  - Unverified: that `claude -p "/usage" --output-format stream-json` prints the same message. The docs describe it for the SDK, which drives the same CLI. The commands reference does not list `/usage` among commands marked as available in `-p` mode (<https://code.claude.com/docs/en/commands>).
  - `--bare` cannot be used: "In bare mode, Claude Code never reads OAuth credentials or the system keychain" (<https://code.claude.com/docs/en/headless#start-faster-with-bare-mode>). A non-bare `-p` run loads the user's hooks, MCP servers and CLAUDE.md on each start.
- **`rate_limit_event` in stream-json.** Headless output carries these events ("Improved headless `rate_limit_event` usage-limit warnings ..." [changelog 2.1.295]). The schema is in 3.5. They derive from API response headers, so they only appear when the session makes a model request, which spends plan usage. Not suitable for idle polling.

### 3.5 Claude Agent SDK

**Verdict: confirmed. The only source carrying the Fable row and usage-credits state. Experimental.**

The SDK starts a Claude Code process and talks to it. Three things are relevant.

**(a) `usage_report` on the `/usage` reply. Documented, experimental.** "Structured form of the `/usage` report ... Agent SDK v0.3.273 and later export the type. The type is experimental: its shape may change" (<https://code.claude.com/docs/en/agent-sdk/typescript#sdkusagereport>).

```typescript
type SDKUsageReport = {
  session: { total_cost_usd: number; /* ...local session totals... */ };
  rate_limits: {
    limits:
      | {
          kind: string;
          group: string;
          percent: number;
          resets_at: string | null;
          scope?: {
            model?: { display_name: string } | null;
            surface?: { display_name: string } | null;
          } | null;
          severity: string;
          is_active: boolean;
        }[]
      | null;
    extra_usage?: {
      is_enabled: boolean;
      monthly_limit: number | null;
      used_credits: number | null;
      utilization: number | null;
      currency?: string | null;
    } | null;
  } | null;
};
```

- `kind`: "The server's meter kind, such as `session`, `weekly_all`, or `weekly_scoped`. Classify a row on this, never on a label." `percent`: "Share of the window used, 0-100". `resets_at`: "ISO 8601 timestamp when the window resets". Note this is an ISO string, where the status line uses epoch seconds.
- **Fable:** a row with `kind: "weekly_scoped"` and `scope.model.display_name` set to the server's label. Models are named by display label, not model id. The CLI's local allowlist of labels on this machine was `["Fable","Fable 5","Fable 5.1","Fable 5.2","Mythos 5.2"]` (`cachedFeatureFlags.tengu_usage_overage_included_models` in `~/.claude.json`, 2.1.337). Unverified: the exact label this account's server reply uses.
- **Absence:** "An empty array means the server reported no meters. `null` means Claude Code has no rows to report." An account with no model-specific limit simply has no `weekly_scoped` row. This follows from the rows being the server's own list; it was not observed. `rate_limits` is `null` "when Claude Code couldn't get the plan's usage, for example when the session's OAuth token lacks the `user:profile` scope". The whole `usage_report` field is absent for API-key sessions and for a `claude setup-token` token.
- **Usage credits:** `extra_usage` "is the usage credits spend and cap for the billing period as the server reports them". "`is_enabled` is `false` while usage credits can't pay for requests." "`monthly_limit` is `null` when this account has no spending cap of its own." Amounts are in minor units of `currency`.
- While the usage fetch is failing, `limits` is `null` rather than a stale copy [sdk.d.ts, `SDKUsageReport.rate_limits.limits`].

**(b) `get_usage` control request. In the published types, not in the docs pages, experimental by name.** [sdk.d.ts] declares on the `Query` object:

```typescript
usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET(opts?: {
  skipBehaviors?: boolean;
}): Promise<SDKControlGetUsageResponse>;
```

with the comment "EXPERIMENTAL: this API is unstable and may change or be removed in any release without notice — do not rely on it yet. The method name will change when the API is stabilized." The response:

```typescript
type SDKControlGetUsageResponse = {
  session: { /* local session totals */ };
  subscription_type: string | null;      // 'pro', 'max', 'team', 'enterprise', or null
  rate_limits_available: boolean;
  rate_limits: {
    five_hour?:  { utilization: number | null; utilization_precise?: number | null; resets_at: string | null } | null;
    seven_day?:  { /* same shape */ } | null;
    seven_day_oauth_apps?: { /* same shape */ } | null;
    seven_day_opus?:   { /* same shape */ } | null;
    seven_day_sonnet?: { /* same shape */ } | null;
    model_scoped?: {
      display_name: string;               // "Server-supplied label for the model bucket (e.g. 'Fable')."
      utilization: number | null;
      utilization_precise?: number | null;
      resets_at: string | null;
    }[];
    extra_usage?: { is_enabled: boolean; monthly_limit: number | null; used_credits: number | null; utilization: number | null; currency?: string | null } | null;
  } | null;
  behaviors: { /* local transcript scan */ } | null;
};
```

- `utilization` here is "Percentage of the window used, 0-100". `resets_at` is an ISO 8601 string.
- **Fable:** an entry in `model_scoped` whose `display_name` is the server label. There is no `seven_day_fable` key. `seven_day_opus` and `seven_day_sonnet` are the older fixed per-model keys.
- **Absence:** `model_scoped` is "absent when nothing is known about them (an answer served from cached data, or rows the allowlist hides); an empty array means the endpoint itself answered and listed no per-model weekly window at all for this account". `rate_limits_available` is "False when plan rate limits do not apply (API key, Bedrock, Vertex, or missing profile scope) — rate_limits will be null."
- `skipBehaviors: true` is meant for this use: "For callers that need only the plan rate limits, such as a usage meter; the scan reads every transcript touched in the last seven days."
- TypeScript only. The Python SDK's `client.py` has `get_context_usage()` and no usage method (<https://github.com/anthropics/claude-agent-sdk-python/blob/main/src/claude_agent_sdk/client.py>).
- Unverified: the SDK version that introduced it, and whether it answers before any prompt has been sent.

**(c) `SDKRateLimitEvent`. Documented. Needs a model request.** Added in 2.1.45: "Added `SDKRateLimitInfo` and `SDKRateLimitEvent` types to the SDK, enabling consumers to receive rate limit status updates including utilization, reset times, and overage information" [changelog 2.1.45]. From [sdk.d.ts]:

```typescript
type SDKRateLimitInfo = {
  status: 'allowed' | 'allowed_warning' | 'rejected';
  resetsAt?: number;
  rateLimitType?: 'five_hour' | 'seven_day' | 'seven_day_opus' | 'seven_day_sonnet' | 'seven_day_overage_included' | 'overage';
  utilization?: number;
  overageStatus?: 'allowed' | 'allowed_warning' | 'rejected';
  overageResetsAt?: number;
  overageDisabledReason?: 'overage_not_provisioned' | 'org_level_disabled' | 'org_level_disabled_until' | 'out_of_credits' | /* ... */ 'unknown';
  isUsingOverage?: boolean;
  overageInUse?: boolean;
  overageEnabled?: boolean;
  surpassedThreshold?: number;
  errorCode?: 'credits_required';
  canUserPurchaseCredits?: boolean;
  hasChargeableSavedPaymentMethod?: boolean;
};
```

- Python documents `utilization` as "Fraction of the rate limit consumed (0.0 to 1.0)" and `resets_at` as a Unix timestamp (<https://code.claude.com/docs/en/agent-sdk/python#ratelimitinfo>). Note the scale differs from the 0-100 used elsewhere.
- The top-level fields describe one window, the currently limiting one, named by `rateLimitType`. It is not a snapshot of all windows.
- **Fable:** `rateLimitType: 'seven_day_overage_included'` is the per-model bucket; the internal schema describes it as "overage-included weekly (per-model bucket; present only for accounts whose responses carry that window)" [binary 2.1.337]. No model name is attached. The Python `RateLimitType` literal does not include it.
- **Usage credits / lockout:** this is the richest source. `status: 'rejected'` means the limit was hit. `overageStatus`, `isUsingOverage` and `overageDisabledReason` say whether usage credits are covering requests. `errorCode: 'credits_required'` means "the session cannot continue until the user buys usage credits" (<https://code.claude.com/docs/en/agent-sdk/typescript#sdkratelimitevent>).
- Freshness: emitted "when rate limit info changes" during a session that is making API requests. Useless when idle.
- An internal per-window field, `unifiedWindows`, exists in the wire schema with `five_hour`, `seven_day` and `seven_day_overage_included`, each `{ utilization, resetsAt, status, surpassedThreshold }`. It is marked `@internal` and stripped from the published types [binary 2.1.337]. Do not rely on it.

**Common points for (a), (b), (c).**

- Auth: the user's existing claude.ai login as stored by Claude Code. The plugin never reads the token itself.
- Policy: "Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK" (<https://code.claude.com/docs/en/agent-sdk/overview>). Whether a personal plugin that reads the owner's own usage through the owner's own install falls under this is a question for the owner. It matters more if the plugin is distributed.
- The usage endpoint is rate limited on its own schedule: "A message such as `rate limited until 3:14am` in `/usage` means Claude Code can't fetch your plan limits again until then, not that your work with Claude is limited" (<https://code.claude.com/docs/en/costs#when-the-usage-request-fails>). Claude Code backs off after a rejection [changelog 2.1.284]. Poll every few minutes, not every few seconds.
- Plans: claude.ai subscriptions including Team and Enterprise (`subscription_type` lists `'pro'`, `'max'`, `'team'`, `'enterprise'`). Not API key, Bedrock or Vertex.
- Platforms: Node.js, same on Windows and macOS.

### 3.6 HTTP endpoint and response headers

**Verdict: both exist, both undocumented as public interfaces. Not recommended.**

- **Usage endpoint.** The changelog refers to "the plan-usage endpoint" [changelog 2.1.284] and "the usage endpoint" [changelog 2.1.208, 2.1.275], and the SDK types call it "the claude.ai usage endpoint" [sdk.d.ts]. No doc page gives its URL, parameters or schema. Local observation: the path is `/api/oauth/usage`, called with Claude Code's OAuth credential, and the configured API base is `https://api.anthropic.com` [binary 2.1.337]. The reply shape is the one listed under `cachedUsageUtilization` in 3.3, including `limits[]` with the Fable row and `extra_usage`.
  - Auth needed: the claude.ai OAuth access token from Claude Code's credential store, with the `user:profile` scope. A `claude setup-token` token "carries only the `user:inference` scope" (<https://code.claude.com/docs/en/agent-sdk/typescript#sdkassistantmessage>) and gets reduced data: "Fixed `/usage` hiding limit bars for setup tokens and `CLAUDE_CODE_OAUTH_TOKEN`: it keeps the session and weekly bars and says why the rest are missing" [changelog 2.1.323].
  - A plugin calling this directly would have to read and refresh the user's OAuth token and imitate Claude Code's client. Unsupported, liable to break, and a credential-handling risk. Not called during this research.
- **Response headers.** `anthropic-ratelimit-unified-*` headers on `/v1/messages` responses are named in the docs: Claude Code "reads them on successful responses to show usage against plan limits to developers signed in with claude.ai, and on a `429` to tell a plan limit or spend cap from a temporary throttle" (<https://code.claude.com/docs/en/llm-gateway-protocol#response-headers>). The docs name only `anthropic-ratelimit-unified-overage-status` and `anthropic-ratelimit-unified-representative-claim` individually (<https://code.claude.com/docs/en/errors#when-the-retry-watchdog-stops-retrying>).
  - Local observation of the names read by 2.1.337: `anthropic-ratelimit-unified-{5h,7d,7d_oi,overage}-{utilization,reset,status,surpassed-threshold}`, plus `-status`, `-overage-status`, `-overage-disabled-reason`, `-overage-in-use` [binary 2.1.337]. `7d_oi` is the per-model (Fable) window. Utilisation there is a 0-1 fraction and reset is epoch seconds.
  - Only reachable by making, or proxying, a model request. The documented way to see them from outside is to run an LLM gateway in front of Claude Code. The status line and `rate_limit_event` already expose what Claude Code derives from them.

### 3.7 OpenTelemetry

**Verdict: refuted. No limit utilisation is exported.**

The metrics are `claude_code.session.count`, `claude_code.lines_of_code.count`, `claude_code.pull_request.count`, `claude_code.commit.count`, `claude_code.cost.usage`, `claude_code.token.usage`, `claude_code.code_edit_tool.decision` and `claude_code.active_time.total` (<https://code.claude.com/docs/en/monitoring-usage#metrics>). The only mention of a rate limit on the page concerns a failed permission-classifier request. Events such as `claude_code.api_error` would show that a 429 happened, not how much is left.

### 3.8 Anything else

- **Desktop app and IDE meters.** The Desktop app's usage ring shows "your plan usage, which is shared across all your Claude Code surfaces" (<https://code.claude.com/docs/en/desktop#check-usage>), and VS Code has a sidebar usage meter [changelog 2.1.261, 2.1.269]. These are user interfaces with no documented local interface for another process.
- **`/usage` screen.** `/usage` shows "session cost, plan usage limits, and activity stats" (<https://code.claude.com/docs/en/commands>). `/cost` and `/stats` were merged into it in [changelog 2.1.118].
- **Mods.** The mod API page (<https://code.claude.com/docs/en/plugins/mods/api>) contains no rate-limit or plan-usage term.

## 4. Comparison

| Source | 5h + weekly | Fable / per-model | Usage-credits / lockout state | Freshness | Supported? | Since | Plans | Platforms |
| - | - | - | - | - | - | - | - | - |
| Status line `rate_limits` | Yes: `five_hour`, `seven_day`, each `used_percentage` 0-100 and `resets_at` epoch seconds | No key | No | On each assistant message in an interactive session, and at each `resets_at`. Stale when no session runs | Documented | 2.1.80 | Docs: Pro, Max, Ultra. Observed on Team. Not API key | macOS, Windows |
| `usage_report` on `/usage` prompt | Yes: `limits[]` rows `kind` `session` / `weekly_all`, `percent` 0-100, `resets_at` ISO 8601 | Yes: row `kind: "weekly_scoped"`, `scope.model.display_name`. No such row when the account has none | `extra_usage.is_enabled`, `monthly_limit`, `used_credits`, `utilization` | On demand, from the usage endpoint. Works with no interactive session | Documented, "experimental" | Agent SDK 0.3.273 | claude.ai plans with `user:profile` scope. Not API key or setup-token | macOS, Windows |
| SDK `get_usage` (`usage_EXPERIMENTAL_...`) | Yes: `five_hour`, `seven_day`, `utilization` 0-100, `resets_at` ISO 8601 | Yes: `model_scoped[]` with `display_name`. `[]` means none; absent means unknown | `extra_usage`, same fields | On demand, as above. Reads within one minute are shared | In published types only; named "DO_NOT_RELY" | Unverified | Same as above; `subscription_type` covers pro, max, team, enterprise | macOS, Windows (TypeScript SDK only) |
| `rate_limit_event` (SDK / stream-json) | One window per event: `rateLimitType`, `utilization` 0-1, `resetsAt` epoch seconds | Partly: `rateLimitType: 'seven_day_overage_included'`, no model name | Yes, richest: `status`, `overageStatus`, `isUsingOverage`, `overageDisabledReason`, `errorCode` | Only while a session makes model requests | Documented | 2.1.45 | claude.ai subscribers | macOS, Windows |
| Hooks | No | No | Only "a limit was hit" (`StopFailure`, `quota_auto_resume_*`) | Event-driven | Documented | n/a | n/a | macOS, Windows |
| `~/.claude.json` `cachedUsageUtilization` | Yes, if present | Yes, if present (`limits[]`) | `extra_usage`, `cachedExtraUsageDisabledReason` | Only after Claude Code itself reads the usage endpoint. Not present on this machine | Undocumented internal | Unverified (mechanism referenced in 2.1.208 and 2.1.275) | claude.ai plans | Unverified |
| HTTP `/api/oauth/usage` | Yes | Yes | Yes | On demand | Undocumented; needs the user's OAuth token | n/a | claude.ai plans | n/a |
| `anthropic-ratelimit-unified-*` headers | Yes (`5h`, `7d`) | Yes (`7d_oi`), no model name | Yes (`overage-*`) | Per model request only | Named in gateway docs; individual names undocumented | n/a | claude.ai plans | n/a |
| OpenTelemetry | No | No | No | n/a | Documented | n/a | n/a | n/a |
| Transcripts, other files under `~/.claude` | No | No | No | n/a | n/a | n/a | n/a | n/a |

## 5. Notes for whoever builds this

These are inferences from the findings, not findings.

- A session's status line shows the account figure as of that session's last response. With several sessions open, the most recently written snapshot is the best one. Discard a window whose `resets_at` has passed, as Claude Code does.
- The status line bridge and the `/usage` report use different units for the same thing: epoch seconds against ISO 8601 for resets, and `used_percentage` against `percent` or `utilization` for the percentage. `rate_limit_event.utilization` is a 0-1 fraction.
- Identify the Fable row by `kind === "weekly_scoped"` first and by the display label second. The label is server text and the docs say not to classify on it.
- A non-bare headless start runs the user's hooks and connects their MCP servers every time. That is the cost of each poll through source 3.4 or 3.5.

## 6. Open questions

Each of these needs something to be run, which this research did not do.

1. Does `claude -p "/usage" --output-format stream-json --verbose` (2.1.337, this account) emit an assistant message with `usage_report`? Does it contain a `weekly_scoped` row, and what is its `scope.model.display_name`?
2. Does this Team seat have a Fable weekly limit at all? If not, the Fable key has nothing to show on this account whatever the source.
3. Does a `/usage` prompt or a `get_usage` call consume any plan usage? The docs imply not ("bypass the query loop").
4. Does `get_usage` answer on a session that has sent no prompt? How long does a spawn-and-read take on Windows with this user's hooks and MCP servers?
5. How often can the usage endpoint be read before it returns "rate limited until ..."? No threshold is documented.
6. Is `rate_limits` passed to the status line in `claude -p`, background and Desktop-app sessions, or only in the interactive terminal?
7. Does `cachedUsageUtilization` appear in `~/.claude.json` after `/usage` is opened on 2.1.337, and on macOS is it in the same file?
8. Which Agent SDK version first shipped `usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET`?
9. Does the Anthropic note on claude.ai login in third-party products apply to this plugin, particularly if it is published?
10. On Pro and Max accounts, is `rate_limits` in the status line identical in shape to what was observed on Team? Only the Team seat was observed.

## 7. Live read, 2026-12-07

One run of `claude -p "/usage" --output-format stream-json --verbose` from PowerShell, with the owner's approval. Claude Code 2.1.337, Windows, the Team seat. This answers open questions 1, 2 and 3, and the timing half of 4.

- **Question 1: yes.** The output is three JSON lines: `system`/`init`, one `assistant` message carrying `usage_report`, and `result`. The assistant message also has `local_command_source` and `local_command_run` keys.
- **Question 2: yes.** This seat has a Fable weekly limit. The row is `kind: "weekly_scoped"`, `group: "weekly"`, `scope.model.display_name: "Fable"`, `scope.surface: null`.
- **Question 3: no usage consumed, as far as the output shows.** The `result` line reports `total_cost_usd: 0`, `num_turns: 0`, `duration_api_ms: 0` and zero tokens of every kind.
- **Question 4, timing:** 2.3 seconds wall clock for the whole process, with one MCP server configured.

The three rows as returned (`percent` is percent used):

| `kind` | `percent` | `resets_at` | `is_active` | `severity` |
| - | - | - | - | - |
| `session` | 16 | `2026-12-07T12:30:00.87027-05:00` | false | normal |
| `weekly_all` | 21 | `2026-12-09T16:00:00.870299-05:00` | false | normal |
| `weekly_scoped` (Fable) | 36 | `2026-12-09T15:59:59.871285-05:00` | true | normal |

Other observations:

- `resets_at` carries fractional seconds and a local UTC offset, and the Fable row's reset is one second before the all-models weekly reset. Round before displaying or comparing.
- What `is_active` means is not established. It was true only on the Fable row; the read ran from a session whose default model was not checked.
- `extra_usage` was `{ is_enabled: false, monthly_limit: null, used_credits: null, utilization: null, currency: "USD" }`.
- The `result` text is the same report as prose ("Current session: 16% used · resets Dec 7, 12:30pm"), followed by the usage-breakdown tips.
- **The run saved a session transcript** under `~/.claude/projects/<project>/<session-id>.jsonl` (10 lines, 5.7 KB). None of its lines is an assistant message with token usage, so this plugin's transcript reader ignores it, but a poller would add one such file per read. `claude --help` lists `--no-session-persistence`; whether `/usage` still answers with that flag was not tested.
- Still open: how often the endpoint can be read before it rate-limits (question 5), and behaviour once a usage window has ended with no use since.

### Second read: quiet flags

`claude -p "/usage" --output-format stream-json --verbose --include-hook-events --safe-mode --no-session-persistence`, run from a temporary directory a few minutes after the first.

- The report came back intact, with the same three rows (`session` 17, `weekly_all` 21, `weekly_scoped` Fable 36).
- **No session file was saved**, so `--no-session-persistence` works with `/usage`.
- **No MCP servers connected**: `init` listed zero, against one in the first read.
- **No hook events appeared** in the stream, with `--include-hook-events` on. The first read did not pass that flag, so there is no before-and-after for hooks; `claude --help` says `--safe-mode` disables them while leaving auth working.
- 1.7 seconds wall clock, exit code 0.
- `init` still listed 7 plugins and 20 skills under `--safe-mode`. Which of those are built in was not checked.

## 8. Reports with no limits in them, 2026-12-07

Found once the Usage Left key was running on the deck: some reads return `usage_report.rate_limits.limits: null` on a subscription login that has all three limits. The same output's `result` text still lists all three figures, and `is_error` is false, so nothing marks the read as failed.

Every read made in one 20-minute stretch, by the plugin and by a test loop (`claude -p "/usage" --output-format stream-json --verbose --safe-mode --no-session-persistence`, times in UTC):

| Time | By | `limits` |
| - | - | - |
| 13:56:22 | plugin | null |
| 14:01:26 | plugin | 3 rows |
| 14:05:32 | plugin | null |
| 14:06:3x | two test reads | 3 rows each |
| 14:06:54 to 14:07:22 | eight test reads, about 4 seconds apart | 3 rows each |
| 14:07:45 | test loop | null |
| 14:09:02 | test loop | 3 rows |
| 14:10:19 | test loop | 3 rows |
| 14:10:38 | plugin | 3 rows |
| 14:11:36 | test loop | null |
| 14:12:53 | test loop | 3 rows |
| 14:14:10 | test loop | 3 rows |
| 14:15:26 | test loop | null |
| 14:15:38 | plugin | null |

What the table supports:

- A read more than a minute after the previous one fetches fresh, and 5 of those 11 fresh reads came back with `limits: null`.
- A read within a minute of another gets the same answer, good or empty: eight quick reads after a good one were all good, and the plugin's read 12 seconds after an empty one was empty. This fits the changelog's "non-interactive sessions on one machine now share a read made in the last minute" (2.1.275, section 3.3).
- A read 77 seconds after an empty one was good all three times it was tried.

Why the list is empty while the text has the figures was not established. Removing this session's `CLAUDE_*` environment variables made no difference, and nothing in the output says "rate limited".

The plugin's answer: after a report with no limits in it, read again 65 seconds later instead of 5 minutes later, up to three times in a row.
