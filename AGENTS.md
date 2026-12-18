# claude-deck

## Agent skills

### Issue tracker

Issues live in GitHub Issues for jamiebono/claude-deck. Read one with `gh issue view <n> --json number,title,body,labels,comments` (plain `--comments` prints nothing off a terminal). Every other `gh` operation: `docs/agents/issue-tracker.md`.

### Triage labels

Default five-label vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
