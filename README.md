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

### Find a build

The easiest way: on a build guide (Mobalytics, Maxroll, poe.ninja and others),
use its **Download Build File** button and save the `.build` file into
`Documents\My Games\Path of Exile 2\BuildPlanner` (the **Build Planner folder**
link opens it). The game shows that build on your passive tree, and the app
lists it in the **Build library** dropdown. This is the game's own build format.

You can also paste a guide page link; the app looks inside it for a build file
or Path of Building link.

The **Build library** dropdown has three lists:

- **Build Planner folder**: every `.build` file in the game's Build Planner folder.
- **Group builds**: a shared list in this repo (`data/builds.json`). Everyone's
  app downloads it, so a build added there shows up for the whole group.
- **My builds**: every build you import and save is kept here.

**Find builds** opens poe.ninja (most played builds), Maxroll (guides for your
class) or Mobalytics in your browser. Copy a build link there and paste it into
the box. (These sites don't offer their build lists to other apps, so the app
can't list them itself.)

To add a group build, edit `data/builds.json` on GitHub and add an entry:

```json
{ "name": "Lightning Arrow", "className": "Ranger", "ascendancy": "Deadeye",
  "source": "https://pobb.in/abc123", "addedBy": "Blake", "notes": "League starter" }
```

### Use someone else's build

Paste into the **Use someone's build** box at the top and press **Import**:

- a **friend code** (a friend presses **Share my build** and sends you what it copies),
- a **Path of Building code**, or
- a build link from **Maxroll**, **pob.codes** or **pobb.in** (most build guides have one),
- a guide page from **Maxroll**, **Mobalytics** or **poe.ninja** (the app looks for a build link in it),
- a game **build file** (`.build`), pasted or picked from the Build Planner folder.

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
  For rare and magic items it also rates every modifier:
  - **Tier badge**: green T1 is the best tier (top quarter), gold is mid, grey is low.
  - **Range and roll**: the range for that tier and how far up it rolled (e.g. `41-60 · 84%`).
    Hover for the best tier the modifier can have.
  - **Star**: blue when the stat matters for your build (life, resistances, your
    defences, attack or spell damage for your weapons), gold when it's one your
    imported build guide targets.
- **Zone reminders:** when you enter a zone with a permanent quest reward
  (passive points, resistances, life, spirit) that you haven't ticked off, a
  reminder pops up by your cursor.
- **Build guide:** press **Ctrl+Shift+G** (change it in the app) to show or hide
  a small window with your imported build's goals. It has five tabs:
  - **Campaign:** all 29 permanent quest rewards by act, with the zone you're in
    (read from the game log). Works without an imported build.
  - **Tree:** the build's keystones, notables and ascendancy nodes, in the order
    you reach them along the build's path from your class start, for the stage
    that matches your level when the build has leveling trees. Tick them off as
    you take them; the app can't see your real tree.
  - **Gear:** each slot's target item and its key modifiers, with a cheat-sheet
    line showing the best tier of each and the item level it needs. Copy items
    with Ctrl+C to compare them.
  - **Gems:** skill and support gems, grouped by skill, with the uncut gem tier
    and the weapon each needs (flagged when it's not your weapon type).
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

`data/mods.json` holds item modifier tiers (wording, ranges, item level, which
item types can roll them) from Path of Building's `ModItem.lua`, refreshed daily.

`data/pob-data.json` holds campaign quest rewards, zones, gems and the uniques
on each base, read from [Path of Building (PoE2)](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2)'s
data files (MIT licensed; game data © Grinding Gear Games), refreshed by the same
daily job. `data/builds.json` is the shared build library; the daily job checks it.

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
- [x] Campaign reward checklist and zone reminders
- [x] Shared build library
- [ ] Rare price checks via the trade site
