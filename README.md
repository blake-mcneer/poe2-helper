# poe2-helper

Helper tools for Path of Exile 2 that stay inside the game's terms of service.
Version 0.1 generates loot filters from a small build config.

## Ground rules

This project only uses what Grinding Gear Games allows:

- **Loot filters**: plain text files the game loads from your Documents folder.
- **Item text**: what the game copies to the clipboard when you press Ctrl+C on an item (planned).
- **Client.txt log**: zone changes and chat, read-only (planned).
- **Official OAuth APIs**: character and stash data, if the app is approved (maybe later).

It will never read game memory, inject code, sniff network traffic, or send
more than one game action per keypress.

## Quick start

Requires Node 20 or newer. There are no dependencies.

```bash
npm test
npm run build:filter   # writes out/poe2-helper.filter
```

Copy the output to `Documents/My Games/Path of Exile 2/` and select it in
Options > Game > Item Filter.

## Build config

See `config/example-build.json`:

| Field | Meaning |
| --- | --- |
| `strictness` | `soft` hides nothing, `regular` hides normal/magic items in maps, `strict` also hides off-build rares in maps |
| `weaponClasses`, `armourClasses` | Item classes your build uses; their rares and magics get highlighted |
| `highlightBaseTypes` | Specific bases you're chasing, shown loudly |
| `hideNormalAndMagicAfterAreaLevel` | Area level where hiding starts (default 65, roughly endgame maps) |

Item class names follow the game's own names. Check them in game, since PoE2
patches sometimes rename classes.

## Roadmap

The goal is a filter that follows you: pick your class and ascendancy, and the
filter changes as you level and as your build comes together.

- [x] Filter generator from a build config
- [x] Salvage highlights (quality and socketed normal/magic items)
- [ ] Class and ascendancy profiles with known-good weapon and armour bases
- [ ] Leveling phases: early campaign, late campaign, early maps, endgame
- [ ] Auto-regenerate on level-up by watching Client.txt for "is now level N"
- [ ] "Worth selling" tier: valuable bases, high item level, good currency
- [ ] Crafting tier: bases worth keeping to craft on
- [ ] Clipboard item checker (Ctrl+C on an item, tells you if it fits your build)
- [ ] Client.txt watcher (zone tracking, filter reload reminders)
- [ ] Build import from Path of Building
- [ ] Desktop UI
