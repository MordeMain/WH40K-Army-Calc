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
  [/stealth/, 'If every model in the unit has it, the unit always counts as in cover against shooting: the attacker’s BS is 1 worse.'],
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
  // words used by stratagems and enhancements
  [/(?:not )?(?:fully )?hidden(?! (?:hand|blade))/, 'Infantry, Beasts and Swarms inside terrain whose unit has not shot since the previous turn. Enemies only see them from within detection range (normally 15").'],
  [/detection range/, 'How close an enemy must be to see a hidden unit: 15" unless a rule changes it.'],
  [/fully visible/, 'Every part of the target that faces the attacker can be seen. If not, the target gets the benefit of cover.'],
  [/\bmobile\b/, 'The model can move straight through dense terrain, as Infantry can.', 'caps'],
  [/battlefield edges?/, 'The outer edge of the table. Units from reserves usually arrive wholly within 6" of one.'],
  [/deployment zones?/, 'The part of the table where a player sets up their army before the battle.'],
  [/wholly within/, 'Every part of every model’s base must be inside that distance or area.'],
  [/eligible to shoot/, 'Allowed to shoot now. Normally not after advancing or falling back, or when the unit already shot this phase.'],
  [/eligible to (?:declare a )?charge/, 'Allowed to charge now. Normally not after advancing or falling back, or when already engaged.'],
  [/eligible to fight/, 'Allowed to fight now: it is engaged, or it charged this turn, and it has not fought yet this phase.'],
  [/selected to (?:shoot|fight|move)/, 'The moment a player picks this unit for that step, before anything is rolled or moved.'],
  [/(?:starts? an |performs? an )?actions?(?= (?:is|does|while|this|that|before|until|and)|[.,;)]|$)/, 'A mission task done instead of shooting. It is usually lost if the unit moves, shoots or fights.'],
  [/re-?rolls?/, 'Roll the die again and keep the second result. A die can never be re-rolled twice.'],
  [/unmodified/, 'The number the die shows, before any plus or minus.'],
  [/\bheals?\b/, 'Wounded models get lost wounds back. If nobody is wounded, a destroyed model can come back with 1 wound.'],
  [/attached units?/, 'A squad and the Leader (or Support) that joined it. They count as one unit.'],
  [/bodyguard (?:models?|units?)/, 'The squad a Leader has joined. It takes the damage first.'],
  [/coherency/, 'Models of a unit must stay close to each other. Stragglers are removed at the end of the turn.'],
  [/half range/, 'Within half of the weapon’s range: this is where Rapid Fire and Melta work.'],
  [/InSv/, 'Invulnerable save: Armour Penetration never changes it.'],
  [/\bfly\b/, 'Can take to the skies: move over models and terrain, with 2" less movement.', 'caps'],
  // unit keywords, only when written in capitals
  [/smoke(?=\W|$)/, 'Units with smoke launchers. They can use the Smokescreen stratagem to give cover.', 'caps'],
  [/explosives|grenades/, 'Units carrying grenades. They can use the Explosives stratagem to deal mortal wounds.', 'caps'],
  [/infantry/, 'Keyword: soldiers on foot. They can hide in terrain and move through it.', 'caps'],
  [/mounted/, 'Keyword: bikes, horses and other riders.', 'caps'],
  [/monsters?/, 'Keyword: large creatures. They can shoot while engaged, at −1 to hit.', 'caps'],
  [/vehicles?/, 'Keyword: tanks, walkers and other machines. They can shoot while engaged, at −1 to hit.', 'caps'],
  [/walkers?/, 'Keyword: vehicles on legs.', 'caps'],
  [/characters?/, 'Keyword: heroes. Leaders can join a squad; Precision attacks can pick them out.', 'caps'],
  [/epic heroe?s?/, 'Keyword: named characters. Only one of each in an army, and no enhancements.', 'caps'],
  [/psykers?/, 'Keyword: models with psychic powers. Some rules work better against them.', 'caps'],
  [/transports?/, 'Keyword: can carry other units inside.', 'caps'],
  [/aircraft/, 'Keyword: planes. They start in reserves, only make ingress moves, and leave again at the end of the opponent’s turn.', 'caps'],
  [/titanic/, 'Keyword: the very biggest models. Many stratagems can’t be used on them.', 'caps'],
  [/beasts?|swarms?/, 'Keyword: animals and swarms. Like Infantry, they can hide in terrain.', 'caps'],
  [/terminators?/, 'Keyword: units in Terminator armour.', 'caps'],
  [/fortifications?/, 'Keyword: buildings and defences. They can’t go into reserves.', 'caps'],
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
    while (w.nextNode()) { const n = w.currentNode; if (n.data.length && !n.parentElement.closest(SKIP)) todo.add(n); }
  }
  // one phrase can be cut up by markup ("<span>[RAPID</span> <span>FIRE]</span>"), so whole runs of text are read
  const runs = [];
  for (const n of todo) {
    const block = n.parentElement.closest('li, p, div, td, ul, button, summary, label, small') , prev = runs.at(-1);
    if (prev && prev.block === block && !brBetween(prev.nodes.at(-1), n)) prev.nodes.push(n); else runs.push({ block, nodes: [n] });
  }
  for (const { nodes } of runs) markRun(nodes);
}
/** Is there a line break or an already marked word between two text nodes? */
function brBetween(a, b) {
  const r = document.createRange();
  r.setStartAfter(a); r.setEndBefore(b);
  const f = r.cloneContents();
  return !!f.querySelector('br, .gl, ul, li, p, div, img') || f.textContent.trim().length > 0;
}
function markRun(nodes) {
  const text = nodes.map(n => n.data).join('');
  const hits = [];
  RE.lastIndex = 0;
  let m;
  while ((m = RE.exec(text))) {
    const i = Object.entries(m.groups).find(([, v]) => v != null)?.[0].slice(1);
    if (G[+i][2] === 'caps' && m[0] !== m[0].toUpperCase()) continue;
    hits.push({ a: m.index, b: m.index + m[0].length, i, t: m[0] });
  }
  if (!hits.length) return;
  let pos = 0;
  for (const n of nodes) {
    const t = n.data, from = pos, to = pos + t.length;
    pos = to;
    const here = hits.filter(x => x.a < to && x.b > from);
    if (!here.length) continue;
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const x of here) {
      const a = Math.max(0, x.a - from), b = Math.min(t.length, x.b - from);
      if (a > last) frag.append(t.slice(last, a));
      const s = document.createElement('span');
      s.className = 'gl'; s.dataset.g = x.i; s.dataset.t = x.t; s.textContent = t.slice(a, b);
      frag.append(s);
      last = b;
    }
    if (last < t.length) frag.append(t.slice(last));
    n.replaceWith(frag);
  }
}

let pop = null;
const closePop = () => { pop?.remove(); pop = null; };
function showPop(el) {
  closePop();
  pop = document.createElement('div');
  pop.className = 'gl-pop';
  const b = document.createElement('b'); b.textContent = el.dataset.t || el.textContent;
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
