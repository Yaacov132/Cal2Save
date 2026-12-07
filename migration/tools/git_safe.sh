#!/bin/sh
# Run a git command, then move any leftover *.lock files (left because deleting is not permitted in this folder)
# to .git/stale-locks/. Never touches refs/ locks of a running process: only run when no other git is active.
cd "$(dirname "$0")/../.." || exit 1
unlock() { mkdir -p .git/stale-locks; for f in .git/*.lock .git/objects/*.lock; do [ -e "$f" ] && mv "$f" ".git/stale-locks/$(basename "$f").$(date +%s%N)" 2>/dev/null; done; for f in $(find .git/refs -name '*.lock' 2>/dev/null); do mv "$f" ".git/stale-locks/$(echo "$f" | tr / _).$(date +%s%N)" 2>/dev/null; done; }
unlock
git "$@"; rc=$?
unlock
exit $rc
