"""Starts the relay on the port the host gives in PORT."""
import os
import sys

from wisp.server import cli

# On Python 3.14 the server uses subinterpreters, which its dependency psutil cannot load in.
cli.has_subinterpreters = False

if __name__ == "__main__":
    # One process: it is for one person, and small hosts have little memory.
    sys.argv[1:] = ["--host", "0.0.0.0", "--port", os.environ.get("PORT", "6001"), "--threads", "1", *sys.argv[1:]]
    cli.main()
