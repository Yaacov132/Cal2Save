#!/usr/bin/env python3
"""Redacting secret scanner (no values are ever printed or stored; only type, location, sha256 prefix, length).
Scans (1) the working tree incl. untracked files and (2) all git history (all refs). Read-only."""
import hashlib, json, os, re, subprocess, sys, datetime
ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".")
PATTERNS = [
 ("google_api_key", r"AIza[0-9A-Za-z_\-]{35}", "info"),   # Firebase web keys are public by design; flagged for restriction
 ("private_key_block", r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----", "critical"),
 ("google_oauth_client_secret", r"GOCSPX-[A-Za-z0-9_\-]{20,}", "critical"),
 ("aws_access_key", r"AKIA[0-9A-Z]{16}", "critical"),
 ("anthropic_key", r"sk-ant-[A-Za-z0-9_\-]{20,}", "critical"),
 ("openai_style_key", r"sk-[A-Za-z0-9]{32,}", "high"),
 ("github_token", r"gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}", "critical"),
 ("slack_token", r"xox[baprs]-[A-Za-z0-9\-]{10,}", "critical"),
 ("jwt", r"eyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}", "high"),
 ("service_account_json", r'"type"\s*:\s*"service_account"', "critical"),
 ("tranzila_credential_assign", r"TRANZILA_(?:PASSWORD|SUPPLIER|WEBHOOK_SECRET)\s*[=:]\s*['\"]?[^\s'\"#]{4,}", "high"),
 ("generic_secret_assign", r"(?i)\b(?:api[_\-]?key|secret|passwd|password|private[_\-]?key|access[_\-]?token|auth[_\-]?token|sync[_\-]?token)\b['\"]?\s*[:=]\s*['\"][A-Za-z0-9_\-/+=.]{16,}['\"]", "medium"),
]
RX = [(n, re.compile(p), s) for n, p, s in PATTERNS]
SKIP_DIRS = {"node_modules", ".git", ".next", "out", "build", ".gradle", "Pods", "DerivedData", ".dart_tool"}
BIN_EXT = {".png",".jpg",".jpeg",".gif",".webp",".ico",".apk",".zip",".pdf",".woff",".woff2",".ttf",".jar",".class",".so",".dylib",".xcassets",".mp3",".mp4",".aab"}
findings = []
def red(v): return {"sha256_12": hashlib.sha256(v.encode()).hexdigest()[:12], "len": len(v)}
def scan_text(text, where, extra=None):
    for ln, line in enumerate(text.splitlines(), 1):
        if len(line) > 4000: line = line[:4000]
        for name, rx, sev in RX:
            for m in rx.finditer(line):
                f = {"type": name, "severity": sev, "where": where, "line": ln, **red(m.group(0))}
                if extra: f.update(extra)
                findings.append(f)
# 1) working tree
tree_files = 0
for dp, dn, fn in os.walk(ROOT):
    dn[:] = [d for d in dn if d not in SKIP_DIRS]
    for f in fn:
        p = os.path.join(dp, f)
        if os.path.splitext(f)[1].lower() in BIN_EXT: continue
        try:
            if os.path.getsize(p) > 3_000_000: continue
            with open(p, "r", encoding="utf-8", errors="ignore") as fh: t = fh.read()
        except Exception: continue
        tree_files += 1
        rel = os.path.relpath(p, ROOT)
        scan_text(t, "tree:" + rel)
# 2) history (patch text of all refs)
hist_commits = 0
proc = subprocess.Popen(["git","-C",ROOT,"log","--all","-p","--no-color","--pretty=format:@@COMMIT %H","--text"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, errors="ignore")
commit = None; cur_file = None; ln = 0
for line in proc.stdout:
    if line.startswith("@@COMMIT "): commit = line.split()[1][:10]; hist_commits += 1; cur_file=None; continue
    if line.startswith("+++ b/"): cur_file = line[6:].strip(); continue
    if line.startswith("+") and not line.startswith("+++"):
        for name, rx, sev in RX:
            for m in rx.finditer(line[:4000]):
                findings.append({"type": name, "severity": sev, "where": "history:"+(cur_file or "?"), "commit": commit, **red(m.group(0))})
# sensitive files on disk (names only) + tracked status
names = []
for dp, dn, fn in os.walk(ROOT):
    dn[:] = [d for d in dn if d not in SKIP_DIRS]
    for f in fn:
        if re.search(r"\.(p8|p12|pem|jks|keystore|mobileprovision)$|^\.env|serviceAccount|adminsdk|service-account|google-services\.json|GoogleService-Info\.plist|\.shortcut$", f):
            rel = os.path.relpath(os.path.join(dp, f), ROOT)
            tracked = subprocess.run(["git","-C",ROOT,"ls-files","--error-unmatch",rel],capture_output=True).returncode == 0
            ignored = subprocess.run(["git","-C",ROOT,"check-ignore","-q",rel]).returncode == 0
            names.append({"file": rel, "tracked": tracked, "ignored": ignored})
hist_names = subprocess.run(["git","-C",ROOT,"log","--all","--name-only","--pretty=format:"],capture_output=True,text=True).stdout.splitlines()
hist_sensitive = sorted({n for n in hist_names if re.search(r"\.(p8|p12|pem|jks|keystore)$|^\.env|(^|/)\.env|serviceAccount|adminsdk|service-account|google-services\.json|GoogleService-Info\.plist", n)})
# dedupe
seen=set(); uniq=[]
for f in findings:
    k=(f["type"],f["where"],f.get("commit"),f["sha256_12"])
    if k in seen: continue
    seen.add(k); uniq.append(f)
summary = {}
for f in uniq: summary.setdefault(f["type"], {"count":0,"severity":f["severity"]})["count"] += 1
out = {"scanned_at": datetime.datetime.utcnow().isoformat()+"Z", "tree_files_scanned": tree_files, "history_commits": hist_commits,
       "summary": summary, "sensitive_files_on_disk": names, "sensitive_names_in_history": hist_sensitive, "findings": uniq,
       "note": "values are never stored; sha256_12 lets you correlate the same secret across places"}
os.makedirs(os.path.join(ROOT,"migration/reports/security"), exist_ok=True)
json.dump(out, open(os.path.join(ROOT,"migration/reports/security/secret_scan.json"),"w"), indent=1)
print(json.dumps({"tree_files":tree_files,"history_commits":hist_commits,"summary":summary,"sensitive_files_on_disk":names,"sensitive_names_in_history":hist_sensitive}, indent=1))
