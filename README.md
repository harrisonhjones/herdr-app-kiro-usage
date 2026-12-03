# herdr-app-kiro-usage

A [herdr-app](https://herdr.dev/) mod that shows your [Kiro](https://kiro.dev/) credit usage in the status bar and a click-to-open popup with full details.

![Status bar showing the Kiro ghost icon and usage percentage](preview.png)

![Kiro usage popup showing credits used, subscription, and reset date](popup.png)

## What it does

- Adds a **Kiro ghost icon + usage %** chip to the status bar, refreshed every 5 minutes
- Chip color shifts from muted → amber → red as you approach your plan limit
- Click the chip to open a popup showing:
  - Credits used / limit with a progress bar
  - Subscription plan
  - Next reset date
  - Last checked time
  - Link to your account & plan page
  - Manual refresh button with a loading state

## Requirements

- [herdr-app](https://herdr.dev/) 0.1.18 or newer
- [Node.js](https://nodejs.org/) 22.5 or newer with `node:sqlite` (Node 24 recommended; no npm install needed)
- [Kiro CLI](https://kiro.dev/cli/) installed and logged in (`kiro login`)

## Install

1. Copy `mods/kiro-usage/` into your herdr-app home (`~/.config/herdr-app/mods/` on Linux/macOS, `%USERPROFILE%\.config\herdr-app\mods\` on Windows).

2. Clone your active layout and swap `workspace-status` for `kiro-usage` in the status bar block:

```sh
herdr-app do layout.clone --name main --as my-main
```

Then in `~/.config/herdr-app/layouts/my-main.json`, find the `workspace-status` block and change `"mod"` to `"kiro-usage"`:

```json
{
  "id": "status",
  "type": "block",
  "content": { "mod": "kiro-usage" },
  "size": { "px": 28 }
}
```

3. Switch to your layout:

```sh
herdr-app do layout.switch --name my-main
```

## How it works

`kiro-usage.mjs` reads your Kiro CLI auth token directly from its SQLite database (`kiro-cli/data.sqlite3`) and calls the `GetUsageLimits` API endpoint. No credentials are stored or transmitted beyond what the Kiro CLI already manages. The script is called by `main.js` via herdr-app's `exec()` and the result is cached in herdr-app's shared state.

## License

MIT
