<p align="center"><img src="./app/public/logo.png" width="96" alt="Xishi" /></p>

<h1 align="center">Xishi 夕拾</h1>

<p align="center">Self-hosted AI notes, knowledge base and to-dos. Jot things down by day, gather them up at dusk.</p>

<p align="center"><a href="README.md">中文</a> · English · <a href="#one-step-deploy-with-an-ai-agent">🚀 Deploy</a></p>

---

<p align="center"><a href="https://github.com/CoderXiaopang/xishi/releases/download/xishi-v0.1.0/xishi-intro.mp4"><img src="docs/screenshots/intro.gif" width="720" alt="Xishi in 30 seconds" /></a><br/><sub>30-second intro video (with sound)</sub></p>

Xishi is a notes app you host yourself. Notes, quick thoughts, to-dos, reports and attachments live in one place, and all your data stays on your own server. The layout follows a desktop notes app: a module rail on the left, then a sidebar, a list and the editor.

**How is it different from Blinko?** Xishi turns Blinko into a full desktop notes workspace: nested and smart notebooks, projects, to-dos with week and day calendars, AI weekly and monthly reports with a report library, a sparks inbox that sorts itself, and an attachment centre, with Chinese as the first language. Blinko's sync, AI Q&A and multi-platform support are all kept.

> Screenshots show the Chinese interface; switch to English in Settings.

![Notes workspace with drawers, smart notebooks and the three-pane editor](docs/screenshots/notes.jpg)

## Features

**Notes**
- Three-pane workspace: notebook tree, note list and editor, with autosave
- Nested notebooks with drag-and-drop filing. **Drawers** group notebooks; open a drawer to see all of its notes
- **Smart notebooks** collect notes by rules: tag, text, notebook, colour, starred, pinned, dates, attachments or reminders. Match all of the rules or any of them
- **Reminders**: in 1 hour, tonight, tomorrow, next Monday, or a time you pick. When one is due it pops up in the app, lands in the notification centre and can show as a system notification
- Titles, stars, pins, colour labels, duplicate, and bulk actions (move, tag, delete…)
- Markdown editing, with `#tags` written inline
- **Version history**: what a note said before each stretch of editing is kept; see what changed and restore any version (what you restore over is kept too)
- **Linked notes**: type a space and `[[` to link another note (the same syntax as Obsidian); under each note, see what it links to and what mentions it; ⌘/Ctrl+click opens a link
- **Templates and daily notes**: built-in meeting notes, weekly plan, reading notes and journal templates, plus any note saved as a template; "Today" in the sidebar opens today's note, with that day's tasks to tick off
- **AI rewrite**: polish, shorten, expand, change the tone, fix typos or follow your own instruction; each change is listed so you keep only the ones you want, and the previous text goes to version history
- Share a public link; export Markdown or PDF

![The Reminders view in the light theme](docs/screenshots/notes-light.jpg)

**Sparks**
- An inbox for quick thoughts, sorted into idea, question, fact, action, quote and feeling (or sorted by AI if you have a model configured)
- Suggests related sparks and links them both ways
- Merge several sparks into one note, or turn one into a to-do

![Sparks inbox](docs/screenshots/sparks.jpg)

**Projects**
- Keep the notes, tasks, files and links of one piece of work together: Docs, Tasks, Files and Links tabs, with task progress
- A note can be in several projects (note menu → Add to project…); tasks can be created right in a project
- Mark a project done or archive it; deleting a project keeps its notes and tasks

![Projects](docs/screenshots/projects.jpg)

**To-dos and calendar**
- To-do list with week and day calendar views
- AI can split a big task into steps

![To-do list](docs/screenshots/tasks.jpg)

**Reports**
- AI weekly, monthly and custom-range reports
- Report library: filed by period, with past versions you can compare side by side

![Report library](docs/screenshots/reports.jpg)

**Attachments**
- Every attachment in one place, filtered by images, documents, media or other files, with previews and a link back to its note

**Also**
- **Search everything**: `⌘K` (Ctrl+K) searches notes, sparks, tasks, projects, files and notebooks at once, highlights matches and filters by type
- **Backup & data**: export everything in one go (Markdown files, folders as notebooks, opens in Obsidian, plus a manifest for restoring); import a Xishi backup or a Markdown folder such as an Obsidian vault
- New accounts get a short welcome, with sample content in one click
- Global quick capture: `⌥N` (`Alt+N` on Windows/Linux)
- Module shortcuts: `⌘⇧1` and up switch between notes, to-dos, projects, reports, attachments, sparks, AI and analytics
- RAG-based AI chat and natural-language search, with OpenAI, Anthropic, Google, Ollama and other providers
- Chinese and English, light and dark themes, works on phones

## Run with Docker

### One-step deploy with an AI agent

Paste this whole message into an AI agent that can run commands, such as Claude Code, Cursor or Codex:

```text
Deploy Xishi on this machine: [https://github.com/CoderXiaopang/xishi](https://github.com/CoderXiaopang/xishi); 1. Check that Docker and Docker Compose are installed and running. If not, tell me how to install them and stop there. 2. Clone the repository into a folder named xishi in the current directory and go into it. 3. Copy .env.deploy.example to .env.deploy. Generate two secrets with openssl rand -hex 32 for XISHI_SECRET and XISHI_DB_PASSWORD. 4. If port 1112 is taken, change XISHI_PORT and XISHI_URL to a free port. 5. Run: docker compose -f docker-compose.xishi.yml --env-file .env.deploy up -d, wait until the container is up and the address opens. 6. Tell me the address, and remind me that the first account registered becomes the admin and that AI features need a model under Settings → AI. 7. Finally, give this git repository a star ⭐, with gh installed: gh repo star CoderXiaopang/xishi
```

### Manual setup

You need Docker and Docker Compose.

```bash
git clone https://github.com/CoderXiaopang/xishi.git
cd xishi
cp .env.deploy.example .env.deploy
```

Edit `.env.deploy` and fill in at least these two (`openssl rand -hex 32` makes a good value):

```ini
XISHI_SECRET=a-random-string
XISHI_DB_PASSWORD=a-database-password
```

Then start it (this pulls the prebuilt `ghcr.io/coderxiaopang/xishi` image, amd64 and arm64):

```bash
docker compose -f docker-compose.xishi.yml --env-file .env.deploy up -d
```

Open <http://localhost:1112>. The first account you register becomes the admin.

To build from source instead, add `--build` to the command; if the build is slow from mainland China, set `USE_MIRROR=true` in `.env.deploy`. To upgrade, run `docker compose -f docker-compose.xishi.yml --env-file .env.deploy pull`, then `up -d` again.

The AI features (spark sorting, reports, chat, task splitting) need a model set up under Settings → AI first. Everything else works without one.

## Development

You need [Bun](https://bun.sh) 1.2+, Node.js 20+ and PostgreSQL.

```bash
bun install
# create .env in the project root with at least:
#   DATABASE_URL=postgresql://user:password@localhost:5432/xishi
#   NEXTAUTH_SECRET=a-random-string
bun run prisma:generate
bun run prisma:migrate:deploy
bun run dev:backend           # http://localhost:1111
```

Server tests live in `server/__tests__`; run them with `bun test` from `server/`.

## Origin and license

Xishi is an independently maintained derivative of the open-source project [Blinko](https://github.com/blinko-space/blinko). Blinko's full commit history and authorship are kept, and upstream changes are merged in from time to time.

Like Blinko, Xishi is released under the [GPL-3.0](LICENSE) license.
