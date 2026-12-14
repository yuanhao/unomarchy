"""Summarize JSON lines on stdin. Keep incomplete runs visible."""
import json
from statistics import median
import sys

groups = {}
for line in sys.stdin:
    row = json.loads(line)
    key = row["app"], row["busy"], row["settleMs"]
    groups.setdefault(key, []).append(row)

for key, rows in groups.items():
    complete = [r for r in rows if r.get("readyMs") and not r.get("failure")
                and not r.get("errors") and len(r.get("typeMs", [])) == 5
                and [int(y or 0) for _, y in r.get("wheel", [])] == [120, 240, 360, 480, 600]]
    print(*key, f"{len(complete)}/{len(rows)} complete")
    if not complete:
        continue
    for field in ("windowMs", "readyMs", "loopMs", "pssDeltaKiB"):
        print(field, median(r[field] for r in complete))
    print("keyMs", median(ms for r in complete for ms in r["typeMs"]))
    print("wheelMs", median(ms for r in complete for ms, _ in r["wheel"]))
