## Agent skills

### Issue tracker

Issues and specs are tracked as GitHub issues, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Ticket workflow

After `/implement`, the ticket waits for the user's review. Mark a ticket as done only when the user says the review has passed. Then:

1. Commit all of the ticket's uncommitted changes.
2. Finish according to where the ticket lives:
   - **Markdown file**: set its status to `done`, commit that change, then push the commits.
   - **GitHub Issues**: push the commits first, then close the issue.

### Commit messages

- Write commit messages in English, in the Conventional Commits format.
- In a ticket's commits, include the ticket's number and name, e.g. `01-register`. For GitHub Issues, include the issue number, e.g. `#12`.
