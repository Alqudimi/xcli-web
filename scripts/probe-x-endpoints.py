#!/usr/bin/env python3
"""Probe X.com to discover current GraphQL endpoint query IDs."""
import re
import json
import urllib.request

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")


def fetch(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.read().decode("utf-8", errors="replace")


def main() -> None:
    html = fetch("https://x.com")
    scripts = re.findall(r"https://abs\.twimg\.com/responsive-web/client-web/[\w.-]+\.js", html)
    print(f"Found {len(scripts)} script URLs, unique: {len(set(scripts))}")

    candidates = [s for s in scripts if "main" in s]
    candidates += [s for s in scripts if "endpoint" in s or "api" in s]
    candidates += [s for s in scripts if s not in candidates]

    ops: dict[str, str] = {}
    pattern = re.compile(r'queryId:"([^"]+)",operationName:"([^"]+)"')
    checked = 0
    for url in candidates[:8]:
        try:
            js = fetch(url)
            checked += 1
            found = pattern.findall(js)
            for qid, name in found:
                ops[name] = qid
            print(f"{url.split('/')[-1][:60]}  -> {len(found)} ops")
        except Exception as exc:  # noqa: BLE001
            print(f"{url.split('/')[-1][:60]}  -> ERROR {exc}")

    print(f"\nChecked {checked} bundles, discovered {len(ops)} operations")
    wanted = ["SearchTimeline", "UserTweets", "UserByScreenName",
              "TweetResultByRestId", "UserTweetsAndReplies", "Followers", "Following"]
    print("\n=== KEY OPERATIONS ===")
    for name in wanted:
        print(f"{name}: {ops.get(name, 'NOT FOUND')}")
    out = "/home/z/my-project/scripts/discovered-ops.json"
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(ops, fh, indent=2, ensure_ascii=False)
    print(f"\nAll ops saved to {out}")


if __name__ == "__main__":
    main()
