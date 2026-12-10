# PoE2 Helper

A Windows app that makes a Path of Exile 2 loot filter for your class and build,
and keeps it up to date as you level.

## For players

1. Download `PoE2-Helper-…-portable.exe` from the repo's **Releases** page and run it.
   Nothing to install. Windows may warn that the app is from an unknown publisher:
   click **More info**, then **Run anyway**.
2. Pick your class and ascendancy. Weapon types and armour defences fill in for
   you; change them if your build is different.
3. Choose how much to hide (Soft, Regular, Strict) and press **Save filter to game**.
4. In game: **Options › Game › Item Filter**, choose `poe2-helper`.

### Use someone else's build

Paste into the **Use someone's build** box at the top and press **Import**:

- a **friend code** (a friend presses **Share my build** and sends you what it copies),
- a **Path of Building code**, or
- a build link from **Maxroll**, **pob.codes** or **pobb.in** (most build guides have one).

The app reads the class, ascendancy, weapons, armour defences and weapon bases
from it. Check it over, then press **Save filter to game**.

### Preview

The **Preview** panel shows how typical drops would look with your settings:
label colours, light beams, sounds, and which items get hidden and why.
Switch between Early, Late campaign and Maps to see how it changes as you level.

### Worth selling

With **Make valuable drops stand out** ticked, the filter uses daily prices
from poe.ninja: currency worth a divine or more gets a white label with red
text and a red beam, currency worth a tenth of a divine or more gets a gold
label, and uniques on a base where one is worth half a divine or more get a
red label. Prices appear once poe.ninja has data for the new league.

### Overlay

Play in **Windowed Fullscreen** so the overlay can show on top of the game.

- **Item check:** hover an item in game and press **Ctrl+C** (on a controller,
  bind Ctrl+C to a button in Steam Input). A note pops up by your cursor for a
  few seconds: valuable, an upgrade for a slot in your build, your weapon type,
  worth selling, a crafting base, salvage it, or not for your build.
- **Build guide:** press **Ctrl+Shift+G** (change it in the app) to show or hide
  a small window with your imported build's goals. It has four tabs:
  - **Tree:** the build's keystones, notables and ascendancy nodes, for the stage
    that matches your level when the build has leveling trees. Tick them off as
    you take them; the app can't see your real tree.
  - **Gear:** each slot's target item and its key modifiers. Copy items with
    Ctrl+C to compare them.
  - **Gems:** skill and support gems, grouped by skill.
  - **Loot:** what to keep for crafting and what to salvage.

The overlay never presses keys or clicks for you; it only reads what you copy.

Leave the app open, even minimized, while you play. It reads the game's log to see when
you level up, and it rewrites the filter when you reach a new stage:

| Stage | Levels | What changes |
| --- | --- | --- |
| Early campaign | 1–29 | Every weapon of your type is shown, since any upgrade helps |
| Late campaign | 30–64 | Plain off-build gear starts to hide |
| Endgame maps | 65+ | Normal and magic gear hides in maps; high item level bases of your weapon type are marked for crafting |

When it changes the filter you'll get a Windows notification; press the reload
button next to the filter in the game's options to pick it up.

If "Game log" shows **Not found**, press **Find game log…** and pick `Client.txt`
from the game's `logs` folder, for example
`C:\Program Files (x86)\Steam\steamapps\common\Path of Exile 2\logs\Client.txt`.

### What the colours mean

- **Orange, big, with a sound**: unique
- **Black on yellow, with a sound**: rare weapon of your type
- **Yellow border**: rare armour with your defences, or rare jewellery (often worth selling)
- **Gold**: currency
- **Green border**: worth salvaging (has quality or sockets) or a crafting base
- **Teal**: skill gems, magic weapons of your type while leveling, or chase bases you listed

### If the game says the filter has an error

Path of Exile 2 1.0 adds new item types (daggers, swords, traps, talismans). They're
marked **new** in the app because their exact names haven't been checked in game
yet. If the game rejects the filter, untick those and save again, and tell Blake.

## Staying inside the rules

The app only uses what Grinding Gear Games provides on purpose: it writes a
filter file into `Documents\My Games\Path of Exile 2` and reads the game's
`Client.txt` log. It never reads game memory, injects code, watches network
traffic or presses keys for you.

## For developers

Node 22 and npm. The filter engine (`src/`) is plain JavaScript with no
dependencies; the app (`app/`) is Electron.

```bash
npm install
npm test          # filter engine and log watcher tests
npm start         # run the app
npm run dist      # build the Windows .exe into dist/
```

To release, bump `version` in `package.json` and push to `main`. GitHub Actions
sees the new version, builds the Windows app, and publishes a release tagged
`v<version>` with the `.exe` files attached. (Publishing a release by hand on
GitHub also works: the app gets built and attached to it.)

### Game data from the wiki

`data/game-data.json` holds item classes and base items from the community wiki
(poe2wiki.net). A GitHub Actions job (`Update game data`) refreshes it once a
day and commits it only when something changed. Release builds bundle the
newest copy, and the app also downloads it from this repo at startup, which
only works while the repo is public; otherwise the app uses its built-in copy.
Run it by hand with `npm run update-data`.

When the wiki lists an item class, the app treats that name as confirmed: it
loses its "new" tag and can be used in hide rules.

`data/prices.json` holds price tiers from poe.ninja's PoE2 economy API, refreshed
by the same daily job (`npm run update-prices` by hand). poe.ninja asks desktop
apps not to call it directly, so the app only reads this file from the repo.

`data/tree.json` holds passive tree node names (notables, keystones, ascendancy
nodes) from Path of Building's PoE2 tree data, refreshed by the same daily job.

If the overlay misbehaves, create an empty `debug.txt` in the app's settings
folder (`%APPDATA%\PoE2 Helper`); the app then logs what the overlay does there.

Class data lives in `src/profiles.js`. Item class names there must match the
game exactly; anything marked `confirmed: false` is never used in hide rules.

## Roadmap

- [x] Class and ascendancy picker with default weapons and defences
- [x] Leveling stages driven by the game log
- [x] Salvage, crafting base and sellable jewellery highlights
- [ ] Confirm the 1.0 item class names in game
- [ ] Ascendancy-specific tweaks once their passives are known
- [x] Price-aware "worth selling" tier (poe.ninja)
- [x] Build import from Path of Building codes and Maxroll / pob.codes / pobb.in links
- [x] Friend codes to share a build setup
- [x] Filter preview
- [x] Overlay that checks a copied item (Ctrl+C) against your build
- [x] Build guide overlay: tree, gear, gems and loot goals
