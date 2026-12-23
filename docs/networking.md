# Networking

The network is off until you enter a relay under **Net**. A browser cannot open ordinary connections, so Debian's
TCP connections go through a [Wisp](https://github.com/MercuryWorkshop/wisp-protocol) relay. Names are looked up by
the page itself at `cloudflare-dns.com`. `ping` and other UDP programs do not work.

Whoever runs the relay sees which servers you connect to, and everything you send without encryption. Use one you
run yourself or trust. GitHub Pages cannot host one.

## On your own computer

```sh
pip install wisp-python
python3 -m wisp.server --host 127.0.0.1 --port 6001
```

Enter `ws://localhost:6001/` in a browser on the same computer. Some browsers, Safari among them, refuse this from a
secure page.

## For phones and other devices

Run the same server on a host you control, behind a reverse proxy that adds TLS (for example
[Caddy](https://caddyserver.com): `caddy reverse-proxy --from wisp.example.org --to 127.0.0.1:6001`), and enter
`wss://wisp.example.org/`. Anyone who knows the address can use your relay, so keep it to yourself or put it behind a
long, secret path.

## Then

```sh
sudo apt update
```

Packages installed with `apt` are lost when the page is reloaded: only the home folder is kept.
