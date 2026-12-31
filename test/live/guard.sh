#!/usr/bin/env bash
# Every guard case at once, each in its own throwaway session (Haiku). About a minute.
cd "$(dirname "$0")" || exit 2
out=$(mktemp -d) fail=0
cases=(${@:-bypass conversation act sure background midturn normal auto nohook broken agents})
for c in "${cases[@]}"; do node guard.mjs "$c" > "$out/$c" 2>&1 & pids[${#pids[@]}]=$!; done
for i in "${!cases[@]}"; do wait "${pids[$i]}" || fail=1; cat "$out/${cases[$i]}"; done
exit $fail
