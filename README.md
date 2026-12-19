# WH40K Army Calc

A phone web app for Warhammer 40,000 (11th edition) games: build armies, look up datasheets, and play a live game against a friend where the app tracks CP, turns, wounds and works out every roll for you while you roll real dice.

**Open it:** https://mordemain.github.io/WH40K-Army-Calc/ (add it to your home screen for a full-screen app).

## What it does

- **Armies**: pick a faction and detachment(s), add units, choose unit size, wargear counts and enhancements. Points are added up for you. Armies are saved on your phone; use *Share / export* to send a list to another phone.
- **Play**: choose an army, then *Create game* (you get a 4-letter code) or *Join* with your opponent's code. Your units are on the top half, your opponent's on the bottom.
  - The bar in the middle shows the phase, whose turn it is, **Stratagems** (with your CP), and **End Turn**. Ending a turn gives both players 1CP (Gain Core CP).
  - Tap one of your units: set how it moved this turn, whether it's engaged, and the distance to the target. Weapons that can't be used (out of range, advanced without [ASSAULT], engaged without [CLOSE-QUARTERS], wrong phase, already fired) are greyed out with the reason.
  - Tap a weapon, then the enemy unit you're attacking. The app tells you how many dice to roll and what you need, applying Rapid Fire, Blast, Cleave, Heavy, cover, Lance, Anti, Melta, Torrent, Sustained/Lethal Hits, Devastating Wounds, invulnerable saves and Feel No Pain.
  - Enter your roll on the six dice: **tap** a face once per die you rolled with that number, **hold** to remove one. Faces that fail are greyed out; critical results are gold.
  - *Apply to game* removes the wounds/models from the enemy unit on both phones and logs the attack.
  - **Stratagems**: using one asks which unit it targets (units with the right keywords first) and enforces the core rules (same stratagem once per phase, one stratagem per unit per phase). Effects the app can read (±1 to hit/wound, AP, cover, Lethal/Sustained Hits, Feel No Pain, re-rolls…) are applied automatically to attacks while they last, shown as switches on the attack screen; units with an active effect show **FX**. Everything is listed under *Active effects* in the game menu.
  - **Re-rolls**: ↻ Command Re-roll (1CP, one die, once per phase) on any dice screen, and re-roll 1s / failed dice from abilities, Twin-linked and stratagems — the app asks for exactly the dice to re-roll. A die is never re-rolled twice.
  - **Abilities & wargear to use** (resurrection orb, once-per-battle abilities…) are on each unit's sheet, with a unit picker when they target another unit.
- **Unit photos**: on any unit page (Library or the army editor) tap *+ Add photo* to pick a picture from your phone, for example of your own painted models. It is used for every unit of that datasheet, and your opponent sees it on your tiles in Play.
- **Library**: every faction's datasheets, detachments, enhancements and stratagems, plus core stratagems, with search and filters.

## Online play setup (one time, free)

Online play uses a free Firebase Realtime Database (already configured in [js/firebase-config.js](js/firebase-config.js)). These steps are only needed to move it to a different Firebase project.

1. Go to https://console.firebase.google.com and create a project (Analytics can be off).
2. **Build → Realtime Database → Create database** (any location, start in *locked mode*).
3. In the database's **Rules** tab, paste this and publish:
   ```json
   { "rules": { "rooms": { ".read": true, ".write": true } } }
   ```
4. **Project settings → Your apps → Web (`</>`)**, register an app, and copy the `firebaseConfig` values into [js/firebase-config.js](js/firebase-config.js) (make sure `databaseURL` is included).
5. Commit and push. GitHub Pages updates in a minute or two.

The web config is not a secret, but anyone with the link could write to `rooms/`; for a two-person app that's fine.

## Loading your unit photos onto your phones (one time)

Your photos stay on your PC; they are never put in this repo or on the website.

1. On the PC, run (folder = one sub-folder per faction, file names = unit names):
   ```
   python tools/share-photos.py "C:\path\to\your\photos"
   ```
   It matches each file name to a datasheet (`--list` shows the matches only), shrinks the photos into a
   temporary folder, and prints an address like `http://192.168.0.12:8791`. If Windows asks, allow Python on
   Private networks.
2. On each phone (same Wi-Fi): tap **Download photos** on the home screen (it uses that address; if it changes, the app asks for the new one). A tab
   opens, sends the photos to the app and says when they're saved.
3. After both phones have imported (`--phones 2` by default), the script stops and deletes its temporary files.

**iPhone / Home Screen app:** if the transfer tab stays white, open the address in Safari, tap **Download photo file**,
then in the app tap **Download photos → Import photo file** and pick `wh40k-photos.json` from Files → Downloads.

Photos you add yourself on the phone (*+ Add photo*) are never replaced by an import.

## Updating the rules data

Data comes from Wahapedia's 11th edition CSV export. To refresh it:

```
node tools/build-data.mjs --download
```

This writes `data/index.json` and `data/f/<faction>.json`. Commit the changes.

## Notes

- Hit and wound roll modifiers are capped at +1/−1.
- The defender chooses which models die; damage is applied to an already-wounded model first, then the last model in the unit. Adjust models by hand in the unit sheet if needed.
- Leaders and support units (e.g. Captain + Lieutenant) can be attached to a bodyguard unit in the army editor. In Play they act as one unit: Toughness from the bodyguard, keywords from every part, bodyguard models take attacks before the characters (unless the attacker uses [PRECISION]), and each part keeps its own weapons and saves. If a rule says the leaders "become separate units" when the bodyguard is destroyed (e.g. Hospitaller, Dialogus, The Visarch, Kroot Carnivores with two leaders), they split into their own units automatically when the last bodyguard model dies; otherwise they stay one unit, as core rule 19.01.01 says.
