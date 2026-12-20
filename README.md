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

## Daily update: automatic and free

Every morning before you wake up, a GitHub Action (`.github/workflows/daily-serving.yml`) runs `scripts/build-serving.mjs`. No AI, no accounts, no cost on a public repo. It:
1. Reads the RSS feeds of curated good-news outlets: Good News Network and Reasons to be Cheerful. Positive News blocks automated readers, so it isn't included.
2. Picks up to 4 stories from the last 2 days (widening to 4 days if it finds fewer than 3), at most 2 per outlet. It skips anything already shown and anything that mentions war, crime, elections and similar.
3. Writes `serving.json`: each item is the outlet's headline plus the first sentence of its summary, with a fitting emoji. The emoji is picked from the headline (🌱 if nothing fits). Then it commits the file, and the TV picks it up within about 5 minutes.

It tries at about 3, 5 and 7 AM Vancouver time, because GitHub often starts free scheduled jobs hours late. The first try that runs publishes, and the later ones stop. If the feeds are down or nothing new turns up, it changes nothing, and the board keeps the last serving.

- **Run it now:** repo → **Actions** → **Daily good news serving** → **Run workflow**. If today's news is already up, it does nothing unless you tick **force**.
- **Change the outlets, the number of stories or the skip words:** edit the settings at the top of `scripts/build-serving.mjs`.
- **Replace the serving by hand:** on github.com, open `serving.json` → pencil icon (Edit) → paste → **Commit changes**. The format is in `serving.schema.json`, and a file that doesn't match it is ignored.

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

### 2. Fire TV Stick (step by step)

**Plug in**
1. Plug the stick into a free HDMI port on the TV. Power it from its own wall adapter, not the TV's USB port, so it stays on and doesn't restart every time the TV does.
2. Switch the TV to that HDMI input.

**Install the browser and open the board**
1. On the Fire TV home screen, open **Find** (magnifying glass) → type **Silk** → install **Amazon Silk Browser**.
2. Open Silk and type the link: `f1automations.github.io/news-board/`. Typing is quicker with the free **Amazon Fire TV** phone app, which gives you a phone keyboard.
3. Press the remote's **Menu** button (☰) and choose **full screen**. Then bookmark the page (in the same menu), so next time it's two clicks away.

**Keep it on all day**
1. Fire TV → **Settings → Display & Sounds → Screensaver → Start Time → Never**.
2. If your model has **Settings → Display & Sounds → Power Controls** (or a **Sleep** setting), set it to **Never** as well.
3. Samsung TV → **Settings → General → Eco Solution → Auto Power Off → Off**. Otherwise the TV turns itself off after about 4 hours without a remote press.
4. Samsung TV → **Picture → Picture Size → Screen Fit** (or "Just Scan"), so the edges aren't cut off.

**After a power cut:** turn the TV on, open Silk, and pick the bookmark. Silk can't start by itself; a paid kiosk app such as Fully Kiosk Browser can, but newer Fire TV models may not allow installing it.

### 3. Apple TV

Apple TV has **no web browser**, so it can't open the board by itself. The only way is **AirPlay mirroring**: open the link full screen in Safari or Chrome on a Mac or iPhone, then Control Center → Screen Mirroring → choose the Apple TV. The Mac or iPhone has to stay on, awake and unlocked the whole time, so treat this as a stopgap.

## Good to know

- Files: `index.html`, `style.css`, `app.js`, `serving.json`, plus `fonts/` (Inter, bundled locally; licence in `fonts/OFL.txt`) and `brand/`. No build step.
- Built to run for days: the mouse cursor hides after 3 seconds, the page asks the browser to keep the screen awake where allowed, it reloads itself quietly once a night around 4 AM (only if the site is reachable), and it shifts a few pixels between screens to protect older TVs from burn-in.
- A day the editor marks `"quiet": true` with no items shows just the opening line. A file with no items and no `quiet` flag counts as a mistake, and the last good serving stays up.
