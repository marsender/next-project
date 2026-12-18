#!/bin/bash
#
# Production deploy, run by hand on the server as the user who runs pm2 (not root):
#   cmd/deploy.sh
#
# Stops at the first failing step.
#
# Everything runs inside main(), called on the last line: bash has then read the whole file
# before `git pull` rewrites it.

set -euo pipefail

app=next-project
port=3020
started=0

main() {
	local repo
	repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)

	if [ "$(id -u)" -eq 0 ]; then
		echo "STOP: run as the user who runs pm2, not root, nothing done" >&2
		return 1
	fi
	cd "$repo"
	if [ ! -f .env.local ]; then
		echo "STOP: no .env.local in $repo, nothing done" >&2
		return 1
	fi
	if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
		echo "STOP: local changes in the repo, nothing done" >&2
		return 1
	fi
	if ! pm2 describe "$app" >/dev/null 2>&1; then
		echo "STOP: pm2 has no $app process, nothing done" >&2
		return 1
	fi
	started=1

	step "Update code"
	git checkout main
	git pull --ff-only

	step "Install dependencies"
	# npm ci installs the committed lockfile as is, where npm install would rewrite it
	npm ci --no-fund --no-update-notifier

	step "Build"
	npm run build

	step "Restart"
	pm2 restart "$app"

	step "Check"
	wait_for 200 "http://localhost:$port/fr"
	check 200 "http://localhost:$port/fr/login"

	echo
	echo "DEPLOY OK"
}

step() {
	echo
	echo "==> $1"
}

http_code() {
	curl -s -o /dev/null -w "%{http_code}" --max-time 10 "$1" || true
}

# The server needs a few seconds to listen after the restart
wait_for() {
	local expected=$1 url=$2 code
	for _ in $(seq 1 30); do
		code=$(http_code "$url")
		if [ "$code" = "$expected" ]; then
			echo "$code $url"
			return 0
		fi
		sleep 1
	done
	echo "$url answers $code, expected $expected" >&2
	return 1
}

check() {
	local expected=$1 url=$2 code
	code=$(http_code "$url")
	if [ "$code" != "$expected" ]; then
		echo "$url answers $code, expected $expected" >&2
		return 1
	fi
	echo "$code $url"
}

# shellcheck disable=SC2329 # invoked by the EXIT trap
on_exit() {
	local rc=$?
	if [ "$rc" -ne 0 ] && [ "$started" -eq 1 ]; then
		echo "DEPLOY FAILED (exit $rc): see the first error above" >&2
	fi
}

trap on_exit EXIT

main "$@"
exit
