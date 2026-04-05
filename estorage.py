#!/usr/bin/env python3
"""
estorage.py — SolarView EMS QA runner.

Usage:
  python estorage.py install              # npm install + playwright browsers
  python estorage.py start                # launch app in background
  python estorage.py stop                 # kill the background app
  python estorage.py status               # check if app is running
  python estorage.py test --list          # list all tests
  python estorage.py test                 # run all tests
  python estorage.py test --id 5          # run test #5
  python estorage.py test --name login    # run tests matching "login"
  python estorage.py test --mode ui       # run with visible browser
  python estorage.py all                  # start + run all tests
  python estorage.py all --id 5           # start + run single test
  python estorage.py report               # open HTML test report
  python estorage.py report --id 5        # terminal result for test #5
"""

import argparse, json, os, re, signal, socket, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP_DIR = ROOT / "workspace" / "solarview-ems"
QA_DIR = ROOT / "workspace" / "qa-framework"
PID_FILE = ROOT / ".app.pid"
LOG_FILE = ROOT / ".app.log"


def run(cmd, cwd=None):
    print("$", " ".join(str(c) for c in cmd))
    result = subprocess.run(cmd, cwd=cwd, shell=(sys.platform == "win32"))
    if result.returncode != 0:
        sys.exit(result.returncode)


def _port_open(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0


def _wait_for_ready(timeout=45):
    ports = [3000, 1883]
    deadline = time.time() + timeout
    sys.stdout.write("Waiting for app")
    sys.stdout.flush()
    while time.time() < deadline:
        if all(_port_open(p) for p in ports):
            print(" ready.")
            return
        sys.stdout.write(".")
        sys.stdout.flush()
        time.sleep(1)
    print(f"\nWarning: app ports not open after {timeout}s — running tests anyway.")


def _pid_alive(pid):
    if sys.platform == "win32":
        import ctypes
        handle = ctypes.windll.kernel32.OpenProcess(0x00100000, False, pid)
        if handle:
            ctypes.windll.kernel32.CloseHandle(handle)
            return True
        return ctypes.windll.kernel32.GetLastError() == 5
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


def _get_tests():
    result = subprocess.run(
        ["npx", "playwright", "test", "--list"],
        cwd=QA_DIR, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        shell=(sys.platform == "win32"),
    )
    try:
        output = result.stdout.decode("utf-8")
    except UnicodeDecodeError:
        output = result.stdout.decode(errors="replace")

    pattern = re.compile(r"(\S+\.spec\.ts):\d+:\d+\W+(.*)")
    seen, tests = set(), []
    for line in output.splitlines():
        m = pattern.search(line)
        if not m:
            continue
        title = m.group(2).strip()
        if title and title not in seen:
            seen.add(title)
            tests.append((m.group(1), title))
    return tests


# -- Commands --

def cmd_install(_args):
    run(["npm", "install"], cwd=APP_DIR)
    run(["npm", "install"], cwd=QA_DIR)
    run(["npx", "playwright", "install"], cwd=QA_DIR)


def cmd_start(_args):
    if PID_FILE.exists():
        pid = int(PID_FILE.read_text().strip())
        if _pid_alive(pid):
            print(f"App already running (PID {pid}). Use 'stop' first.")
            return
        PID_FILE.unlink()

    log = LOG_FILE.open("a")
    proc = subprocess.Popen(
        ["npm", "start"], cwd=APP_DIR, stdout=log, stderr=subprocess.STDOUT,
        start_new_session=True, shell=(sys.platform == "win32"),
    )
    PID_FILE.write_text(str(proc.pid))
    print(f"Started — PID {proc.pid}")
    print(f"Logs  → {LOG_FILE}   (tail -f .app.log)")
    print(f"App   → http://localhost:3000")


def cmd_stop(_args):
    if not PID_FILE.exists():
        print("No .app.pid found — app is not running.")
        return
    pid = int(PID_FILE.read_text().strip())
    if not _pid_alive(pid):
        PID_FILE.unlink()
        print(f"PID {pid} is already gone. Cleaned up PID file.")
        return

    print(f"Stopping PID {pid} …")
    if sys.platform == "win32":
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(pid)])
    else:
        os.killpg(pid, signal.SIGTERM)
        for _ in range(20):
            if not _pid_alive(pid):
                break
            time.sleep(0.2)
        if _pid_alive(pid):
            print("Still running — sending SIGKILL.")
            os.killpg(pid, signal.SIGKILL)
    PID_FILE.unlink()
    print("Stopped.")


def cmd_status(_args):
    if PID_FILE.exists():
        pid = int(PID_FILE.read_text().strip())
        state = "running" if _pid_alive(pid) else "dead (stale PID file)"
        print(f"PID {pid}: {state}")
    else:
        print("Not running (no .app.pid).")
    for port, label in [(3000, "HTTP"), (1883, "MQTT")]:
        print(f"  port {port} ({label}): {'OPEN' if _port_open(port) else 'closed'}")


def cmd_test(args):
    if args.list:
        tests = _get_tests()
        if not tests:
            print("No tests found. Did you run 'install'?")
            return
        for i, (file_stem, title) in enumerate(tests, 1):
            print(f"  [{i:>3}]  {file_stem:<26}  {title}")
        print(f"\n  {len(tests)} tests total.")
        return

    cmd = ["npx", "playwright", "test"]

    if args.id is not None:
        tests = _get_tests()
        if args.id < 1 or args.id > len(tests):
            print(f"Error: --id {args.id} out of range (1–{len(tests)}). Use --list.")
            sys.exit(1)
        cmd += ["--grep", re.escape(tests[args.id - 1][1])]

    elif getattr(args, "name", None) is not None:
        tests = _get_tests()
        needle = args.name.lower()
        matches = [(i + 1, f, t) for i, (f, t) in enumerate(tests) if needle in t.lower()]
        if not matches:
            print(f"Error: no tests match '{args.name}'. Use --list.")
            sys.exit(1)
        if len(matches) == 1:
            cmd += ["--grep", re.escape(matches[0][2])]
        else:
            print(f"  {len(matches)} tests match '{args.name}':")
            for idx, f, t in matches:
                print(f"    [{idx:>3}]  {f:<26}  {t}")
            print()
            cmd += ["--grep", "|".join(re.escape(t) for _, _, t in matches)]

    if args.headed or args.mode == "ui":
        cmd.append("--headed")

    run(cmd, cwd=QA_DIR)


def cmd_report(args):
    report_dir = QA_DIR / "playwright-report"

    if args.id is not None:
        report_json = report_dir / "report.json"
        if not report_json.exists():
            print("No report found. Run tests first.")
            sys.exit(1)
        tests = _get_tests()
        if args.id < 1 or args.id > len(tests):
            print(f"Error: --id {args.id} out of range (1–{len(tests)}). Use --list.")
            sys.exit(1)
        target = tests[args.id - 1][1]
        data = json.loads(report_json.read_text())

        def _walk(suites):
            for suite in suites:
                _walk(suite.get("suites", []))
                for spec in suite.get("specs", []):
                    if spec.get("title") != target:
                        continue
                    entry = (spec.get("tests") or [{}])[0]
                    status = entry.get("status", "unknown")
                    results = entry.get("results", [])
                    ms = sum(r.get("duration", 0) for r in results)
                    icon = "✓" if status == "passed" else ("○" if status == "skipped" else "✗")
                    print(f"\n  {icon} [{status.upper()}]  {target}  ({ms} ms)")
                    last = results[-1] if results else {}
                    err = last.get("error") or (last.get("errors") or [None])[0]
                    if err and isinstance(err, dict):
                        print(f"      Error: {err.get('message', '').splitlines()[0]}")

        _walk(data.get("suites", []))
    else:
        if not (report_dir / "index.html").exists():
            print("No report found. Run tests first.")
            sys.exit(1)
        run(["npx", "playwright", "show-report", str(report_dir)], cwd=QA_DIR)


def cmd_all(args):
    cmd_start(args)
    _wait_for_ready()
    cmd_test(args)


# -- CLI --

def main():
    p = argparse.ArgumentParser(description="SolarView EMS QA runner")
    sub = p.add_subparsers(dest="cmd", required=True)

    sub.add_parser("install", help="npm install + playwright browsers").set_defaults(func=cmd_install)
    sub.add_parser("start", help="Start app in background").set_defaults(func=cmd_start)
    sub.add_parser("stop", help="Stop the background app").set_defaults(func=cmd_stop)
    sub.add_parser("status", help="Check app status and ports").set_defaults(func=cmd_status)

    for name, fn in [("test", cmd_test), ("all", cmd_all)]:
        c = sub.add_parser(name, help="Run tests" if name == "test" else "Start + run tests")
        g = c.add_mutually_exclusive_group()
        g.add_argument("--list", action="store_true", help="List all tests")
        g.add_argument("--id", type=int, metavar="N", help="Run test #N")
        g.add_argument("--all", action="store_true", help="Run all tests")
        g.add_argument("--name", metavar="TEXT", help="Run tests matching TEXT")
        c.add_argument("--mode", choices=["headless", "ui"], default="headless")
        c.add_argument("--headed", action="store_true", help="Alias for --mode ui")
        c.set_defaults(func=fn)

    c = sub.add_parser("report", help="Open HTML report or --id N for terminal result")
    c.add_argument("--id", type=int, metavar="N", help="Show result for test #N")
    c.set_defaults(func=cmd_report)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
