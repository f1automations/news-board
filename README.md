# News Board · Information Detox - I🧠P

A calm, full-screen **good news** board for the TV. It shows the day's serving (`serving.json`) one screen at a time: the opening line with the date and clock, then each good-news item, then it starts over.

**Good news only:** the board shows just the items marked `"category": "good_news"` (or, if an item has no category, the 🌱 emoji). Everything else in the file is skipped.
- If some items were skipped, the opening line becomes "Some good news for your <day> 🌱", because the editor's own line ("Four calm ones…") would no longer be true.
- If no item is good news, it shows "No good news made the cut today. Back tomorrow 🌱".
- Add `?show=all` to the link to show every item again.

**Live link:** https://f1automations.github.io/news-board/

## Links to remember

| Link | What it does |
|---|---|
| `…/news-board/` | Normal use: next screen every 60 minutes |
| `…/news-board/?rotate=30m` | Next screen every 30 minutes (also `10s`, `5m`, `2h`) |
| `…/news-board/?rotate=10s` | Quick test: see the whole loop in about a minute |
| `…/news-board/?show=all` | Show every item, not only good news |
| `…/news-board/?debug=1` | Adds a small status line: last update and any file error |

The board checks `serving.json` every 5 minutes. A new serving fades in on its own, starting from the opening line.
If the file is missing or broken, the board keeps showing the last good serving. On a first run with no data at all, it shows "A quiet day. Nothing to catch up on."

## Hosting: GitHub Pages

Chosen because it's free, needs no new account, and the daily update is just "replace one file in the repo".

One-time setup (in the repo on github.com):
1. **Settings → Pages → Build and deployment**
2. Source: **Deploy from a branch**. Branch: **main**, folder **/ (root)**. Save.
3. After about a minute, the link above works.

Note: free GitHub Pages needs a **public** repo, so anyone with the link can see the page and `serving.json`. The page asks search engines not to index it.

### Run it at home instead (fallback)

On any computer in the house, in this folder:

```
python3 -m http.server 8000
```

Then open `http://localhost:8000` on that computer, or `http://<that-computer's-IP>:8000` from the TV's browser.

## Daily update: replacing serving.json

Each morning, replace **one file**, `serving.json`, in the `main` branch. GitHub Pages republishes in about a minute, and the TV picks it up within 5 minutes after that. The format is in `serving.schema.json`, and `serving.sample.json` is a full example. A file that doesn't match the format is ignored, and yesterday's serving stays up.

**By hand (2 minutes):** on github.com, open `serving.json` → pencil icon (Edit) → paste the new serving → **Commit changes**.

**Automatically (for Grok Bot, or any tool that can make a web request, such as an n8n "GitHub → Edit a file" step):**
1. Create a GitHub **fine-grained token**: Settings → Developer settings → Fine-grained tokens → only the repository `f1automations/news-board` → permission **Contents: Read and write**. Set an expiry date and a calendar reminder to renew it.
2. Each morning, send the new file to GitHub's API:

```
TOKEN=github_pat_xxx   # keep this secret
API=https://api.github.com/repos/f1automations/news-board/contents/serving.json
SHA=$(curl -s -H "Authorization: Bearer $TOKEN" "$API" | jq -r .sha)
curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" "$API" \
  -d "{\"message\":\"Serving $(date +%F)\",\"content\":\"$(base64 < serving.json | tr -d '\n')\",\"sha\":\"$SHA\"}"
```

### Telling Grok Bot to send good news only

Without this, most servings contain only 1 good-news item. Add this to Grok Bot's daily instructions:

```
Board serving rules: pick 3 to 5 genuinely good-news stories only (progress, recoveries, discoveries, kindness, solutions). No conflict, crime, disasters, politics or market swings, and nothing framed as "good news, but...". Every item gets "category": "good_news". Use one fitting emoji per item (🌱 by default). Opening line: one short, warm sentence that matches the number of items. If fewer than 3 real good-news stories exist, send fewer; if none, send "items": [] and "quiet": true with a calm opening line.
```

## Putting it on the TV

### 1. Old laptop or small computer on HDMI (recommended)

Most reliable, and it restarts on its own. Use Chrome or Chromium.

- **Windows:** create a desktop shortcut with this target, then move it into the Startup folder (press `Win+R`, type `shell:startup`):
  ```
  "C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk --noerrdialogs --disable-session-crashed-bubble https://f1automations.github.io/news-board/
  ```
  Then: Settings → System → Power → Screen and sleep → **Never**. Turn on automatic sign-in so it comes back after a restart.
- **Mac:** System Settings → Users & Groups → **automatic login**. Lock Screen → turn display off: **Never**. Add a Login Item (Automator app → "Run Shell Script"):
  ```
  open -a "Google Chrome" --args --kiosk --noerrdialogs https://f1automations.github.io/news-board/
  ```
- **Raspberry Pi / Linux:** turn on desktop auto-login, then add this line to the autostart file (Pi OS Bookworm: `~/.config/labwc/autostart`; older desktops: a `.desktop` file in `~/.config/autostart/`):
  ```
  chromium-browser --kiosk --noerrdialogs --disable-session-crashed-bubble https://f1automations.github.io/news-board/
  ```
  Turn off screen blanking in Raspberry Pi Configuration → Display.

To leave kiosk mode: `Alt+F4` (Windows/Linux) or `Cmd+Q` (Mac).

### 2. Fire TV Stick or Google TV stick

1. Install a browser app: **Amazon Silk** on Fire TV, or a TV browser from the Play Store on Google TV (for example TV Bro).
2. Open the live link, then choose **full screen** in the browser's menu. Set the link as the home page so it opens straight to the board.
3. Turn off the screensaver: Fire TV → Settings → Display & Sounds → Screensaver → Start Time → **Never**. Google TV → Settings → System → Energy / Ambient mode → longest or **Never**.

Sticks may not reopen the browser by themselves after a power cut. If that matters, a dedicated kiosk browser app (for example Fully Kiosk Browser) can start on boot.

### 3. Apple TV

Apple TV has **no web browser**, so it can't open the board by itself. The only way is **AirPlay mirroring**: open the link full screen in Safari or Chrome on a Mac or iPhone, then Control Center → Screen Mirroring → choose the Apple TV. The Mac or iPhone has to stay on, awake and unlocked the whole time, so treat this as a stopgap.

## Good to know

- Files: `index.html`, `style.css`, `app.js`, `serving.json`, plus `fonts/` (Inter, bundled locally; licence in `fonts/OFL.txt`) and `brand/`. No build step.
- Built to run for days: the mouse cursor hides after 3 seconds, the page asks the browser to keep the screen awake where allowed, it reloads itself quietly once a night around 4 AM (only if the site is reachable), and it shifts a few pixels between screens to protect older TVs from burn-in.
- A day the editor marks `"quiet": true` with no items shows just the opening line. A file with no items and no `quiet` flag counts as a mistake, and the last good serving stays up.
