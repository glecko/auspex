import { missingAgainst } from './combat'
import { actionOf, changeBlood, initiative, paid } from './creatures'
import {
  PROGRAMMED, changed, fighterSheet, freshFighter, hurt, isDead, meet, raisedIn, setLosses, spend, spendable, summonedBy, usablePowers,
  type Against, type Attack, type Entrant, type Fighter, type Sheet, type Spell, type Summoning,
} from './fighter'
import { SHIFT_AT_ONCE, channelRage, regenerateGarou, shiftOf, wakeDifficulty } from './garou'
import { healWound, type Wound } from './health'
import { d10, expectedAbsorbed, expectedFrom, netChances, netRoll, seeded, type Random } from './rolls'
import { rules } from './rules'
import {
  IGNORED_TURNS, WORTH, bestMain, blowOf, callOf, callWorths, commandOf, difficultyOf, guardOf, harmOf, noPlan, planOf, resistDice, rollDice, shiftDice, soakDice, spellWorths,
  spendingOn, standOf, strainOf, threatOf, victimOf, weightOf, worthBracing, worthIgnoring, type Field, type Focus, type Plan, type Stand, type Table,
  type Threat,
} from './tactics'
import { traitKind } from './traits'

/** Works out a fight by fighting it many times, with the same luck every time it is asked. */

export interface Report {
  /** Chance that the side of the players wins, and that nobody has by the time it has gone on for too long. */
  wins: number
  undecided: number
  /** Chance that at least one player falls, that at least two do… Those who are then finished off had fallen too. */
  fallen: number[]
  /** Chance that everybody on the side of the players is gone for good. */
  allDead: number
  /** Whom each side should go for first. Only the sides that have a choice. */
  first: { ours: boolean; advice?: Advice }[]
}

/** Found by fighting it with a whole side going for each of its enemies before any other. */
export interface Advice {
  /** Several when they are as good as each other, and none when it makes no difference at all. */
  names: string[]
  /** Chance that the side of the players wins that way. */
  wins: number
}

/** What a simulation leaves out, by name. */
export interface Omissions {
  /** Powers that could matter and that it cannot count. */
  uncounted: { name: string; powers: string[] }[]
  /** Traits that count as none for not being on the sheet. */
  missing: { name: string; traits: string[] }[]
  /** Traits that some power needs and that are not on the sheet, so that it is not used by them or against them. */
  unknown: { name: string; traits: string[] }[]
  /** Those who cannot hurt anybody. */
  unarmed: string[]
}

export interface Simulation {
  /** Fights this many more. */
  run(fights: number): void
  /** Fights once more to find whom to go for first, and then how well that goes. False once both are known. */
  seek(): boolean
  report(): Report
  omissions: Omissions
}

const SEED = 1230
/** A fight that lasts longer than this has no winner. */
export const MOST_ROUNDS = 60

/** Fights between one look and the next at which enemies are clearly not the ones to go for first, and those that settle it. */
const ROUND = 250
const SETTLED = 4000
/** What everybody on a side still standing at the end counts for, beside winning. It decides where winning does not. */
const STANDING = 0.1
/** Nobody would notice less of a difference than this. */
const SAME = 0.005

/** Everybody in a fight, and what each is worth to the others. The threats are also those of whatever they could summon. */
export function muster(entrants: readonly Entrant[]): { sheets: Sheet[]; threats: Threat[] } {
  const sheets = entrants.map(fighterSheet)
  const all = [...sheets]
  for (const sheet of sheets) all.push(...summonedBy(sheet, all.length))
  meet(all)
  const fresh = all.map((sheet) => freshFighter(sheet))
  const enemiesOf = (f: Fighter) => fresh.filter((other) => !other.sheet.summoned && other.sheet.ours !== f.sheet.ours)
  // First the wounds. Then also what taking dice and turns from those who cause them is worth.
  const wounds = fresh.map((f) => threatOf(f, enemiesOf(f)))
  const threats = fresh.map((f) => threatOf(f, enemiesOf(f), wounds))
  for (const spell of all.flatMap((s) => s.stances.flatMap((stance) => stance.spells))) spell.against.forEach((a) => a?.worth.clear())
  return { sheets, threats }
}

export function simulation(entrants: readonly Entrant[], together: boolean): Simulation {
  const { sheets, threats } = muster(entrants)
  const tally = { fights: 0, wins: 0, undecided: 0, fallen: sheets.filter((s) => s.player).map(() => 0), allDead: 0 }
  const play = (nth: number, focus?: Focus) => fight(sheets, threats, together, seeded(SEED + nth * 7919), focus)
  const searches = [true, false].flatMap((ours) => {
    const names = [...new Set(sheets.filter((s) => s.ours !== ours).map((s) => s.name))]
    return names.length > 1 ? [searchOf(ours, names, play)] : []
  })

  const run = (fights: number) => {
    for (let i = 0; i < fights; i++) {
      const { winner, fighters } = play(tally.fights)
      tally.fights++
      if (winner === 'ours') tally.wins++
      else if (!winner) tally.undecided++
      const fallen = fighters.filter((f) => f.sheet.player && f.condition.out).length
      for (let n = 0; n < fallen; n++) tally.fallen[n]!++
      if (fighters.every((f) => !f.sheet.ours || f.sheet.summoned || isDead(f))) tally.allDead++
    }
  }
  const share = (n: number) => n / Math.max(1, tally.fights)
  return {
    run, omissions: omissionsOf(sheets),
    seek: () => {
      const search = searches.find((s) => !s.advice()) ?? searches.find((s) => !s.settled())
      search?.run()
      return searches.some((s) => !s.settled())
    },
    report: () => ({
      wins: share(tally.wins), undecided: share(tally.undecided), fallen: tally.fallen.map(share), allDead: share(tally.allDead),
      first: searches.map(({ ours, advice }) => ({ ours, advice: advice() })),
    }),
  }
}

/** How a fight ends for the side of the players: winning it, and then who is left standing on each side. */
function worthOf({ winner, fighters }: Outcome): number {
  const standing = (ours: boolean) => {
    const side = fighters.filter((f) => f.sheet.ours === ours && !f.sheet.summoned)
    return side.filter((f) => !f.condition.out).length / Math.max(1, side.length)
  }
  return (winner === 'ours' ? 1 : winner ? 0 : 0.5) + STANDING * (standing(true) - standing(false))
}

/** Tries each enemy as the first to go for, all of them equally, leaving out on the way those that are clearly worse. */
function searchOf(ours: boolean, names: readonly string[], play: (nth: number, focus: Focus) => Outcome) {
  const trials = names.map((name) => ({ name, wins: 0, sum: 0, squares: 0 }))
  type Trial = (typeof trials)[number]
  let left = trials
  let fights = 0
  let next = 0
  const settled = () => fights >= SETTLED
  const mean = (t: Trial) => t.sum / fights
  const variance = (t: Trial) => Math.max(0, t.squares / fights - mean(t) ** 2) / fights
  /** Those that are not worse than the best by more than luck explains, the best one first. */
  const contenders = (errors: number) => {
    const [best, ...rest] = [...left].sort((a, b) => mean(b) - mean(a)) as [Trial, ...Trial[]]
    return [best, ...rest.filter((t) => mean(best) - mean(t) <= Math.max(SAME, errors * Math.sqrt(variance(best) + variance(t))))]
  }
  const run = () => {
    const trial = left[next]!
    const outcome = play(fights, { ours, name: trial.name })
    const worth = ours ? worthOf(outcome) : -worthOf(outcome)
    if (outcome.winner === 'ours') trial.wins++
    trial.sum += worth
    trial.squares += worth ** 2
    next = (next + 1) % left.length
    if (next > 0 || ++fights % ROUND > 0) return
    left = contenders(settled() ? 2 : 3)
  }
  /** One that is the only one left is known before how well it goes is. */
  const advice = (): Advice | undefined => {
    if (!settled() && left.length > 1) return undefined
    return { names: left.length === names.length ? [] : left.map((t) => t.name), wins: left[0]!.wins / fights }
  }
  return { ours, run, advice, settled }
}

function omissionsOf(sheets: readonly Sheet[]): Omissions {
  const byName = [...new Map(sheets.map((s) => [s.name, s])).values()]
  const unknown = new Map<string, Set<string>>()
  const uncounted: Omissions['uncounted'] = []
  const missing: Omissions['missing'] = []
  const lack = (name: string, traits: string[]) => traits.forEach((t) => unknown.set(name, (unknown.get(name) ?? new Set()).add(t)))
  for (const sheet of byName) {
    const powers = usablePowers(sheet)
    const counted = new Set([...PROGRAMMED, ...sheet.stances.flatMap((s) => s.attacks.map((a) => a.name))])
    const asked = new Set<string>([...rules.initiative, 'Resistencia'])
    for (const { name, summon } of sheet.stances.flatMap((s) => s.summonings)) {
      counted.add(name)
      summon.control?.traits.forEach((t) => asked.add(t))
    }
    for (const p of powers) {
      const own = [...(p.traits ?? []), ...(p.damage?.traits ?? [])]
      if (counted.has(p.name)) own.forEach((t) => asked.add(t))
    }
    for (const spell of sheet.stances.flatMap((s) => s.spells)) {
      for (const enemy of byName.filter((s) => s.ours !== sheet.ours)) {
        const lacks = missingAgainst(spell.power, sheet.stats, enemy.stats)
        if (!lacks) continue
        counted.add(spell.name)
        lack(sheet.name, lacks.user)
        lack(enemy.name, lacks.victim)
      }
      const power = powers.find((p) => p.name === spell.name)
      power?.traits?.forEach((t) => asked.add(t))
    }
    // What the rules say is always on does not matter here, such as finer senses. What somebody has of their own may.
    const left = powers.filter((p) => !counted.has(p.name) && actionOf(p) !== 'ritual' && !(actionOf(p) === 'passive' && p.discipline)).map((p) => p.name)
    if (left.length > 0) uncounted.push({ name: sheet.name, powers: left })
    const traits = [...asked].filter((t) => traitKind(t) === 'attribute' && sheet.stats.traits[t] === undefined)
    if (traits.length > 0) missing.push({ name: sheet.name, traits })
  }
  return {
    uncounted, missing, unknown: [...unknown].map(([name, traits]) => ({ name, traits: [...traits] })),
    unarmed: byName.filter((s) => s.stances.every(({ attacks, spells, summonings }) => attacks.length + spells.length + summonings.length === 0)).map((s) => s.name),
  }
}

interface Outcome {
  winner?: 'ours' | 'theirs'
  fighters: Fighter[]
}

/** Whoever is out and will not get up by themself. */
const isLost = (f: Fighter) => f.condition.out && !f.condition.wakes

export function fight(sheets: readonly Sheet[], threats: readonly Threat[], together: boolean, random: Random, focus?: Focus): Outcome {
  const fighters = sheets.map((sheet) => freshFighter(sheet))
  const table: Table = { fighters, threats, together, focus }
  const every = (ours: boolean, is: (f: Fighter) => boolean) => fighters.every((f) => f.sheet.ours !== ours || is(f))
  const order: { f: Fighter; at: number }[] = []
  for (let round = 0; round < MOST_ROUNDS; round++) {
    // Whoever has been summoned can be attacked at once, and acts from the next round on.
    if (order.length < fighters.length) {
      for (const f of fighters.slice(order.length)) order.push({ f, at: initiative(f.sheet.stats, d10(random)) + random() })
      order.sort((a, b) => b.at - a.at)
    }
    for (const f of fighters) {
      f.spent = 0
      f.braced = false
    }
    for (const { f: who } of order) {
      // Nobody asks how the enemies end. The players' side can still be finished off once it has lost.
      if (every(false, isLost)) return { winner: 'ours', fighters }
      if (every(true, isDead)) return { winner: 'theirs', fighters }
      who.turns++
      if (who.sheet.kind === 'garou') recover(who, random)
      if (who.condition.out) continue
      if (!losesTurn(who, threats[who.sheet.index]!, random)) act(who, table, random)
      pass(who)
    }
  }
  return { winner: every(false, isLost) ? 'ours' : every(true, isLost) ? 'theirs' : undefined, fighters }
}

/** A garou's turn begins: they heal, and they may wake if a blow had knocked them out. */
function recover(who: Fighter, random: Random): void {
  if (who.vitals.wounds.length === 0 || isDead(who)) return
  const { sheet } = who
  const wounds = regenerateGarou(who.vitals, sheet.track.length, sheet.breed, who.stance.key)
  if (wounds) who.vitals = { ...who.vitals, wounds }
  if (who.vitals.fallen === 'knockedOut') {
    const dice = rules.garouHealth.wake.traits.reduce((sum, t) => sum + (sheet.stats.traits[t] ?? 0), 0)
    const difficulty = wakeDifficulty(who.vitals.wounds)
    if (difficulty <= 10 && who.vitals.wounds.length < sheet.track.length && roll(who, dice, difficulty, stayingUp, random) > 0) {
      who.vitals = { ...who.vitals, fallen: undefined }
    }
  }
  changed(who)
}

/** Whether a power keeps somebody from acting this turn. Some let them try to break free every time. */
function losesTurn(who: Fighter, { whole }: Threat, random: Random): boolean {
  if (who.lostTurns === 0) return false
  // At most half of the turns that are ever counted ahead, as nobody knows how many are left.
  const free = whole * Math.min(who.lostTurns, WORTH.horizon / 2)
  if (who.escape && roll(who, Math.max(0, who.escape.dice - who.lostDice), who.escape.difficulty, (n) => (n > 0 ? free : 0), random) > 0) {
    who.lostTurns = 0
    return false
  }
  who.lostTurns--
  return true
}

/** The end of somebody's turn. */
function pass(who: Fighter): void {
  if (who.ignoring > 0) who.ignoring--
  if (who.losses.length > 0) setLosses(who, who.losses.map((l) => ({ ...l, turns: l.turns - 1 })).filter((l) => l.turns > 0))
  if (who.staying !== undefined && --who.staying <= 0) leave(who)
}

function leave(who: Fighter): void {
  who.gone = true
  changed(who)
}

function payResolucion(who: Fighter, points = 1): void {
  who.vitals = { ...who.vitals, resolucion: who.vitals.resolucion - points }
}

function pay(who: Fighter, cost: Attack['cost'], blood: number): void {
  if (!cost) return
  who.vitals = { ...who.vitals, ...paid(who.vitals, cost) }
  who.spent += blood
}

/** What comes before the main actions: the claws, another form, or blood for attributes and wounds. */
function prepare(who: Fighter, plan: Plan, random: Random): void {
  if (plan.claws) {
    spend(who, who.sheet.claws!)
    who.clawsOut = true
  }
  if (plan.stance && who.sheet.kind === 'garou') {
    const shift = shiftOf(who.stance.key, plan.stance.key, who.sheet.breed)!
    if (plan.rage) who.vitals = { ...who.vitals, ...paid(who.vitals, SHIFT_AT_ONCE) }
    if (shift.free || plan.rage || netRoll(random, shiftDice(who), shift.difficulty) >= shift.successes) who.stance = plan.stance
  }
  const raised = plan.raise.reduce((sum, n) => sum + n, 0)
  if (raised > 0) {
    spend(who, raised)
    who.raised = who.raised.map((n, i) => n + plan.raise[i]!)
  }
  for (const wound of plan.heal) {
    const { blood } = who.vitals
    who.vitals = { ...who.vitals, ...healWound(who.vitals, who.sheet.kind, wound, 0) }
    who.spent += blood - who.vitals.blood
  }
  if (plan.heal.length > 0) changed(who)
}

function act(who: Fighter, table: Table, random: Random): void {
  const { sheet } = who
  const choose = () => {
    const victim = victimOf(who, table, isDead)
    who.target = victim?.place
    return victim
  }
  let victim = choose()
  if (!victim) return
  const plan = victim.condition.out ? noPlan() : planOf(who, victim, table)
  prepare(who, plan, random)
  if (who.vitals.resolucion > 0 && !victim.condition.out && worthIgnoring(who, victim, table, plan)) {
    payResolucion(who)
    who.ignoring = IGNORED_TURNS
  }

  // The main action, which another form may take, and the extra ones.
  let potencia = false
  for (let i = 0; i <= sheet.extras.length; i++) {
    const cost = i > 0 ? 1 : 0
    if (i === 0 && plan.stance && sheet.kind !== 'garou') {
      const { change } = plan.stance
      pay(who, change?.cost, change?.cost?.blood ?? 0)
      who.stance = plan.stance
      if (!change?.additional) continue
    }
    if (i > 0 && victim.condition.out) {
      victim = choose()
      // Blood is not for finishing off the fallen.
      if (!victim || victim.condition.out) return
    }
    const blood = spendable(who) - plan.kept - cost
    if (i > 0 && blood < 0) return
    const strong = potencia || (plan.potencia && blood >= 1)
    const stand = standOf(who, strong)
    const less = i > 0 ? sheet.extras[i - 1]! : 0
    const look = { who, guard: guardOf(victim), threat: table.threats[victim.sheet.index], turns: plan.turns, price: plan.price, field: plan.field }
    const main = bestMain(look, stand, less, Math.max(0, blood), i === sheet.extras.length || blood < 1)
    if ((!main.attack && !main.spell && !main.summoning) || (i > 0 && main.worth <= plan.price)) return
    spend(who, cost)
    if (main.spell) {
      cast(who, main.spell, victim, stand, less, look, random)
      continue
    }
    if (main.summoning) {
      call(who, main.summoning, stand, less, Math.max(0, blood), { ...look, field: look.field! }, table, random)
      continue
    }
    const attack = main.attack!
    if (main.reloads) {
      if (--who.unloaded[attack.slot]! === 0) who.readyAt[attack.slot] = Math.max(who.readyAt[attack.slot]!, who.turns + 1)
      continue
    }
    if (strong && !potencia && attack.potencia > 0) {
      spend(who, 1)
      potencia = true
    }
    pay(who, attack.cost, attack.blood)
    if (attack.reload > 0) {
      who.unloaded[attack.slot] = attack.reload
      // That many turns go by, however fast they act.
      who.readyAt[attack.slot] = who.turns + attack.reload + 1
    }
    strike(who, attack, victim, { ...stand, potencia }, less, random)
  }
}

/** Getting up, or not falling: what those successes are worth to a garou. */
const stayingUp = (successes: number): number => (successes > 0 ? WORTH.fall : 0)

/** A roll, with whatever Resolución is worth spending on it before and after. */
function roll(who: Fighter, dice: number, difficulty: number, worths: (successes: number) => number, random: Random): number {
  if (who.vitals.resolucion < 1) return netRoll(random, dice, difficulty)
  const chances = dice > 0 ? netChances(dice, difficulty) : [1]
  const { added, enough } = spendingOn(chances, worths, who.vitals.resolucion)
  if (added > 0) payResolucion(who, added)
  let got = netRoll(random, dice, difficulty) + added
  while (who.vitals.resolucion >= 1 && worths(got) < enough[who.vitals.resolucion]!) {
    payResolucion(who)
    got = netRoll(random, dice, difficulty) + added
  }
  return got
}

function strike(who: Fighter, attack: Attack, victim: Fighter, stand: Stand, less: number, random: Random): void {
  const guard = guardOf(victim)
  const blow = blowOf(attack, stand, guard)
  const usual = rules.weapons.difficulty
  const weight = weightOf(attack.type, attack.wild, guard)
  const hits = roll(who, rollDice(attack, stand, less), attack.difficulty, (n) => weight * expectedFrom(n, blow), random)
    - (attack.physical ? netRoll(random, blow.shield, usual) : 0)
  if (hits <= 0) return
  const dice = blow.damage + hits
  const damage = blow.sure + roll(who, dice, usual, (n) => weight * expectedAbsorbed(blow.sure + n, blow.soak, usual, blow.most), random)
  const through = absorb(victim, damage, attack.type, attack.physical, attack.penetration, usual, true, random)
  if (through <= 0) return
  // House rule: of aggravated wounds from a cainite's body, a garou in Crinos takes half as lethal ones.
  const lethal = attack.wild && victim.stance.crinos ? Math.ceil(through / 2) : 0
  wound(victim, [['l', lethal], [attack.type, through - lethal]], random)
}

/** The wounds that get through, with the blood and the Resolución worth spending on absorbing them. */
function absorb(victim: Fighter, damage: number, type: Wound, physical: boolean, penetration: number, difficulty: number, braces: boolean, random: Random): number {
  if (damage <= 0) return 0
  let guard = guardOf(victim)
  let sure = 0
  if (braces && victim.sheet.sureSoak && !victim.braced && !victim.condition.out && spendable(victim) >= 1
    && worthBracing(guard, damage, type, physical, penetration, difficulty)) {
    spend(victim, 1)
    victim.braced = true
    guard = { ...guard, braced: true }
    sure = guard.stance.fortitude
  }
  const dice = soakDice(guard, type, physical, penetration)
  const left = (absorbed: number) => Math.max(0, damage - sure - absorbed)
  // Nothing absorbs what no dice are rolled against, not even Resolución.
  if (dice === 0) return left(0)
  return left(victim.condition.out ? netRoll(random, dice, difficulty) : roll(victim, dice, difficulty, (n) => -harmOf(victim, left(n), type), random))
}

function wound(victim: Fighter, wounds: [Wound, number][], random: Random): void {
  for (const [type, count] of wounds) if (count > 0) hurt(victim, type, count)
  // Incapacitado by lethal or aggravated wounds, a garou still has their Rabia once.
  if (victim.condition.collapse === 'Incapacitado') {
    const dice = victim.sheet.stats.traits[rules.garouSheet.pools.rage] ?? 0
    victim.vitals = { ...victim.vitals, ...channelRage(victim.vitals, roll(victim, dice, rules.garouHealth.channel, stayingUp, random)) }
    changed(victim)
  }
}

function cast(who: Fighter, spell: Spell, victim: Fighter, stand: Stand, less: number, { threat, turns }: { threat?: Threat; turns: number }, random: Random): void {
  const against = spell.against[victim.stance.id]!
  const guard = guardOf(victim)
  pay(who, spell.cost, spell.blood)
  const worths = spellWorths(spell, against, guard, turns, threat)
  const worthOf = (n: number) => worths[Math.min(worths.length - 1, n)]!
  let successes = spell.dice === undefined ? 1 : roll(who, rollDice(spell, stand, less), difficultyOf(against, guard), worthOf, random)
  const usual = rules.weapons.difficulty
  if (successes > 0 && spell.physical) successes -= netRoll(random, guard.stance.shield - victim.lostDice, usual)
  if (successes <= 0) return
  const hitOf = (n: number) => against.hits[Math.min(against.hits.length - 1, n)]!

  const { resist } = against
  if (resist && (resist.roll === 'once' || resist.roll === 'opposed') && !victim.condition.out && victim.vitals.resolucion >= resist.resolucion) {
    if (resist.resolucion > 0) payResolucion(victim, resist.resolucion)
    const left = (got: number) => (resist.roll === 'once' ? (got > 0 ? 0 : successes) : Math.max(0, successes - got))
    successes = left(roll(victim, resistDice(against, guard), resist.difficulty, (n) => -worthOf(left(n)), random))
    if (successes === 0) return
  }

  const hit = hitOf(successes)
  if (hit.gathered > 0 && !victim.condition.out) gather(victim, spell, against, hit.gathered, random)
  if (hit.wounds > 0 && hit.type) {
    const difficulty = typeof hit.soak === 'number' ? hit.soak : usual
    const through = hit.soak === 'none' ? hit.wounds : absorb(victim, hit.wounds, hit.type, spell.physical, 0, difficulty, !spell.fire, random)
    if (through > 0) wound(victim, [[hit.type, through]], random)
  }
  drain(who, victim, hit.blood, hit.stolenBlood)
  if (hit.lostTurns > victim.lostTurns) {
    victim.lostTurns = hit.lostTurns
    victim.escape = resist?.roll === 'eachTurn' ? { dice: resist.dice + raisedIn(resist.raisedBy, victim.raised), difficulty: resist.difficulty } : undefined
  }
  if (hit.turns > 0 && hit.dice + hit.physicalDice > 0) {
    // The same power does not add to itself: the stronger one stays.
    const before = victim.losses.find((l) => l.power === spell.name)
    const size = (l: { dice: number; physicalDice: number; turns: number }) => (l.dice + l.physicalDice) * l.turns
    if (!before || size(hit) > size(before)) {
      setLosses(victim, [...victim.losses.filter((l) => l !== before), { power: spell.name, dice: hit.dice, physicalDice: hit.physicalDice, turns: hit.turns }])
    }
  }
}

/** Brings creatures to the side of whoever calls them. */
function call(
  who: Fighter, summoning: Summoning, stand: Stand, less: number, blood: number, look: Parameters<typeof bestMain>[0] & { field: Field }, { fighters }: Table, random: Random,
): void {
  const { summon, control, creatures } = summoning
  const dice = summoning.dice === undefined ? undefined : rollDice(summoning, stand, less)
  const worths = callWorths(summoning, look, stand, less, blood, (dice ?? 1) + who.vitals.resolucion)
  if (!summon.paidEach) {
    pay(who, summoning.cost, summoning.blood)
    blood -= summoning.blood
  }
  const successes = dice === undefined ? 1 : roll(who, dice, summoning.difficulty, (n) => worths[Math.min(worths.length - 1, n)]!, random)
  const { points, blood: spent, worth } = callOf(summoning, who, successes, blood, look)
  if (points.length === 0) return
  if (control) {
    const command = commandOf(control, successes, stand, less)
    if (roll(who, command.dice, command.difficulty, (n) => (n >= control.needs ? worth : 0), random) < control.needs) return
  }
  spend(who, spent)
  for (const given of points) {
    const creature = freshFighter(creatures[given]!, fighters.length)
    creature.staying = summon.lasts?.[successes - 1]
    fighters.push(creature)
    who.summons.push(creature)
  }
}

/** Successes that stay against somebody, who can spend Resolución to take some of them away before they are too many. */
function gather(victim: Fighter, { name }: Spell, against: Against, successes: number, random: Random): void {
  const { resist } = against
  const breaksAt = against.breaksAt!
  let total = (victim.gathered.get(name) ?? 0) + successes
  const left = (taken: number) => strainOf(victim, Math.max(0, total - taken), breaksAt)
  while (resist && victim.vitals.resolucion >= resist.resolucion) {
    const dice = resistDice(against, guardOf(victim))
    const saved = left(0) - netChances(dice, resist.difficulty).reduce((sum, p, n) => sum + p * left(n), 0)
    if (saved <= resist.resolucion * WORTH.resolucion) break
    payResolucion(victim, resist.resolucion)
    total = Math.max(0, total - roll(victim, dice, resist.difficulty, (n) => -left(n), random))
  }
  victim.gathered.set(name, total)
  if (total < breaksAt) return
  leave(victim)
}

/** Blood that a power takes from somebody who has it. Whoever steals it cannot get more than there was. */
function drain(who: Fighter, victim: Fighter, blood: number, stolen: number): void {
  if (blood <= 0) return
  const there = victim.sheet.stats.blood === undefined ? Infinity : victim.vitals.blood
  if (Number.isFinite(there)) {
    victim.vitals = { ...victim.vitals, blood: Math.max(0, there - blood) }
    changed(victim)
  }
  if (stolen > 0 && who.sheet.kind === 'cainita') who.vitals = { ...who.vitals, blood: changeBlood(who.vitals.blood, Math.min(there, stolen), who.sheet.stats) }
}

