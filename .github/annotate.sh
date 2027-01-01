#!/bin/bash
# Runs a command and repeats the end of its output as an annotation, readable without signing in.
set -o pipefail
"$@" 2>&1 | tee /tmp/step.log; s=$?
lvl=notice; [ $s = 0 ] || lvl=error
msg=$(tail -n 45 /tmp/step.log | tail -c 3500 | sed 's/%/%25/g; s/\r//g' | awk '{printf "%s%%0A", $0}')
echo "::$lvl title=$(basename "${@: -1}")::$msg"
exit $s
