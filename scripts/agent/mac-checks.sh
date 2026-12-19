#!/usr/bin/env bash
# mac-checks.sh — the Rust checks a branch passes on the Mac before it merges: clippy and the tests of the backend's and the browser's workspaces (scripts/agent/crates.mjs), and the wasm builds.
# It checks the worktree it is run from, skipping an area the branch did not touch since main (apps/k7-daw-engine/scripts/ci/areas.mjs); `--all` runs both.
# `--narrow` checks only the crates of each workspace touched since K7_CRATES_BASE and those depending on them (scripts/agent/affected-crates.mjs).
# `--narrow` also filters the slow twins and churn tests by piece (scripts/agent/affected-tests.mjs; K7_TESTS=all runs them all).
# `--clippy` (with `--narrow`) stops after clippy; a failed test is rerun alone and a load flake is carried past (scripts/agent/rerun-failed.sh).
# What a reader gets wrong: CI does not run these for a branch any more (docs/agent-playbook.md), so a skipped check here is skipped everywhere.
set -euo pipefail
# shellcheck source=throttle.sh
. "$(dirname "$0")/throttle.sh" "$@"
root="$(git rev-parse --show-toplevel)"
cd "$root"
# The worktree's one build folder, the agent's own: a check reuses what the agent already compiled (docs/agent-playbook.md).
target="${K7_TARGET_DIR:-$HOME/.cache/k7-$(basename "$root")}"
eval "$(node apps/k7-daw-engine/scripts/sccache.mjs agent --export)"
# shellcheck source=rerun-failed.sh
source "$root/scripts/agent/rerun-failed.sh"
clippy_only=""
[ "${2:-}" = "--clippy" ] && clippy_only=1
if [ "${1:-}" = "--all" ]; then areas="backend browser"; else areas="$(K7_AREAS_BASE="${K7_GATE_BASE:-main}" node apps/k7-daw-engine/scripts/ci/areas.mjs)"; fi
crates="--workspace"
browser_crates="--workspace"
# Under --narrow a piece's twins and churn tests run only when that piece changed (affected-tests.mjs); the merge gate runs them all.
slow_filter=""
if [ "${1:-}" = "--narrow" ]; then
  crates="$(node scripts/agent/affected-crates.mjs)"
  browser_crates="$(node scripts/agent/affected-crates.mjs browser)"
  [ -n "$browser_crates" ] || areas="${areas/browser/}"
  slow_filter="$(node scripts/agent/affected-tests.mjs)"
fi
[ -n "$crates" ] || areas="${areas/backend/}"
echo "mac-checks: areas [$areas], backend crates [$crates], browser crates [$browser_crates], target $target"
tests() {
  [ -z "$clippy_only" ] || return 0
  if cargo nextest --version > /dev/null 2>&1; then
    # The filter names backend tests: only the backend's call carries it.
    K7_NEXTEST_FILTER="${suite_filter:-}" rerun_nextest --locked --target-dir "$target" --no-fail-fast "$@"
  else
    cargo test --locked --target-dir "$target" --no-fail-fast "$@"
  fi
}
if [[ " $areas " == *" backend "* ]]; then
  # shellcheck disable=SC2086 # one word per -p flag
  (cd apps/k7-daw-backend && suite_filter="$slow_filter" && cargo clippy --locked --target-dir "$target" $crates --all-targets -- -D warnings && tests $crates)
fi
if [[ " $areas " == *" browser "* ]]; then
  # A folder of its own: the two workspaces resolve their dependencies apart, and one check never waits on the other's lock.
  target="$target-browser"
  node apps/k7-daw-wasm/verbs/scripts/catalogue.mjs --check
  # shellcheck disable=SC2086 # one word per -p flag
  plan="$(node scripts/agent/crates.mjs plan $browser_crates)"
  cd apps/k7-daw-wasm
  cargo fmt --all --check
  # shellcheck disable=SC2086 # the plan's flags are one word each
  while IFS='|' read -r kind crate flags build; do
    case "$kind" in
      lint) cargo clippy --locked --target-dir "$target" --all-targets $flags -- -D warnings ;;
      test) tests $flags ;;
      also) tests -p "$crate" $flags ;;
      wasm)
        echo "mac-checks: $crate for wasm32"
        cargo clippy --locked --target wasm32-unknown-unknown -p "$crate" $flags --target-dir "$target" -- -D warnings
        if [ -n "$build" ] && [ -z "$clippy_only" ]; then cargo build --locked --target wasm32-unknown-unknown -p "$crate" $flags --target-dir "$target"; fi
        ;;
    esac < /dev/null
  done <<< "$plan"
  cd "$root"
fi
echo "mac-checks: passed"
