# Changelog

## 3.3.0 — 2026-12-10

- **Side by side** (button in Today and Week, or <kbd>S</kbd>): the previous working day next to today, to prepare a day from
  what you did the day before without going back and forth. Each side moves on its own — arrows skip weekends, click the date to
  pick any day. A meeting or note you open in one side opens in that side, and you can edit it there while the other side stays on
  its day or shows another meeting: yesterday's minutes on the left, today's meeting on the right.
- **Done inbox tasks leave the inbox**: like meeting actions, a task you tick in the inbox no longer stays there. It goes to today's
  plan, done, so it is recorded on the day you did it (one undo puts it back). Done tasks already in the inbox are hidden in Week
  and Inbox; the Inbox page can still show them.

## 3.2.0 — 2026-11-17

- **Stats** (sidebar, or <kbd>E</kbd>): how loaded you are over the last 4, 12 or 26 weeks. Meetings and meeting hours per week against
  your average (this week included, with what's already planned), tasks planned and done, load by weekday, when your meetings are, a
  day-by-day map, your busiest days, where your time goes by project and who you meet most — plus plain-language conclusions: a week
  heavier or lighter than usual, meetings taking too much of the week, planning more than fits in a day, days back to back, too few
  days without meetings, your heaviest stretch. Meetings count for their `duration`/`end` properties, or 45 minutes; tasks, 30.
- **Project blocks in a day**: consecutive tasks of the same project show as one block with its name and progress. Drag the block's
  header to move them all together, or send the whole block to another day from its menu (or mark it all done). *Group by project*
  brings each project's tasks of the day together, where its first one is (undoable).
- **Focus on a project**: from a block in Today, *Focus* shows only that project's tasks and how long you've been at it; new tasks you
  add there belong to the project and go into its block. The rest of the day comes back when you leave.
- **Resizable table columns**: drag the edge of a table's header cell, in reading mode or in the editor. Widths are remembered on
  this computer for that table; double-click the edge to go back to automatic widths.

## 3.1.4 — 2026-11-11

- **The AI skill finds your vault from any folder or chat**: Panel saves where the vault is every time it starts
  (`~/.panel/where.json`) and the skill's script reads it. If Panel hasn't run on that computer, the AI asks once and remembers it
  (`set-vault PATH`); `where` shows the vault in use. Update the skill copy in `~/.claude/skills/` to get this.
- **Separate lists stay separate**: two or more blank lines between lists start a new list (Markdown would merge them into one), with
  the space you left, in reading mode.

## 3.1.3 — 2026-11-04

- **Your AI plans, not just adds**: tasks go where they'd be done in the day — preparing a meeting right before it, follow-ups right
  after, short things in the gaps between meetings, low-priority things at the end. The skill's `add-task`, `move` and `plan` take
  `--before` / `--after` (a meeting or task of that day, by its words or number), `--at HH:MM` and `--time HH:MM`; `day` numbers its
  items. The skill's instructions explain how to order a day and when to suggest another day instead.
- Lists keep their spacing in reading mode: a blank line between items shows as one, like in the editor, and more blank lines add more
  space.

## 3.1.2 — 2026-10-30

- **People, easier to browse**: group by team or by organisation, with the groups listed on the left and their counts; pick one to
  see only its people, or see everyone with the groups folded (their faces shown) instead of one endless page. Cards or a compact
  list. The names from your meetings without a card have their own entry.

## 3.1.1 — 2026-10-30

- **Taking notes in a meeting**: only one button (*Edit*); while editing, the sticky header keeps a button per section (it no longer
  scrolls away) and the folded context, and nothing else — no time, title, attendees or attachments, so the note gets the room.
- **Teams**: a person's teams are chips you add one by one, with suggestions; the attendee picker shows *Teams* and *People* in separate
  groups and finds a team by its name or "Equipo X".
- **Project codes** work inside notes too: `#CODE` takes the project's colour in the editor and in reading mode, and clicking it opens
  the project.
- "Ask them for" is now "Go to them for": the topics a person helps you with.
- The AI skill no longer turns meeting summaries into knowledge notes: knowledge is only what stays useful beyond the meeting.
- Fix: a stray "null" above the editor of any note.

## 3.1.0 — 2026-10-30

- **Meetings are the note again**, with a compact bar on top: time, attendees, attachments, *Prepare with AI*, the context folded away
  and a button per section that jumps there with the cursor ready. Works on half a laptop screen; nested lists, and clicking anywhere
  to write, behave as in any note. The separate meeting mode is gone (and with it the stray "null").
- **Whole teams as attendees** ("Equipo X" / "X team"); a person can be in several teams.
- **Project codes**: a short code per project; tasks and notes mentioning it (or `#code`) belong to the project. Project tasks carry the
  project's colour and a chip instead of a bare hashtag.
- **Meeting status** in Today and the week: not held yet, held but not processed, processed. The "For your AI" block left Today.
- **Graph**: projects, people, meetings and knowledge, how they connect and where most of it concentrates.
- *Prepare with AI* now writes a script you can read aloud: one line per topic in plain words, news first, then what you need from
  others, and how to close the meeting. Closed items are never brought up again (only reported once as news).
- Fixes: attendees typed into a dialog were lost when their suggestions were hidden at the bottom of the dialog; a half-typed name
  that fits one person is that person; Today could stop updating after editing a meeting (drag, delete); more space between
  paragraphs, and blank lines are kept in reading mode.

## 3.0.0 — 2026-10-29

Panel becomes a work memory: be in the meeting, let your AI do the paperwork.

- **Meeting mode**: agenda to tick off, quick notes (`!` your task, `@Name` someone else's, `>` decision, `?` question), tasks and
  decisions in view, and context — what's still open from the previous session and what the attendees owe you. Sections of your own
  templates show up too.
- **Recurring meetings** (`series/`): daily, weekdays, every N weeks on chosen days, monthly by date or by Nth weekday, with usual
  attendees. Sessions appear on their day and are created when you join, carrying over what was left to discuss.
- **People** (`people/`): cards with role, team and what to go to them for; their meetings and what they owe you. An attendee picker
  everywhere, and the names in your meetings without a card, created in one click.
- **Knowledge** (`knowledge/`): procedures, resources and facts, linked to projects and people.
- **Waiting on others**: a task starting with `@Name` belongs to someone else; shown in Today, on their card and in meetings.
- **For your AI**: drop or paste transcripts (.vtt, .docx), emails (.eml, Outlook .msg) or chats into `sources/`; Today lists what is
  waiting to be processed. Obvious secrets are hidden before saving.
- **Documents outside the vault**: list the folders with your templates and guides (`documents.md`, Settings → Vault); Panel lists and
  opens them (Knowledge → Documents, `file:` links, `location:` in knowledge notes) and your AI finds them with `docs`.
- **Everyday requests to your AI**: "remind me…", "we finished…" (closes the related task or logs it as done), "I learned…", "X handles…",
  "prepare the next X" (last session, open items on each side, work done since → the agenda). New commands: `find-task`, `log`, `tasks`,
  `person-set`, `prepare`, `new-session`, `docs`. *Prepare with AI* in recurring meetings copies the request.
- Tasks without syntax: *Project, person and tags…* in the task menu, and person/tags in *New task* (typing `@Ana #project` still works).
- Attachments for your AI are shown in the meeting itself, with *Add transcript* on the meeting note too.
- *Documents* has its own place in the sidebar (shortcut `D`) and documents show up in search.
- A time field you can type any way ("930", "9:30") or pick; Today's side column is shorter; sub-items of a done task are struck through.
- **Skill v2**: process meetings and sources (summary, tasks, decisions, people, knowledge; sources deleted once used), answer from memory
  with citations, prepare meetings, follow your `routines.md`. New script commands: `pending`, `meeting`, `write`, `mark-processed`,
  `source-done`, `people`, `person`, `knowledge`, `search`, `waiting`, `series`, `add-person`, `add-knowledge`.
- **Desktop only**: the web app and its browser storages (folder, GitHub, demo) are gone; panel.yous.dev is now a download page.
  `python3 server.py --demo` keeps the sample vault.
- Backwards compatible: existing vaults work as they are. Meeting sections are recognised by name in your own templates; old meetings
  are not flagged as unprocessed.

## 2.5.0 — 2026-10-27

- New editor with **live preview**, like Obsidian: notes look formatted while you write, and the Markdown of whatever is under the
  cursor shows up so you can edit it (headings, bold, links, `[[links]]`, tasks with real checkboxes, tables, images, code…).
  Also a Markdown source mode and a reading mode. Built on CodeMirror 6 (vendored, still no build step): search with Ctrl/⌘+F,
  `[[` autocompletion, lists continue on Enter.
- The editor opens where you were reading (double-click a paragraph to edit right there) instead of jumping to the end.
- **Encrypted backups** (*Settings → Backups*): one file with the whole vault, encrypted in the browser with your password
  (AES-256-GCM, PBKDF2-SHA256). Restore with the password (replaced files go to `.trash`) or save it as a plain .zip.
  Optional daily automatic copy to a folder you choose (desktop version and folder mode), e.g. a OneDrive folder for an
  encrypted copy in the cloud. A remembered password is kept as an encrypt-only key.

## 2.4.0 — 2026-10-19

- Plan meeting action items: drag them from *Meeting actions* (Today, or under the inbox in Week) onto a day, or use
  *Plan for → Today / Tomorrow / Next week / Pick a date* in their menu. The task stays in the meeting notes and the day
  links to it (`- [[meeting#^id]]`, Obsidian block links): checking it in either place is the same checkbox, and it can
  be moved between days like any task, or taken out of the plan.
- Editing a task no longer drops its time (`09:30 …`).
- Agent skill: `plan` command, and planned actions show up in `day`, `week`, `overdue` and `actions`.

## 2.3.2 — 2026-10-04

- Updates and calendar links work behind company proxies: if Python can't connect (HTTPS inspection, unreachable certificate
  revocation server) Panel retries with the system's `curl`, which uses the operating system's certificates.
- If a network blocks GitHub release downloads, the update is downloaded from the release tag's source archive on github.com
  (the same code).

## 2.3.1 — 2026-10-01

- Back and forward buttons at the top (desktop and phone) that say where they take you, like a browser inside the app; also Alt+←/→.
  Leaving the editor with "Done" doesn't add an extra step.
- Web app moved to https://panel.yous.dev.
- Phones: the start screen fits, no zoom when typing, the week opens on today.
- GitHub vaults: the editor saves every ~45 s instead of on every pause (fewer commits).
- The web app's offline cache always fetches fresh files past CDN caches.

## 2.3.0 — 2026-09-29

- **Web app** at https://jcordon5.github.io/panel/ — nothing to install. Keep the vault in a folder on your computer (Chrome/Edge/Brave)
  or in a private GitHub repository (every device, phones included, full history). Installable as an app (PWA), works offline.
- "Try it with sample data" demo mode (in memory).
- Downloads: `Panel-Windows.zip` includes Python — unzip and double-click `panel.bat`. `panel.zip` for macOS/Linux. Built automatically for every release.
- Backups clean themselves up (last 5 automatic, 10 manual, 2 previous app versions).
- Export the vault as .zip from the browser too.
- README rewritten: why Panel, use cases, comparison, privacy.

## 2.2.0 — 2026-09-29

- Calendar: Outlook desktop (Windows, via COM) and any .ics link/file (Outlook web, Google, iCloud…), with recurring events, exceptions and time zones. Events show up in Today/Week/Calendar; one click creates the meeting note and places it in the day plan.
- Updates: checks GitHub releases on start, one-click update (vault backup first, only app code replaced, automatic restart); `git pull` for git clones.
- Vault: choose its folder from Settings (OneDrive/Dropbox…), export as .zip, manual backups.
- One-line installers: `install.ps1` (Windows, downloads a private Python if needed, shortcuts) and `install.sh` (macOS/Linux).
- Settings reorganised in tabs. Meetings are placed right after the last thing that happens before them.

## 2.1.0 — 2026-09-29

- Meetings are part of the day plan: `- [[meeting]]` lines in week files, placed by time when created, draggable among tasks; dragging to another day reschedules the meeting. Renames/date changes/deletes keep the plan in sync.
- Several meeting and note templates (`templates/meeting-*.md`), template picker in the new meeting/note dialogs, template management in Settings.
- Paused/done projects: link from the sidebar to the Projects page.
- Fixed: long pages (notes, busy days, calendar panel) could not be scrolled.
- New `skills/panel-vault`: a skill + helper script so AI agents can brief you and update the vault safely.

## 2.0.0 — 2026-09-29

Complete rewrite.

- New interface: Today, Inbox, Week board, Calendar, Meetings, Board (notes), Projects; light/dark mode; English/Spanish.
- Week board with drag & drop between days, inline editing, task menu (move to today / tomorrow / next week / inbox / any date).
- Quick add from anywhere (N) with date and project; overdue tasks can be moved to today in one click.
- Real Markdown rendering (tables, callouts, wikilinks, tags, highlights, images) with interactive checkboxes.
- Editor with live preview, autosave, list continuation, [[link]] autocomplete, image paste/drop.
- Global search / command palette (Ctrl/⌘+K), keyboard shortcuts, undo for every change.
- New vault layout (ISO week files, projects with README + meetings, notes, templates, assets) documented for humans and AI agents.
- Conflict-safe writes (etags), live reload of external changes, deletes go to `.trash`.
- Cross-platform launchers (Windows, macOS, Linux), `--vault`, `--port`, `--demo`, `panel.config.json`.
- Automatic migration from the v1 `boveda/` layout.
