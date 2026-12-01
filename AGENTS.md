# AGENTS.md — read first, every session

Project: custom order dashboard + customer website + delivery app for a cloud kitchen (Kamath Food Express, Mangaluru).
Multiple AI agents work on this repo in turns. Context resets often. **The repo is the memory.** Never rely on chat history.

## Start of session (in this order, read only what's needed)

1. `docs/PROGRESS.md` → "Now" block + next unchecked task. This is your job.
2. `docs/DECISIONS.md` → skim headings; don't contradict an entry without asking the user.
3. `docs/BUILD_SPEC.md` → read ONLY the sections the task references (e.g. §5, §6).
4. UI work: reuse `packages/ui` (live showcase at admin `/ui`, rules in DECISIONS D-09). `design/preview.html` is a layout reference only — its pill styling and radii are superseded.

## While working

- One task at a time (task IDs like `P1-07`). Small commits: `feat(P1-07): …` / `fix(P1-07): …`.
- New decision (lib choice, schema change, deviation from spec) → append to `docs/DECISIONS.md` (3–5 lines).
- Don't refactor outside the task scope; note it under "Follow-ups" in PROGRESS instead.

## End of task (mandatory, before saying "done")

1. Tests/lint/typecheck pass for touched packages (`pnpm -F <pkg> test|lint|typecheck`).
2. Tick the task in `docs/PROGRESS.md`, add one log line: `YYYY-MM-DD P1-07 done — <what>, verify: <command/url>`.
3. Update the "Now" block (next task, anything half-done).
4. Commit.

## Context running low / stopping mid-task

Write the "Now" block in `docs/PROGRESS.md` immediately: task ID, what's done, exact next step, files touched, open problems, commands to verify. Commit as `wip(P1-07): handoff`. A fresh agent must be able to continue from that block alone.

## Reviewing another agent's work

`git log --oneline -20` + `git diff <last-reviewed-sha>..HEAD --stat`, read PROGRESS log since that sha, check against spec sections. Record review result in PROGRESS log (`review: ok` / `review: issues → P1-xx-fix`). Last reviewed sha lives in the "Now" block.

## Hard rules

- Custom build for one client. Don't clone any SaaS UI/brand/copy.
- Money in integer paise. Times UTC in DB, display Asia/Kolkata.
- Only the NestJS API writes business data. Order status changes only via `OrderService.transition`.
- Never commit secrets; use `.env.example`.
- Keep docs terse — they are read every session.
