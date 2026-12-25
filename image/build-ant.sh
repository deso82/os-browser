#!/usr/bin/env bash
# Builds Anthropic's "ant" for the guest into build/ant/. The Go module mirror and its checksum database make sure
# that it is the published source; ant-patience.go is added to it. Needs: Go (which fetches the version that ant asks for).
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/versions.env"
OUT=$HERE/../build/ant
mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd)

export GOPATH="$OUT/go" GOFLAGS=-modcacherw GOTOOLCHAIN=auto GOWORK=off
source=$(cd "$OUT" && go mod download -json "github.com/anthropics/anthropic-cli/v2@v$ANT_VERSION" |
    python3 -c 'import json, sys; print(json.load(sys.stdin)["Dir"])')
rm -rf "$OUT/source"
cp -r "$source" "$OUT/source"
cp "$HERE/ant-patience.go" "$OUT/source/pkg/cmd/patience.go"
(cd "$OUT/source" && CGO_ENABLED=0 GOOS=linux GOARCH=386 go build -mod=readonly -trimpath -buildvcs=false -ldflags='-s -w' -o "$OUT/ant" ./cmd/ant)
cp "$source/LICENSE" "$OUT/LICENSE"
