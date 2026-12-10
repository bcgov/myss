#!/usr/bin/env bash
# Waits until the Tekton builds of a dev commit have finished, which includes
# restarting the dev Deployments (each build ends with `oc rollout status`),
# and says whether to test dev now.
#
#   wait-for-dev-builds.sh <sha> <app>...
#
# <app> are the apps the commit is expected to build (release.sh latest). Runs
# of the commit for other apps are waited for too. So are builds of other
# commits that are still running and less than STALE_MINUTES old, so that the
# scenarios meet a settled dev; if they outlast TIMEOUT_SECONDS, dev is tested
# anyway. Once a newer commit's build has started, that commit's run tests dev,
# so this one only waits for its own builds and answers test=false.
#
# Fails when a run of the commit fails, naming the failed task; when an
# expected app's run has not started within APPEAR_SECONDS; or when the
# commit's runs have not finished within TIMEOUT_SECONDS. Writes test=true or
# test=false to $GITHUB_OUTPUT when it is set. Needs `oc` logged in, with
# e07f31-tools as the namespace.
set -euo pipefail

[ $# -ge 2 ] || { echo "usage: wait-for-dev-builds.sh <sha> <app>..." >&2; exit 2; }
sha=$1
shift
expected=("$@")
poll=${POLL_SECONDS:-20}
appear_deadline=$((SECONDS + ${APPEAR_SECONDS:-300}))
deadline=$((SECONDS + ${TIMEOUT_SECONDS:-1800}))

# One line per relevant build run; runs without an app and a commit, such as
# promotions, are left out:
#   mine <app> <run> <status>    the app's latest run of the commit
#   other <app> <run> <status>   a recent run of another commit, not finished
#   newer <sha>                  a commit with a run started after the commit's
# The status is the Succeeded condition: True, False, or Unknown or <none>
# while the run has not finished. The listing is oldest first.
list_runs() {
  local stale_before
  stale_before=$(date -u -d "-${STALE_MINUTES:-60} minutes" +%Y-%m-%dT%H:%M:%SZ)
  oc get pipelineruns --sort-by=.metadata.creationTimestamp --no-headers \
    -o 'custom-columns=APP:.spec.params[?(@.name=="appName")].value,SHA:.spec.params[?(@.name=="commitSha")].value,NAME:.metadata.name,STATUS:.status.conditions[?(@.type=="Succeeded")].status,CREATED:.metadata.creationTimestamp' |
    awk -v sha="$sha" -v stale_before="$stale_before" '
      $1 == "<none>" || $2 == "<none>" { next }
      $2 == sha { mine[$1] = $3 " " $4; seen_mine = 1; next }
      seen_mine { newer = $2 }
      $4 != "True" && $4 != "False" && $5 >= stale_before { print "other", $1, $3, $4 }
      END {
        for (app in mine) print "mine", app, mine[app]
        if (newer != "") print "newer", newer
      }'
}

report_failure() { # <run>
  oc get "pipelinerun/$1" -o jsonpath='{.status.conditions[0].message}{"\n"}' || true
  oc get taskruns -l "tekton.dev/pipelineRun=$1" \
    -o 'custom-columns=TASK:.metadata.labels.tekton\.dev/pipelineTask,STATUS:.status.conditions[0].reason,MESSAGE:.status.conditions[0].message' || true
}

finish() { # <test: true|false> <message>
  echo "$2"
  grep "^mine " <<<"$runs" | cut -d' ' -f2- || true
  [ -z "${GITHUB_OUTPUT:-}" ] || echo "test=$1" >> "$GITHUB_OUTPUT"
  exit 0
}

while :; do
  listed=yes
  if ! runs=$(list_runs); then
    echo "::warning::Could not list the PipelineRuns; trying again."
    listed=no
    runs=""
  fi

  missing=()
  for app in "${expected[@]}"; do
    grep -q "^mine $app " <<<"$runs" || missing+=("$app")
  done

  pending=()
  others=()
  newer=""
  while read -r kind app run status; do
    case "$kind" in
      other) others+=("$app ($run)") ;;
      newer) newer=$app ;;
      mine)
        case "$status" in
          True) ;;
          False)
            echo "::error::The $app build of $sha failed ($run)."
            report_failure "$run"
            exit 1 ;;
          *) pending+=("$app") ;;
        esac ;;
    esac
  done <<<"$runs"

  if [ "$listed" = yes ] && [ ${#missing[@]} -eq 0 ] && [ ${#pending[@]} -eq 0 ]; then
    if [ -n "$newer" ]; then
      finish false "Every build of $sha has finished. A build of the newer commit $newer has started, so its run tests dev:"
    fi
    if [ ${#others[@]} -eq 0 ]; then
      finish true "Every build of $sha has finished, and no other build is running:"
    fi
  fi

  why=""
  [ "$listed" = yes ] || why=" The last attempt to list the PipelineRuns failed."
  if [ ${#missing[@]} -gt 0 ] && [ "$SECONDS" -ge "$appear_deadline" ]; then
    echo "::error::No build of ${missing[*]} started for $sha; dev would still run the previous build.$why"
    exit 1
  fi
  if [ "$SECONDS" -ge "$deadline" ]; then
    if [ "$listed" = yes ] && [ ${#missing[@]} -eq 0 ] && [ ${#pending[@]} -eq 0 ]; then
      echo "::warning::Builds of other commits still running after the time limit: ${others[*]}. Testing dev anyway."
      finish true "Every build of $sha has finished:"
    fi
    echo "::error::Builds of $sha still running after the time limit: ${pending[*]:-none}${missing[*]:+; not started: ${missing[*]}}.$why"
    exit 1
  fi
  sleep "$poll"
done
