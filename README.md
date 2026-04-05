# SolarView EMS — QA Workspace

## What is this?

**SolarView EMS** is a Node.js + React application that simulates an Energy Management System — it shows solar site data, sends commands to devices, and streams live telemetry over MQTT.

**This workspace** gives you one script (`estorage.py`) to start that application and run automated Playwright tests against it. You don't need to know anything about Node.js or Playwright internals — just follow the steps below.

---

## First-time setup (run once)

```bash
python estorage.py install
```

This does three things:
1. Downloads the app's Node.js dependencies into `workspace/solarview-ems/node_modules/`
2. Downloads the test framework's Node.js dependencies into `workspace/qa-framework/node_modules/`
3. Downloads the Chromium browser binary that Playwright uses to run tests

This only needs to be run once. If you add new npm packages later, run it again.

---

## Normal workflow

```bash
# Step 1 — Start the application in the background
python estorage.py start
#   The app runs silently. All its output goes to .app.log
#   Visit http://localhost:3000 in your browser to confirm it's running

# Step 2 — Run all Playwright tests
python estorage.py test
#   Opens Chrome automatically, runs 23 tests across 6 files
#   Shows a live progress list in the terminal
#   Generates an HTML report when done

# Step 3 — View the HTML test report
python estorage.py report
#   Opens playwright-report/index.html in your browser
#   Shows pass/fail for every test with screenshots and traces
#   Or check a single test result in the terminal:
python estorage.py report --id 5

# Step 4 — Stop the app when you're done
python estorage.py stop
```

Or do everything in one command:
```bash
python estorage.py all   # start + test
```

---

## All commands

| Command | What it does |
|---|---|
| `python estorage.py install` | One-time dependency install + Playwright browser download |
| `python estorage.py start` | Launch the Node.js app in the background; saves its process ID to `.app.pid`; logs to `.app.log` |
| `python estorage.py stop` | Kill the background app using the saved PID; deletes `.app.pid` |
| `python estorage.py status` | Show whether the app is running and whether ports 3000 (HTTP) and 1883 (MQTT) are open |
| `python estorage.py test` | Run all 23 Playwright tests across 6 spec files |
| `python estorage.py test --list` | List all tests with numeric IDs (no browser opens) |
| `python estorage.py test --id 5` | Run only test #5 (from `--list` output) |
| `python estorage.py test --name login` | Run test(s) whose title contains "login" (case-insensitive) |
| `python estorage.py test --mode ui` | Run tests with the browser window visible (useful for debugging) |
| `python estorage.py test --headed` | Alias for `--mode ui` |
| `python estorage.py report` | Open the last HTML test report in your browser |
| `python estorage.py report --id 5` | Show pass/fail result for test #5 in the terminal |
| `python estorage.py all` | `start` + wait for ready + `test` in one command (supports same flags as `test`) |

---

## If something goes wrong

**App won't start / tests time out:**
```bash
tail -f .app.log        # watch the app's output in real time
python estorage.py status    # check if the app is running and ports are open
```

**Tests still failing after the app is running:**
```bash
python estorage.py test --name auth --mode ui   # watch the browser during the failing test
```

**Port already in use (another process is on port 3000 or 1883):**
```bash
python estorage.py stop    # stop any previously started instance
# then check if another app is using the port
```

**`.app.pid` file is stale (app crashed without cleanup):**
```bash
rm .app.pid              # delete the stale file
python estorage.py start # start fresh
```

---

## Folder structure

```
estorage/
├── estorage.py              ← the command center (this is the only script you need)
├── .app.pid                 ← created by `start`; holds the background process ID
├── .app.log                 ← all app output goes here (tail -f .app.log)
├── DOCUMENTATION.md         ← deep-dive explanations for every file and concept
├── COOKBOOK.md               ← JavaScript/TypeScript/Playwright primer
└── workspace/
    ├── solarview-ems/       ← the Node.js app under test
    └── qa-framework/        ← the Playwright test project
        └── tests/
            ├── helpers.ts   ← shared login + MQTT utilities (used by all specs)
            └── *.spec.ts    ← the 6 spec files
```

See `DOCUMENTATION.md` for a full explanation of every file, every port, and every test.
