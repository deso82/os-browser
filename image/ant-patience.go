// Added to Anthropic's "ant" by build-ant.sh. The emulated processor needs many seconds for what
// secures a connection, and a sleeping relay a minute to wake, but Go gives up after 10 seconds.

package cmd

import (
	"net/http"
	"time"
)

func init() {
	http.DefaultTransport.(*http.Transport).TLSHandshakeTimeout = 2 * time.Minute
	revokeTimeout = 2 * time.Minute // at a sign-out
}
