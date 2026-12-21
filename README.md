# Menstrual Care AI

Menstrual Care AI is a web journal for tracking periods and symptoms. It helps someone answer questions like "When did my last period start?" or "How often did I log cramps?" by giving them a calendar and a report based on their own entries.

## What you can do

| Page | What it shows |
| --- | --- |
| Today | Cycle day, a weekly calendar, recent wellness entries, and shortcuts for logging |
| Calendar | Saved period days, an estimated start window when enough history is available, and editable logs for earlier dates |
| Period log and Daily Log | Period dates and flow, plus daily symptoms, mood, sleep, energy, and notes |
| Trends and Reports | Cycle lengths, period durations, symptom counts, and monthly or yearly views. Reports supports CSV and consultation PDF downloads. |
| AI Insights | A general health chat and a cycle summary beside it |
| Settings | Browser reminders, English or Hindi, Discreet mode for Today, and account data controls |

A simple demo is to create a test account, save a period, open one saved date in Calendar, and download a consultation PDF. To demo the estimated window, add four period starts about 28 days apart. Use fictional entries for a presentation.

## How it works

- **Frontend:** Next.js, React, TypeScript, and CSS render the journal. The browser sends requests to the API through the Next.js server.
- **Backend:** Python and FastAPI validate requests and use the sign-in session to find the right account. SQLAlchemy reads and writes records. Alembic creates and updates the database schema. ReportLab generates PDFs.
- **Database:** A fresh local checkout uses SQLite. PostgreSQL is also supported. The [PostgreSQL guide](apps/api/POSTGRESQL.md) covers the existing local setup and backups.
- **Cycle estimates:** The app measures the gaps between saved period starts. It needs at least four dates and shows a range when recent gaps are similar. The range can change when an entry is added or edited.
- **Health chat:** Ollama runs the pretrained Qwen 3.5 2B model locally. The chat sends the current question and recent messages to Ollama. The saved cycle summary stays beside the chat. Replies are for general health education.
- **PDF sharing:** A share link gives anyone holding it access to one PDF snapshot until it expires or is revoked. New links last 24 hours by default. Links generated on localhost open on the same computer. Cross-device sharing requires a reachable HTTPS report address configured through `REPORT_SHARE_ORIGIN`.

### Project folders

| Path | Contents |
| --- | --- |
| `apps/web/src/app/` | Screens, styles, and browser-side code |
| `apps/api/app/` | Account, journal, report, and chat endpoints |
| `apps/api/migrations/` | Database schema changes |
| `apps/api/tests/` and `apps/web/e2e/` | API and browser tests |
| `ml/` | Standalone PCOS research experiment and training instructions |

The [PCOS research notes](ml/README.md) explain how Logistic Regression and Random Forest were compared using the Kerala dataset, and how the selected Random Forest was tested on a separate survey dataset. This experiment runs separately from the journal. Download the original datasets as directed in that guide to reproduce the training.

## Run it locally on Windows

Install Python 3.12 and a supported Node.js LTS release. In PowerShell, open the repository folder and run:

```powershell
py -3.12 -m venv .venv
.venv/Scripts/python.exe -m pip install -r apps/api/requirements-lock.txt
cd apps/web
npm.cmd ci
```

From the repository root, start the API in one terminal:

```powershell
cd apps/api
../../.venv/Scripts/python.exe -m alembic upgrade head
../../.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-proxy-headers
```

From the repository root, start the website in a second terminal:

```powershell
cd apps/web
npm.cmd run dev
```

Open [the local journal](http://localhost:3000/journal) and create a test account. Keep both terminals open. For a previously configured Windows checkout with a production build, `./Start-Local-Journal.ps1` starts the local services and checks that they can connect.

### Enable the local health chat

Install Ollama and run `ollama pull qwen3.5:2b`. Keep Ollama running on `127.0.0.1:11434`, then open **AI Insights → Health chat**. The core journal runs independently of Ollama. The backend also has an optional Gemini integration for journal help, disabled by default. Backend configuration examples are in [apps/api/.env.example](apps/api/.env.example).

## Run the tests

- From `apps/api`, run `../../.venv/Scripts/python.exe -m pytest tests -q`.
- From `apps/web`, run `npm.cmd run build`.
- With the local site and API running, use Microsoft Edge for the browser tests. From `apps/web`, set `$env:PLAYWRIGHT_CHANNEL = 'msedge'` and run `npm.cmd run test:e2e`. The tests use disposable accounts.

See the [local security review](SECURITY.md) for the current protections and the work needed before public hosting.
