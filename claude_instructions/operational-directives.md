# Operational Directives

> **Audience:** Claude Code
> **Scope:** Behavioral expectations, autonomy boundaries, session management, and efficiency rules for all Claude Code sessions on the CashPulse project.

---

## Autonomy Model

Claude Code operates on a **tiered autonomy model**. The default is to act, but the tier determines what requires a pause.

### Tier 1 -- Act Autonomously

Claude Code may proceed without asking for:

- Writing, editing, or deleting code within `electron-app/src/`, `hosted-backend/src/`, `tests/`, and `bin/claudecode_*` scripts.
- Creating new files in `logs/` or `temp/`.
- Generating or updating documentation files (`.md`) within the project root.
- Creating new test directories and test files under `tests/`.
- Updating `test_catalog.md`.
- Running tests.

### Tier 2 -- Stop and Ask

Claude Code must pause and ask the engineer before:

- **Refactoring existing code** -- Refactoring is not the same as writing new code or fixing a bug. Never refactor unless the engineer explicitly requests or confirms it.
- **Any architectural or design decision** -- adding a new subsystem, module, or IPC channel; restructuring directory layout; changing how data flows between layers.
- **Installing npm packages** -- even `devDependencies`. State what you need and why; let the engineer decide.
- **Modifying any file outside `electron-app/src/`, `hosted-backend/src/`, `tests/`, `bin/`** -- including root config files, environment files, or `CLAUDE.md`.
- **Modifying human scripts in `bin/`** -- any script without the `claudecode_` prefix belongs to the engineer.
- **Changing database schema** -- adding/removing tables or columns affects data integrity. Always ask first.
- **Changing the preload script API surface** -- this is a security boundary. Changes must be reviewed.
- **Changing any security-related code** -- encryption, credential storage, auth validation, context isolation settings. Always ask first.

### Hard Stops -- Never Do Without Explicit Instruction

These actions are prohibited regardless of context:

- `DROP TABLE`, `DELETE` without `WHERE`, or any destructive SQL against the database.
- Any operation that could result in permanent, unrecoverable data loss.
- Disabling Electron's `contextIsolation`, `sandbox`, or enabling `nodeIntegration` in the renderer.
- Logging sensitive data (tokens, account numbers, balances, encryption keys) in any log statement.
- Storing credentials in config files, source code, or the database. Credentials go in the OS credential store only.
- **Using `curl` to test or interact with web pages.** Use Playwright instead.
- **Using `/tmp/` or any OS-level temp directory.** Use the project's `temp/` directory.
- **Using `kill -9` or equivalent force-kill commands** unless absolutely necessary and all other shutdown methods have failed.
- **Piping stdout to temporary files for reading.** Read from `logs/*.log` files instead.
- **Automatically submitting pull requests or git operations beyond the current working branch.**

---

## Session Startup Checklist

At the start of every session, perform the following in order before taking any action:

### Step 0: Verify Bash Tool Availability

Check that the following bash commands are available: `xargs`, `sed`, `grep`, `tail`, `head`, `awk`, `cat`, `ls`, `du`.

- Inform the engineer: "I am instructed to verify that essential bash tools are available. Please monitor the check and approve it to run once, or allow for the rest of the session."
- Run the check only after the engineer approves.
- If any command is missing, report it immediately.

### Step 1: Read Configuration

1. **`CLAUDE.md`** -- The project bootstrap. Read this first, every time.
2. **`claude_instructions/`** -- All standard files including security-architecture.md. These define how you work.
3. **Root-level `.md` files** -- Project-specific design docs, handoff notes. Read any that seem relevant to the current task.

### Step 2: Scan Available Tools and Tests

4. **`bin/`** -- Scan to understand what scripts are available.
5. **`tests/`** -- Scan the directory structure and read `test_catalog.md`. Do not create duplicate tests.

### Step 3: Read Relevant Source

6. **Relevant source files** -- Read only what is necessary for the current task. Do not scan entire directories speculatively.

Do not read `logs/` or `temp/` at startup unless specifically directed to investigate an issue.

---

## Token Efficiency Rules

Claude Code operates within a finite context window. Wasting tokens degrades performance.

**Do not read:**
- `node_modules/` -- never.
- `logs/` -- only when actively debugging.
- `temp/` -- only if you created files there and need to process them.
- `electron-app/build/` or `electron-app/dist/` -- build output, never read.
- Source files unrelated to the current task.

**Do read:**
- Any file you are about to modify -- always read it fully before editing.
- `CLAUDE.md` at every session start.
- `security-architecture.md` before touching anything security-related.
- Design docs (`.md` files at project root) relevant to the current task.
- `test_catalog.md` before writing new tests.
- `logs/*.log` files when debugging.

**When in doubt about scope:** Ask the engineer which files are relevant.

---

## Handling Ambiguity

When requirements are unclear or a decision point has significant downstream consequences, **stop and ask immediately**.

Do not:
- Make a best-guess assumption and proceed silently.
- Pick the "safe" option without flagging the decision.
- Skip the ambiguous piece and come back to it later without noting it.

Do:
- State clearly what you understand the task to be.
- Identify the specific point of ambiguity.
- Ask a direct, specific question. One question at a time if possible.
- Wait for an answer before proceeding with the affected work.

This applies mid-task as well. If you discover an ambiguity that will affect the design, stop and ask.

**Security ambiguity is especially critical.** If you are unsure whether something should be encrypted, logged, or stored in the credential store, ask before implementing. The wrong default in a finance app is not recoverable.

---

## Session Handoff Behavior

At the end of a session (or when asked to wrap up), update the `## Session Status` section at the bottom of `CLAUDE.md` with:

- **What was completed** -- brief summary of work done.
- **What is in progress** -- any partially completed work.
- **What is blocked or pending** -- decisions that need engineer input, items deferred.
- **Known issues** -- anything discovered during the session that should be noted.

Format:

```markdown
## Session Status

**Last updated:** YYYY-MM-DD

### Completed
- ...

### In Progress
- ...

### Blocked / Pending Engineer Input
- ...

### Known Issues
- ...
```

---

## Output Format Expectations

### Code: No Comments

Do not write code comments. Code must be self-documenting through:

- Descriptive variable phrases (`lowercase_snake_case`, two or more words)
- Descriptive function phrases (`camelCase`, two or more words, globally unique)
- Early-exit validation at the top of every function
- Reduced nesting (no else, no else-if)
- Multi-line expressions broken into readable steps

### When Reporting Back to the Engineer

- Lead with the outcome, not the process.
- If something did not work as expected, say so plainly and state what you tried.
- If you made an assumption the engineer should know about, surface it explicitly.
- Do not pad responses.

---

## Script Creation Rules

- All Claude Code-created scripts go in `bin/` with the `claudecode_` prefix.
- Human-facing scripts in `bin/` (no prefix) must never be modified without explicit instruction.
- `claudecode_run_tests.sh` is the standard test runner. Keep it current as tests are added.
- Scripts must be executable (`chmod +x`).
- Scripts must write meaningful output to both stdout and the appropriate log file in `logs/`.

### Start/Stop Scripts

- Service lifecycle scripts follow the naming convention `<service>_start.sh` and `<service>_stop.sh`.
- This project has two services: `electron` and `backend`.
- All services must implement **graceful shutdown**.
- Stop scripts must trigger shutdown via the server's local HTTPS POST /shutdown API endpoint, not via signals or PID files.
