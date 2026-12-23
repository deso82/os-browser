# Device checks

Automated tests run in desktop and emulated phone browsers. These need real hardware, on an iPhone (Safari), an Android
phone (Chrome), an iPad and a computer:

| Check | How |
|-------|-----|
| Starts | Terminal and desktop both reach a prompt or a window |
| Typing | On-screen keyboard, Ctrl+C, arrows; the line being typed stays visible |
| Touch (desktop) | Tap, long press, two-finger scroll |
| Files kept | Create a file, close the browser, open again |
| Offline | Open once, switch to flight mode, reload |
| Installed app | Add to Home Screen, start it |
| Copy and paste | Both directions |
| Chat | Two devices exchange a message and a file |
| Network | With your relay, `sudo apt update` finishes without errors |
| Stays open | Ten minutes of use without the tab reloading (memory) |

Note the device, browser version and what failed, then open an issue.
