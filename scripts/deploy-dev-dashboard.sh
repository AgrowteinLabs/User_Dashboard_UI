#!/usr/bin/env bash
set -euo pipefail
revision=$1
checksum=$2
[[ $revision =~ ^[0-9a-f]{40}$ && $checksum =~ ^[0-9a-f]{64}$ ]]
site=/srv/agrowtrack-dev/user
port=5173

exec 9>"/run/agrowtrack-dev-user-deploy.lock"
flock -w 60 9
release=$(mktemp -d "$site/releases/$revision.XXXXXXXX")
artifact=$(mktemp)
trap 'rm -f -- "$artifact"' EXIT
aws s3 cp --only-show-errors --region us-east-1 \
  "s3://agrowtrack-dev-releases-985539771936-us-east-1/releases/user/$revision.tar.gz" "$artifact"
printf '%s  %s\n' "$checksum" "$artifact" | sha256sum -c -
tar --extract --gzip --file "$artifact" --directory "$release" --no-same-owner
test -s "$release/index.html"
chmod -R a+rX "$release"
chmod 755 "$release"

previous=$(readlink "$site/current" || true)
ln -sfn "$release" "$site/current"
if curl --fail --silent --output /dev/null "http://127.0.0.1:$port/" &&
   curl --fail --silent --output /dev/null "http://127.0.0.1:$port/health"; then
  printf 'Development user dashboard and API proxy passed health checks for %s\n' "$revision"
  while IFS= read -r -d '' old; do
    if [[ $old != "$release" && $old != "$previous" ]]; then rm -rf -- "$old"; fi
  done < <(find "$site/releases" -mindepth 1 -maxdepth 1 -type d -name '*.*' -print0)
else
  if [[ -n $previous ]]; then
    ln -sfn "$previous" "$site/current"
  else
    rm -- "$site/current"
  fi
  echo "Development dashboard or API health check failed" >&2
  exit 1
fi
