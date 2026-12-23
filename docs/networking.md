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
`wss://wisp.example.org/`. Anyone who knows the address can use your relay, so keep it to yourself.

## On Render

[Render](https://render.com) runs the server in `relay/` and gives it a `wss://` address, without a domain of your own.
Create a **Web Service** from this repository:

| Setting | Value |
|---|---|
| Root Directory | `relay` |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `python3 -m wisp.server --host 0.0.0.0 --port $PORT` |
| Instance Type | Free |

Enter `wss://<your-service>.onrender.com/` under **Net**. A free service sleeps after 15 idle minutes and takes about a
minute to wake; then reload the page. Anyone who finds the address can use your relay, so do not share it, and delete
the service when you no longer need it. Check that Render's terms allow your use.

## Then

```sh
sudo apt update
```

Packages installed with `apt` are lost when the page is reloaded: only the home folder is kept.
