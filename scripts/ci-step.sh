#!/usr/bin/env bash
# The shell of every `run:` step in ci.yml (jobs.ci.defaults.run.shell).
# Runs the step's script exactly as GitHub's default bash shell would
# (bash --noprofile --norc -eo pipefail) and also keeps its output in
# $RUNNER_TEMP/ci-logs/<step id>.log, so the last step (scripts/ci-report.py)
# can say in the run summary why a step failed. The exit code is the script's.
mkdir -p "$RUNNER_TEMP/ci-logs"
set -o pipefail
bash --noprofile --norc -eo pipefail "$1" 2>&1 | tee "$RUNNER_TEMP/ci-logs/${GITHUB_ACTION:-step}.log"
