"""The watch on a run left on Modal (ml/research/README.md, "Before anything runs on Modal").

    python3 ml/research/watch.py <app id> <spend cap $> [cap seconds]

Ends when the app has stopped (0, with its log's step lines), when the month's metered spend passes the cap (6: the app is
stopped), at the time cap (2), or when the apps cannot be listed for 20 minutes (3). Run it in the background beside the launch."""
import json, re, subprocess, sys, time

app, cap_usd = sys.argv[1], float(sys.argv[2])
cap = int(sys.argv[3]) if len(sys.argv) > 3 else 4 * 3600
import os
CWD = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))


def run(*args, timeout=150):
    try:
        r = subprocess.run(["uvx", "modal", *args], cwd=CWD, capture_output=True, text=True, timeout=timeout)
        return r.stdout if r.returncode == 0 else None
    except subprocess.TimeoutExpired as e:
        return (e.stdout or b"").decode("utf-8", "replace") if isinstance(e.stdout, bytes) else (e.stdout or "")
    except Exception:
        return None


def steps():
    log = run("app", "logs", app, timeout=60) or ""
    return [l[:200] for l in log.splitlines() if re.search(r"t-\d{8}-[0-9a-f]{8} |Traceback|Error|exit 1|preempt", l)][-25:]


start, bad, usd = time.time(), 0, "?"
while True:
    apps = run("app", "list", "--json")
    if apps is None:
        bad += 1
        if bad >= 7: print("COULD NOT LIST the apps for 20 minutes"); sys.exit(3)
    else:
        bad = 0
        state = next((a["state"] for a in json.loads(apps) if a["app_id"] == app), "gone")
        if state.startswith("stopped") or state == "gone":
            print(f"APP ENDED ({state}); spend ${usd}"); print("\n".join(steps())); sys.exit(0)
    bill = run("billing", "summary")
    m = re.search(r"Metered Cost:\s+([0-9.]+)", bill or "")
    if m:
        usd = float(m.group(1))
        if usd > cap_usd:
            run("app", "stop", "--yes", app); print(f"SPEND: ${usd} past ${cap_usd}; app stopped"); print("\n".join(steps())); sys.exit(6)
    if time.time() - start > cap:
        print(f"CAP: still running after {cap // 60} minutes; spend ${usd}"); print("\n".join(steps())); sys.exit(2)
    time.sleep(180)
