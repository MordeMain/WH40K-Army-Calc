// Tappable rules words: every known term in the game text is coloured; tapping it shows a short
// explanation in a small box above the word.
const G = [
  // weapon abilities
  [/sustained hits(?: (?:\d|D3|D6|X))?/, 'Each critical hit scores that many extra hits, on top of the hit itself. The extra hits are not critical.'],
  [/lethal hits/, 'A critical hit wounds automatically: no wound roll for it. You may roll anyway if you want a chance at a critical wound.'],
  [/devastating wounds/, 'A critical wound skips the save and deals mortal wounds equal to the weapon’s Damage.'],
  [/twin-linked/, 'You can re-roll the wound rolls of this weapon.'],
  [/torrent/, 'This weapon hits automatically. No hit roll, so no critical hits.'],
  [/rapid fire(?: (?:\d+|D3|D6|X))?/, 'More attacks up close: add that number of attacks per weapon when the target is within half range.'],
  [/melta(?: (?:\d|X))?(?=[\],]|$)/, 'Add that number to the Damage when the target is within half range.'],
  [/blast/, 'Add 1 attack for every 5 models in the target unit.'],
  [/cleave(?: (?:\d|X))?/, 'Add attacks for every 5 models in the target unit, if all this weapon’s attacks go into one unit.'],
  [/ignores cover/, 'The target gets no benefit of cover against this weapon.'],
  [/close-quarters|pistol(?=[\],]|$)/, 'Can be shot while the unit is engaged with an enemy.'],
  [/assault(?=[\],]|$)/, 'Can be shot even if the unit advanced this turn.'],
  [/heavy(?=[\],]|$)/, 'Add 1 to hit if the unit (almost) did not move this turn and is not engaged.'],
  [/hazardous/, 'After shooting or fighting with it, make a hazard roll: on 1 or 2 the bearer’s unit takes mortal wounds.'],
  [/precision/, 'You can put these attacks on a visible CHARACTER inside the target unit instead of its bodyguard.'],
  [/indirect fire/, 'Can shoot at units it cannot see. The target then has cover and hits can’t be re-rolled.'],
  [/lance/, 'Add 1 to wound if the unit charged this turn.'],
  [/one shot/, 'Can be used once per battle.'],
  [/psychic/, 'A psychic attack or ability: rules that protect against psychic work on it. Hit modifiers can be ignored.'],
  [/extra attacks/, 'The bearer attacks with this weapon as well as its other melee weapon.'],
  [/anti-[a-z’' -]+? \d\+/, 'Against that keyword, a wound roll of this number or more is always a critical wound.'],
  // attack sequence
  [/critical hits?/, 'An unmodified 6 to hit (or better if a rule says so). It always hits and sets off rules like Lethal or Sustained Hits.'],
  [/critical wounds?/, 'An unmodified 6 to wound (or the Anti number). It always wounds and sets off Devastating Wounds.'],
  [/mortal wounds?/, 'Damage with no hit, wound or save roll: each one takes a wound off. Only rules like Feel No Pain can stop it.'],
  [/feel no pain(?: \d\+)?/, 'Each time a model would lose a wound, roll a D6: on this number or more, that wound is ignored.'],
  [/invulnerable saves?/, 'A save that Armour Penetration never changes. Use it instead of the armour save when it is better.'],
  [/hit rolls?/, 'Roll a D6 for each attack; equal to or above the weapon’s BS or WS hits. A 1 always misses, and modifiers never go beyond +1 or −1.'],
  [/wound rolls?/, 'Compare Strength with Toughness: double or more 2+, higher 3+, equal 4+, lower 5+, half or less 6+.'],
  [/saving throws?|save rolls?/, 'The defender rolls a D6 per wound, minus the weapon’s AP. On the Save characteristic or more, the attack is stopped.'],
  [/armour penetration/, 'AP makes the target’s save worse. AP −2 turns a 3+ save into 5+.'],
  [/benefit of cover/, 'The unit is protected by terrain, so ranged attacks against it are less effective. The app works it into the roll.'],
  [/hazard rolls?/, 'Roll a D6: on 1 or 2 the unit takes 1 mortal wound, or 3 if it is made of MONSTERS or VEHICLES.'],
  [/snap shooting/, 'Shooting out of turn (like Overwatch): only unmodified 6s hit, they are not critical, and hits can’t be re-rolled.'],
  // battle state
  [/battle-shock (?:tests?|rolls?|step)/, 'Roll 2D6: equal to or above the unit’s Leadership passes. If it fails, the unit is Battle-shocked.'],
  [/battle-?shocked/, 'The unit’s OC counts as nothing, its owner can’t use stratagems on it, it can’t start actions, and it can only fall back with a Desperate Escape.'],
  [/leadership (?:tests?|rolls?)/, 'Roll 2D6: equal to or above the best Leadership in the unit passes.'],
  [/below half[- ]strength|half[- ]strength/, 'Half or fewer of the starting models are left. For a single model: half or fewer of its wounds.'],
  [/below (?:its |their )?starting strength|starting strength/, 'The number of models the unit had when the battle began.'],
  [/objective control/, 'OC: how much each model counts when both players are on an objective. The higher total controls it.'],
  [/objective markers?/, 'Points on the battlefield worth victory points to whoever controls them.'],
  [/command points?|(?<=\d ?)CP\b/, 'CP pay for stratagems. Every player gains 1 at the start of each Command phase.'],
  [/engagement range/, 'Close enough to fight in melee. Units in it are engaged.'],
  [/unengaged/, 'Not within engagement range of any enemy unit.'],
  [/engaged/, 'Within engagement range of an enemy: it fights in the Fight phase and usually has to fall back to move away.'],
  [/fights first/, 'Units with this fight before all others in the Fight phase. Units that charged this turn have it.'],
  [/pile[- ]in/, 'Before it fights, each model can move up to 3" towards the closest enemy.'],
  [/consolidat(?:e|es|ion)(?: moves?)?/, 'After it fights, each model can move up to 3".'],
  // moves
  [/normal moves?/, 'Move up to the unit’s M characteristic, staying clear of engagement range.'],
  [/advance moves?|advances?\b(?= (?:roll|and|or|move|by))/, 'A longer move: M plus a D6. The unit can then only shoot Assault weapons and normally can’t charge.'],
  [/fall[- ]back moves?|falls? back|fell back/, 'Leaving combat. The unit normally can’t shoot or charge for the rest of the turn.'],
  [/desperate escapes?(?: tests?)?/, 'Falling back in a hurry: one hazard roll per model, then a Battle-shock roll. Shocked units have to use it.'],
  [/charge moves?|charge rolls?/, 'Roll 2D6: that is how many inches the unit can charge. It has to end engaged with its target.'],
  [/ingress moves?/, 'How a unit arrives from reserves: it is set up on the battlefield following its reserve rule.'],
  [/surge moves?/, 'A sudden move towards the closest enemy, allowed by certain rules.'],
  [/emergency disembark(?: moves?)?/, 'Getting out of a transport that was just destroyed: hazard rolls, then the unit is Battle-shocked and can’t charge.'],
  [/disembarks?|embark(?:s|ed)?/, 'Getting out of, or into, a transport.'],
  [/strategic reserves|reserves/, 'Units kept off the battlefield that arrive in a later turn, normally from round 2.'],
  // deployment and unit abilities
  [/deep strike/, 'The unit can wait in reserve and arrive almost anywhere on the battlefield, away from enemies.'],
  [/lone operative/, 'Can only be targeted by shooting from close by (12"), unless it is part of an attached unit.'],
  [/stealth/, 'Harder to hit at range: shooting at this unit is penalised as if it had cover.'],
  [/scouts?(?: \d+")/, 'Before the first turn, the unit can move up to this distance.'],
  [/infiltrators?/, 'Can be set up outside your deployment zone, away from the enemy.'],
  [/deadly demise(?: (?:\d|D3|D6))?/, 'When this model is destroyed, roll a D6: on a 6 it explodes and deals mortal wounds to units close by.'],
  [/firing deck(?: \d+)?/, 'Units riding in this transport can shoot some of their weapons out of it.'],
  [/fire overwatch/, 'A 1CP stratagem: shoot at an enemy that is moving or charging in the opponent’s turn. Only 6s hit.'],
  [/heroic intervention/, 'A stratagem that lets your unit charge in the opponent’s Charge phase.'],
  [/\baura\b/, 'Works on every matching unit within its range, for as long as that unit stays in range.'],
  [/battleline/, 'Core troops of the army. Some rules and missions reward them.'],
  [/stratagems?/, 'A one-off trick paid for with Command Points. Each one can be used once per phase.'],
  [/warlord/, 'The leader of your army. Some rules only work for this model.'],
  // army rules and statuses
  [/contagion range/, 'How far Nurgle’s Gift reaches: 3" in battle round 1, 6" in round 2 and 9" from round 3 on, up to 12" with bonuses.'],
  [/afflicted/, 'In Contagion Range of the Death Guard: −1 Toughness, plus the effect of the Plague chosen before the battle.'],
  [/nurgle[’']s gift/, 'The Death Guard army rule: enemies in Contagion Range are Afflicted.'],
  [/skullsquirm blight/, 'Plague: the victim’s shooting gives its targets cover, and its melee attacks are −1 to hit.'],
  [/rattlejoint ague/, 'Plague: the victim’s armour save is 1 worse.'],
  [/scabrous soulrot/, 'Plague: the victim’s Move, Leadership and Objective Control are 1 worse.'],
  [/reanimation protocols?/, 'Necrons repair themselves: roll a D3, heal that many wounds, and bring back destroyed models with what is left.'],
  [/dark pacts?/, 'A Chaos bargain: gain Lethal or Sustained Hits for the attack, but risk mortal wounds on a failed Leadership test.'],
  [/synapse range|synapse/, 'Within 6" of a Synapse model, Tyranids test Battle-shock on 3D6 and get +1 Strength in melee.'],
  [/shadow in the warp/, 'Once per battle, Tyranids force every enemy unit to take a Battle-shock test.'],
  [/shadow of chaos/, 'Parts of the battlefield the Daemons control. It helps their units and weakens enemy nerves.'],
  [/oath of moment/, 'Space Marines pick one enemy unit each turn and re-roll their hits against it.'],
  [/waaagh!?/, 'The Ork army rule. Once per battle their units get riled up: a 5+ invulnerable save, Assault on their guns, and they can charge after advancing.'],
  [/for the greater good/, 'T’au teamwork: Observer units mark a target so that Guided units shoot it better.'],
  [/pain tokens?/, 'Drukhari earn these as enemies suffer, and spend them to empower their units.'],
  [/miracle dic?e/, 'Saved dice results that the Adepta Sororitas can use in place of a roll.'],
  [/battle focus/, 'Aeldari tokens spent on extra, fast manoeuvres.'],
];
const RE = new RegExp('(?<![\\w-])(?:' + G.map(([re], i) => `(?<g${i}>${re.source})`).join('|') + ')(?![\\w])', 'gi');
const INSIDE = '.ab, .strat-desc, .wkw, .notes, .banner, .conds, .fx-box, .hl, .abox-prof, .muted, .def-from, .tip, .info, .log, .rings-key, .what';
const SKIP = '.gl, .gl-pop, input, textarea, select, .chips, .seg, .tile, .dice-pad, .phases, .die-pick, .li-main, .nav, a';

function mark(root) {
  const zones = [];
  if (root.closest?.(INSIDE)) zones.push(root); else zones.push(...root.querySelectorAll(INSIDE));
  const todo = new Set();
  for (const z of zones) {
    const w = document.createTreeWalker(z, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const n = w.currentNode; if (n.data.length > 3 && !n.parentElement.closest(SKIP)) todo.add(n); }
  }
  for (const n of todo) {
    const t = n.data;
    RE.lastIndex = 0;
    let m, last = 0, frag = null;
    while ((m = RE.exec(t))) {
      const i = Object.entries(m.groups).find(([, v]) => v != null)?.[0].slice(1);
      frag ||= document.createDocumentFragment();
      frag.append(t.slice(last, m.index));
      const s = document.createElement('span');
      s.className = 'gl'; s.dataset.g = i; s.textContent = m[0];
      frag.append(s);
      last = m.index + m[0].length;
    }
    if (frag) { frag.append(t.slice(last)); n.replaceWith(frag); }
  }
}

let pop = null;
const closePop = () => { pop?.remove(); pop = null; };
function showPop(el) {
  closePop();
  pop = document.createElement('div');
  pop.className = 'gl-pop';
  const b = document.createElement('b'); b.textContent = el.textContent;
  const p = document.createElement('div'); p.textContent = G[+el.dataset.g][1];
  pop.append(b, p);
  document.body.append(pop);
  const r = el.getClientRects()[0] || el.getBoundingClientRect(), app = document.getElementById('app').getBoundingClientRect();
  const w = pop.offsetWidth, ht = pop.offsetHeight;
  const left = Math.max(app.left + 8, Math.min(r.left + r.width / 2 - w / 2, app.right - w - 8));
  const above = r.top - ht - 10 > 4;
  pop.style.left = left + 'px';
  pop.style.top = (above ? r.top - ht - 10 : r.bottom + 10) + 'px';
  pop.classList.toggle('below', !above);
  pop.style.setProperty('--tail', Math.max(10, Math.min(r.left + r.width / 2 - left, w - 10)) + 'px');
}

export function startGlossary() {
  const pending = new Set();
  let queued = false;
  const flush = () => { queued = false; const list = [...pending]; pending.clear(); for (const n of list) if (n.isConnected) mark(n); };
  new MutationObserver(muts => {
    for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1 && !n.matches('.gl, .gl-pop, .toast')) pending.add(n);
    if (pending.size && !queued) { queued = true; requestAnimationFrame(flush); }
  }).observe(document.body, { childList: true, subtree: true });
  mark(document.body);
  // capture phase: a tap on a word explains it instead of pressing the button around it
  document.addEventListener('click', e => {
    const el = e.target.closest?.('.gl');
    if (el) { e.preventDefault(); e.stopPropagation(); showPop(el); return; }
    if (pop) { const inside = e.target.closest?.('.gl-pop'); closePop(); if (inside) e.stopPropagation(); }
  }, true);
  document.addEventListener('scroll', closePop, true);
}
