# shellcheck shell=bash
# Shared helpers for cron-find-gigs.sh and cron-verify-gigs.sh. Sourced, never
# executed: the caller sets PROJECT_DIR and LOG_FILE before sourcing.

log() { echo "$(date -Iseconds) $*" >>"$LOG_FILE"; }

# Serialise the two jobs on one lockfile. Both start with `git checkout -f
# --detach`, so a second run sharing the checkout pulls the ground out from
# under the first. The lockfile is untracked, so `git reset --hard` leaves it
# alone.
#
# Waits rather than giving up the moment it finds the lock held: an instant
# exit would silently skip the whole slot. Bounded, though, so a stuck holder
# can never make this run outlive the unit's TimeoutStartSec.
take_lock() {
    local wait_secs="${LOCK_WAIT_SECS:-900}"

    # Held across the re-exec in sync_checkout: fd 9 stays open through exec, so
    # taking it again here would be this process waiting on its own lock.
    if [[ "${CRON_LOCK_HELD:-}" == "1" ]]; then
        return 0
    fi
    exec 9>"${PROJECT_DIR}/.cron.lock"
    if flock -w "$wait_secs" 9; then
        export CRON_LOCK_HELD=1
        return 0
    fi
    log "Lock held by the other gig job for ${wait_secs}s, skipping this run"
    return 1
}

# Bring the worktree to origin/main and then re-exec, because this script and
# the library it sources are themselves among the files the checkout can change.
# bash reads a script incrementally, so a run that carried on after swapping its
# own source out would execute the remainder of a different file from a stale
# byte offset. Re-exec is also why the lock is held on a fd rather than retaken.
#
# Detached at origin/main rather than rebasing: a conflict can then never wedge
# the job, and there is no local branch to collide with the one the main
# checkout has out.
sync_checkout_and_reexec() {
    if [[ "${CRON_SYNCED:-}" == "1" ]]; then
        return 0
    fi
    {
        git fetch origin
        git checkout -f --detach origin/main
        git reset --hard origin/main
        # The skills build and test in this checkout, so its node_modules must
        # match the lockfile it just checked out.
        pnpm install --frozen-lockfile
    } >>"$LOG_FILE" 2>&1
    export CRON_SYNCED=1
    log "Synced to origin/main, re-executing to pick up the checked-out scripts"
    exec "$0" "$@"
}

# Claude Code stops web searches at 200 per session, counted across every
# subagent. A find run wants about 25 per pollie for 15 pollies; at the default,
# the last several get no searches and still count as searched.
export CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION="${CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION:-600}"

# Run one skill through the shared dotfiles dispatcher, leaving its exit status
# in AGENT_EXIT rather than swallowing it: a crashed agent and a genuinely quiet
# run both produce no diff, and only the exit code tells them apart afterwards.
#
# claude-sub is the default, so an unset environment still runs native Claude
# Code against Ben's subscription. Selecting another profile per job is a
# matter of an Environment= drop-in on the .service --- never the .timer, since
# editing a timer with Persistent=true fires an immediate catch-up of both gig
# timers at once.
#
# AGENT_MODEL is read directly by agent-run. Unset takes the profile's default
# model, or the native CLI's default when the profile does not declare one.
#
# Permissions go through the runner-agnostic --bypass-permissions rather than a
# --claude-* or --codex-* flag, because the profile is a drop-in away from
# changing and agent-run rejects an option aimed at a runner the profile does
# not select. Naming one runner's flag here made the whole job depend on which
# profile happened to be configured: the hardcoded --codex-sandbox exited 2
# under the default claude-sub profile for a day, and every run in between
# reported a quiet "nothing found" rather than a failure.
run_agent() {
    local skill="$1"
    local profile="${AGENT_PROFILE:-claude-sub}"
    local model="${AGENT_MODEL:-}"
    local bin="${AGENT_RUN_BIN:-/home/ben/.dotfiles/bin/agent-run}"
    local -a cmd=(
        "$bin"
        --profile "$profile"
        --cwd "$PROJECT_DIR"
        --bypass-permissions
    )
    local -a describe_cmd=("$bin" --profile "$profile")

    if [[ -n "$model" ]]; then
        cmd+=(--model "$model")
        describe_cmd+=(--model "$model")
    fi
    cmd+=("/${skill}")
    describe_cmd+=(--describe)

    if [[ ! -x "$bin" ]]; then
        log "Agent dispatcher ${bin} is not executable"
        exit 1
    fi

    # Recorded before the agent is invoked, so a killed run is still attributable.
    log "Agent: $("${describe_cmd[@]}" 2>&1)"

    set +e
    "${cmd[@]}" >>"$LOG_FILE" 2>&1
    AGENT_EXIT=$?
    set -e
    if [[ $AGENT_EXIT -eq 0 ]]; then
        log "Agent exited 0"
    else
        log "Agent exited ${AGENT_EXIT}, output may be partial"
    fi
}

# End the run, failing the unit when the agent did.
#
# Nothing else answers "did the agent work?". A dead agent and a genuinely quiet
# search leave the same absent diff, so the caller's "nothing to commit" branch
# reports both as success --- which is how a hardcoded dispatcher flag killed
# every run for a day from 2026-08-25 while the log said "No new gigs found" and
# systemd said the unit was fine. Exiting with the agent's own status makes the
# failure visible to `systemctl --user --failed` and to the health check that
# reads it, and preserves the exit code itself for diagnosis.
#
# This fires even when the run committed and opened a PR: partial work is still
# a fault, and the PR body saying "partial" only reaches whoever opens the PR.
finish_run() {
    local exit_code="${AGENT_EXIT:-0}"
    if [[ $exit_code -ne 0 ]]; then
        log "=== ${JOB_NAME} finished, failing the unit: agent exited ${exit_code} ==="
        exit "$exit_code"
    fi
    log "=== ${JOB_NAME} finished ==="
}

# Format what the agent wrote before it is staged. CI runs `oxfmt --check`, and
# an agent that rewrites a whole data file rather than editing entries in place
# leaves it in JSON.stringify's layout, which fails that check and blocks every
# deploy until someone reformats the file by hand. A formatter failure is
# logged and the run carries on: unformatted data is better than no PR.
format_data() {
    pnpm exec oxfmt "$@" >>"$LOG_FILE" 2>&1 ||
        log "oxfmt failed on $*, committing it unformatted"
}

# Replay this run's data-only commit onto current origin/main before pushing.
#
# A run commits against the tree it checked out, which is stale by the time the
# run finishes --- and origin/main is a shared ref across every worktree of this
# repo, so a fetch anywhere moves it under a running job. GitHub squash-merges a
# PR against main's tip, so a branch built on a stale base does not merely omit
# what landed in between, it reverts it. This is not hypothetical: it clobbered
# a skill and two docs on 2026-08-16.
#
# Rebasing one data-only commit cannot wedge the job: a conflict aborts, the
# worktree goes back to origin/main, and the run fails loudly for the health
# check to pick up.
rebase_onto_main() {
    git fetch origin >>"$LOG_FILE" 2>&1
    if git rebase origin/main >>"$LOG_FILE" 2>&1; then
        return 0
    fi
    git rebase --abort >>"$LOG_FILE" 2>&1 || true
    git checkout -f --detach origin/main >>"$LOG_FILE" 2>&1 || true
    log "Could not replay this run's data commit onto origin/main, leaving it unpushed"
    return 1
}

# The search-throttle state files (data/find-state.json, data/verify-state.json)
# are untracked: they are machine bookkeeping, not reviewable content, and
# routing them through a PR made the throttle depend on how quickly that PR was
# merged. Untracked files survive `git checkout -f --detach` and `git reset
# --hard`, so the copy in the cron worktree is simply always there, and is
# authoritative.
#
# It is mirrored onto a long-lived branch so it is durable and inspectable
# without ssh. Nothing in a run depends on that mirror succeeding.
STATE_BRANCH="${STATE_BRANCH:-cron-state}"

# Echo the mirror ref, or fail if there is no mirror yet.
state_mirror_ref() {
    local ref="refs/remotes/origin/${STATE_BRANCH}"
    git fetch -q origin "+refs/heads/${STATE_BRANCH}:${ref}" 2>/dev/null || return 1
    git rev-parse -q --verify "$ref"
}

# Restore any state file that is missing --- a fresh worktree, or the first run
# after these files stopped being tracked, where checking out a commit that no
# longer contains them deletes them. Never overwrites a file that is present:
# local is authoritative, the mirror is only a fallback.
load_state() {
    local ref f
    if ! ref="$(state_mirror_ref)"; then
        log "No ${STATE_BRANCH} mirror yet, using whatever state is on disk"
        return 0
    fi
    for f in "$@"; do
        [[ -f "$f" ]] && continue
        if git cat-file -e "${ref}:${f}" 2>/dev/null; then
            git show "${ref}:${f}" >"$f"
            log "Restored ${f} from ${STATE_BRANCH}"
        fi
    done
}

# Mirror the state files onto the state branch, best effort. Built from plumbing
# against a scratch index so it never touches HEAD, the real index, or the
# working tree, and so it cannot disturb the PR the caller is about to open.
mirror_state() {
    local tmp_index tree parent commit ref
    local -a parent_args=()

    ref="refs/remotes/origin/${STATE_BRANCH}"

    tmp_index="$(mktemp -u)"
    # Seed the scratch index from the current mirror before adding this job's
    # files. write-tree serialises the whole index, so without the seed the tree
    # holds only "$@" and the commit deletes every path the other job owns. That
    # is how data/verify-state.json disappeared from the branch on 2026-08-16:
    # the seed carried both files, then the next find run replaced the tree with
    # find-state.json alone. Each job must carry the other's state forward.
    if git rev-parse -q --verify "$ref" >/dev/null &&
        ! GIT_INDEX_FILE="$tmp_index" git read-tree "$ref" 2>>"$LOG_FILE"; then
        log "Could not read the ${STATE_BRANCH} mirror; writing only this job's state"
    fi
    if ! GIT_INDEX_FILE="$tmp_index" git add --force -- "$@" 2>>"$LOG_FILE"; then
        log "Could not stage state for the ${STATE_BRANCH} mirror, skipping it"
        rm -f "$tmp_index"
        return 0
    fi
    tree="$(GIT_INDEX_FILE="$tmp_index" git write-tree)"
    rm -f "$tmp_index"

    if parent="$(git rev-parse -q --verify "$ref")"; then
        parent_args=(-p "$parent")
        if [[ "$(git rev-parse "${parent}^{tree}")" == "$tree" ]]; then
            log "State unchanged, nothing to mirror"
            return 0
        fi
    fi

    commit="$(git commit-tree "$tree" "${parent_args[@]}" \
        -m "state: ${JOB_NAME:-cron} $(date -Iseconds)")"
    if git push -q origin "${commit}:refs/heads/${STATE_BRANCH}" 2>>"$LOG_FILE"; then
        log "Mirrored state to ${STATE_BRANCH}"
    else
        log "Could not push the ${STATE_BRANCH} mirror; local state still authoritative"
    fi
}
