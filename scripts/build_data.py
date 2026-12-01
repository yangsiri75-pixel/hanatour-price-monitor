"""Build the browser's offline data file from one monitor data directory."""

import argparse
import csv
import json
import os
import tempfile
from collections import defaultdict
from pathlib import Path


def number(value):
    return None if value in ("", None) else int(value)


def observed_values(row):
    return (
        number(row["adtAmt"]),
        number(row["chdAmt"]),
        number(row["infAmt"]),
        number(row["remaSeatCnt"]),
        number(row["seatCnt"]),
        {"Y": True, "N": False}.get(row["depFixYn"]),
        row["saleProdCd"],
        row["bkngStatCd"] or None,
    )


def current_departure(row):
    adult, child, infant, remaining, seats, confirmed, code, booking = observed_values(row)
    return {
        "code": code,
        "adult": adult,
        "child": child,
        "infant": infant,
        "remaining": remaining,
        "seats": seats,
        "confirmed": confirmed,
        "booking": booking,
        "departTime": row.get("depTm"),
        "arriveDay": row.get("arrDay"),
        "arriveTime": row.get("arrTm"),
    }


def read_history(path):
    by_run = defaultdict(dict)
    with path.open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            key = (row["product_id"], row["depDay"])
            by_run[row["run_at"]][key] = observed_values(row)
    return by_run


def summarize_runs(products, runs, by_run):
    prices, added, removed = [], [], []
    previous = {}
    for index, run_at in enumerate(runs):
        current = by_run[run_at]
        today = run_at[:10].replace("-", "")
        for (product_id, day), values in sorted(current.items()):
            history = products[product_id]["history"]
            series = history.setdefault(day, {"count": 0, "points": []})
            series["count"] += 1
            points = series["points"]
            event = {"product": product_id, "day": day, "run": index}
            if index and (product_id, day) not in previous:
                added.append({**event, "adult": values[0]})
            if points:
                # Compare against the last observed fare, even across a gap.
                # A price change's gap counts the intervening unobserved runs.
                last = points[-1]
                gap = index - last[1] - 1
                if last[2] is not None and values[0] is not None and last[2] != values[0]:
                    prices.append({**event, "old": last[2], "new": values[0], "gap": gap})
                if gap == 0 and tuple(last[2:]) == values:
                    last[1] = index
                    continue
            # Inclusive run span, followed by all eight fields from observed_values.
            points.append([index, index, *values])
        for product_id, day in sorted(previous.keys() - current.keys()):
            # The collector doesn't count departures naturally aging out of its window.
            if day >= today:
                removed.append({"product": product_id, "day": day, "run": index,
                                "adult": previous[product_id, day][0]})
        previous = current
    return {"prices": prices, "added": added, "removed": removed}


def build(directory):
    snapshot = json.loads((directory / "latest.json").read_text(encoding="utf-8-sig"))
    changes = json.loads((directory / "changes.json").read_text(encoding="utf-8-sig"))
    by_run = read_history(directory / "history.csv")
    runs = sorted(by_run)
    if not runs or runs[-1] != changes["run_at"]:
        raise ValueError("history.csv and changes.json must end at the same collection")

    snapshot_values = {(pid, day): observed_values(row) for pid, product in snapshot.items()
                       for day, row in product["dates"].items()}
    if snapshot_values != by_run[runs[-1]]:
        raise ValueError("latest.json and the final history.csv collection differ")

    products = {}
    for product_id, product in snapshot.items():
        products[product_id] = {
            "id": product_id,
            "label": product["label"],
            "dates": {day: current_departure(row) for day, row in sorted(product["dates"].items())},
            "history": {},
        }
    for current in by_run.values():
        for product_id, _day in current:
            if product_id not in products:
                products[product_id] = {"id": product_id, "label": product_id, "dates": {}, "history": {}}

    events = summarize_runs(products, runs, by_run)
    config_path = directory.parent / "config.json"
    config = json.loads(config_path.read_text(encoding="utf-8-sig")) if config_path.is_file() else {}
    return {"runAt": runs[-1], "runs": runs, "products": list(products.values()),
            "events": events, "latestChanges": changes, "productPageUrl": config.get("product_page_url")}


def write_script(data, destination):
    encoded = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    encoded = encoded.replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    destination.parent.mkdir(parents=True, exist_ok=True)
    temp = tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", newline="\n",
                                       dir=destination.parent, delete=False)
    try:
        with temp:
            temp.write("window.HANA_DATA=" + encoded + ";\n")
        os.replace(temp.name, destination)
    finally:
        Path(temp.name).unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("data_directory", type=Path)
    parser.add_argument("--output", type=Path,
                        default=Path(__file__).resolve().parents[1] / "dist" / "data-source.js")
    options = parser.parse_args()
    data = build(options.data_directory)
    write_script(data, options.output)
    print(f"{data['runAt']} KST, {len(data['runs'])} collections, {len(data['products'])} products")
