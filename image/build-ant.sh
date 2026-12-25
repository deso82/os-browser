#!/usr/bin/env bash
# Builds Anthropic's "ant" for the guest into build/ant/. The Go module mirror and its checksum database make sure
# that it is the published source. Needs: Go (which fetches the version that ant asks for).
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/versions.env"
OUT=$HERE/../build/ant
mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd)

# The path of a cross-compiled program is fixed below GOPATH.
CGO_ENABLED=0 GOOS=linux GOARCH=386 GOTOOLCHAIN=auto GOBIN= GOPATH="$OUT/go" GOFLAGS=-modcacherw \
    go install -trimpath -ldflags='-s -w' "github.com/anthropics/anthropic-cli/v2/cmd/ant@v$ANT_VERSION"
arch=$(go env GOHOSTARCH)
built=$OUT/go/bin/linux_386/ant
[ "$arch" != 386 ] || built=$OUT/go/bin/ant
cp "$built" "$OUT/ant"
cp "$OUT/go/pkg/mod/github.com/anthropics/anthropic-cli/v2@v$ANT_VERSION/LICENSE" "$OUT/LICENSE"
