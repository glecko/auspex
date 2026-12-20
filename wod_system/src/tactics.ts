import { canPay, conditionOf } from './creatures'
import {
  attributes, boxesLeft, nextHealing, penaltyOf, raisedIn, spendable, staminaPlace, type Against, type Attack, type Fighter, type Spell, type Stance,
  type Summoning,
} from './fighter'
import { lostTheWolf, shiftOf } from './garou'
import { healingCost, removeWound, type Wound } from './health'
import type { CreatureKind } from './model'
import { expectedAbsorbed, expectedWounds, netChances, type Blow } from './rolls'
import { rules } from './rules'

/** What everything is worth, in wounds: what decides whether something is better spent now or kept. */
export const WORTH = {
  /** A point of blood that would not be left over at the end of the fight. */
  blood: 0.3,
  /** A point of Resolución. It can always take one wound away, as one more success to absorb, and that is the least of its uses. */
  resolucion: 1.2,
  /** Not falling, besides the wounds that do it. */
  fall: 3,
  /** A point of Rabia. */
  rage: 0.3,
  /** A wound that somebody does not suffer, when they could fall. */
  health: 0.6,
  /** A wound that an enemy cannot do, for having lost dice or turns. */
  control: 0.4,
  /** A wound that goes to a summoned creature and not to somebody else. */
  decoy: 0.6,
  /** Turns ahead that are counted, at most. */
  horizon: 8,
}

/** A wound counts for a little more if it is hard to heal, as few live long enough to heal it, and for less if it does not bring letargo. */
const WEIGHT: Record<CreatureKind, Record<Wound, number>> = {
  cainita: { c: 0.6, l: 1, a: 1.1 },
  garou: { c: 0.6, l: 0.8, a: 1.5 },
  mortal: { c: 1, l: 1, a: 1 },
  otro: { c: 1, l: 1, a: 1 },
}

/** Dice lost beyond this many make no difference. */
const MOST_LOST = 12

/** More forms than there are in any fight, to tell them apart in a key. */
const STANCES = 256
/** More than the levels of any health track. */
const BOXES = 32

/** What somebody can do to their enemies in a turn. */
export interface Threat {
  /** Wounds, unhurt. */
  whole: number
  /** Index n is what having n dice less takes from it: in every roll, and only in physical ones. */
  dice: number[]
  physicalDice: number[]
}

export interface Table {
  /** Those who are summoned join at the end. */
  fighters: Fighter[]
  threats: readonly Threat[]
  /** Everybody goes for the same victim, instead of one for each. */
  together: boolean
  focus?: Focus
}

/** A side that goes for some of its enemies before any other, all at once, for as long as any of them is up. */
export interface Focus {
  ours: boolean
  /** Of the enemies. Those who share it are one choice: nobody could tell them apart. */
  name: string
}

const isUp = (f: Fighter) => !f.condition.out
const areEnemies = (a: Fighter, b: Fighter) => a.sheet.ours !== b.sheet.ours

/** How much somebody has left to lose to another: wounds, or the successes that would break them if those are fewer. */
function leftTo(who: Fighter, victim: Fighter): number {
  const boxes = boxesLeft(victim)
  const { breaker } = who.stance
  const against = breaker && breaker.blood <= spendable(who) ? breaker.against[victim.stance.id] : undefined
  if (!breaker || !against?.breaksAt) return boxes
  return Math.min(boxes, Math.ceil((against.breaksAt - (victim.gathered.get(breaker.name) ?? 0)) / Math.max(1, against.hits[1]!.gathered)))
}

/** The one to attack: high threat and low health first. Those who have fallen are left for when no enemy is up. */
export function victimOf(who: Fighter, { fighters, threats, together, focus }: Table, isDead: (f: Fighter) => boolean): Fighter | undefined {
  const first = focus?.ours === who.sheet.ours ? focus.name : undefined
  const isFirst = (f: Fighter) => f.sheet.name === first && areEnemies(who, f) && isUp(f)
  const focused = first !== undefined && fighters.some(isFirst)
  let anyUp = false
  const crowds = new Array<number>(fighters.length).fill(0)
  for (const f of fighters) {
    if (f === who || !isUp(f)) continue
    if (areEnemies(who, f)) anyUp = true
    else if (f.target !== undefined) crowds[f.target]!++
  }
  let best: Fighter | undefined
  let bestCrowd = 0
  let bestScore = 0
  for (const victim of fighters) {
    if (!areEnemies(who, victim) || (anyUp ? !isUp(victim) : isDead(victim)) || (focused && !isFirst(victim))) continue
    const crowd = together || focused ? 0 : crowds[victim.place]!
    const score = (threats[victim.sheet.index]!.whole + 0.1) / Math.max(1, leftTo(who, victim))
    if (!best || crowd < bestCrowd || (crowd === bestCrowd && score > bestScore)) {
      best = victim
      bestCrowd = crowd
      bestScore = score
    }
  }
  return best
}

/** One number for the points added to the attributes in these places. */
const codeOf = (places: readonly number[], raised: readonly number[], most: number): number => {
  let code = 0
  for (const place of places) code = code * (most + 1) + raised[place]!
  return code
}

/** Somebody as they would fight: in a form, with some attributes raised and some dice less. */
export interface Stand {
  stance: Stance
  raised: readonly number[]
  claws: boolean
  /** Dice for their wounds, zero or less. Only the rolls of their actions suffer it. */
  penalty: number
  lostDice: number
  lostPhysical: number
  potencia: boolean
}

export const standOf = (who: Fighter, potencia = false): Stand => ({
  stance: who.stance, raised: who.raised, claws: who.clawsOut, penalty: penaltyOf(who), lostDice: who.lostDice, lostPhysical: who.lostPhysical, potencia,
})

/** Somebody as they would be attacked. */
export interface Guard {
  who: Fighter
  stance: Stance
  raised: readonly number[]
  /** They absorb with sure successes. */
  braced: boolean
}

export const guardOf = (who: Fighter, braced = false): Guard => ({ who, stance: who.stance, raised: who.raised, braced })

export const rollDice = ({ dice = 0, raisedBy, bodily }: Pick<Attack, 'raisedBy' | 'bodily'> & { dice?: number }, stand: Stand, less = 0): number =>
  Math.max(0, dice + raisedIn(raisedBy, stand.raised) + stand.penalty - less - stand.lostDice - (bodily ? stand.lostPhysical : 0))

/** Dice that somebody absorbs with. Fortaleza always counts; Resistencia does not against aggravated wounds that are no blow. */
export function soakDice({ who, stance, raised, braced }: Guard, type: Wound, physical: boolean, penetration = 0): number {
  const bodily = type !== 'a' || physical
  const stamina = bodily ? Math.max(0, stance.stamina + raised[staminaPlace()]! - penetration) : 0
  return Math.max(0, stamina + (braced ? 0 : stance.fortitude) - who.lostDice - (bodily ? who.lostPhysical : 0))
}

/** The most wounds that make a difference. The fallen are attacked until nothing is left of them. */
const mostOf = (who: Fighter): number => (who.condition.out ? who.sheet.track.length : Math.max(1, boxesLeft(who)))

export function blowOf(attack: Attack, stand: Stand, guard: Guard): Blow {
  const sure = stand.potencia ? attack.potencia : 0
  const lost = stand.lostDice + (attack.bodilyDamage ? stand.lostPhysical : 0)
  return {
    shield: attack.physical ? Math.max(0, guard.stance.shield - guard.who.lostDice) : 0,
    damage: Math.max(0, attack.damage + raisedIn(attack.damageRaisedBy, stand.raised) - sure - lost),
    sure: sure - (guard.braced ? guard.stance.fortitude : 0),
    soak: soakDice(guard, attack.type, attack.physical, attack.penetration), most: mostOf(guard.who),
  }
}

export function weightOf(type: Wound, wild: boolean, { who, stance }: Guard): number {
  const weights = WEIGHT[who.sheet.kind]
  return wild && stance.crinos ? (weights.l + weights.a) / 2 : weights[type]
}

/** What an attack is expected to be worth. */
export const attackWorth = (attack: Attack, stand: Stand, guard: Guard, less = 0, bonus = 0): number =>
  weightOf(attack.type, attack.wild, guard) * expectedWounds(rollDice(attack, stand, less), attack.difficulty, blowOf(attack, stand, guard), bonus)

/** The difficulty of a power against somebody whose attributes may have been raised, and the dice that they resist it with. */
export const difficultyOf = ({ difficulty, raisedBy }: Against, { raised }: Guard): number => Math.min(10, difficulty + raisedIn(raisedBy, raised))
export const resistDice = ({ resist }: Against, { who, raised }: Guard): number => (resist ? Math.max(0, resist.dice + raisedIn(resist.raisedBy, raised) - who.lostDice) : 0)

/** Chances of what is left of n successes once these dice take some away. */
const lessened = (chances: readonly number[], dice: number, difficulty: number): number[] => {
  const left = chances.map(() => 0)
  const taken = netChances(dice, difficulty)
  chances.forEach((p, n) => taken.forEach((q, less) => {
    left[Math.max(0, n - less)]! += p * q
  }))
  return left
}

/** How near these successes are to breaking somebody, from 0 to 1. The last ones count for the most: a fight often ends before there are enough. */
const gatheredShare = (gathered: number, breaksAt: number): number => Math.min(1, gathered / breaksAt) ** 2

/**
 * What each number of successes of a power is worth against a victim: the wounds, and what they will not do for having lost dice,
 * turns or blood. With no turns ahead, only the wounds count.
 */
export function spellWorths(spell: Spell, against: Against, guard: Guard, turns: number, threat: Threat | undefined): number[] {
  const { who, stance, braced } = guard
  const ahead = threat && !who.condition.out ? Math.ceil(turns) : 0
  const before = ahead > 0 ? who.losses.find((l) => l.power === spell.name) : undefined
  const pays = !against.resist || who.vitals.resolucion >= against.resist.resolucion
  const soft = soakDice({ ...guard, braced: braced && !spell.fire }, 'l', spell.physical)
  const most = mostOf(who)
  const blood = ahead > 0 && who.sheet.kind === 'cainita' ? Math.min(31, who.vitals.blood) : 31
  const lost = Math.min(ahead, who.lostTurns)
  const old = before ? Math.min(MOST_LOST, before.dice + before.physicalDice) * 16 + Math.min(15, before.turns) : 0
  const resisting = resistDice(against, guard)
  const gathered = who.gathered.get(spell.name) ?? 0
  const key = soft + 64 * (most + BOXES * (ahead + 16 * (lost + 16 * (blood + 32 * (old + 256 * (Number(pays) + 2 * (Number(braced) + 2 * (Math.min(31, who.lostDice) + 32 * (resisting + 32 * Math.min(31, gathered))))))))))
  const known = against.worth.get(key)
  if (known) return known

  const weights = WEIGHT[who.sheet.kind]
  const tollOf = (dice: number, physicalDice: number, forTurns: number) =>
    !threat ? 0 : Math.min(ahead, forTurns) * ((threat.dice[Math.min(MOST_LOST, dice)] ?? 0) + (threat.physicalDice[Math.min(MOST_LOST, physicalDice)] ?? 0))
  const plain = against.hits.map((hit, n) => {
    if (n === 0) return 0
    let worth = 0
    if (hit.wounds > 0 && hit.type) {
      const dice = hit.soak === 'none' ? 0 : soakDice({ ...guard, braced: braced && !spell.fire }, hit.type, spell.physical)
      const sure = hit.soak !== 'none' && braced && !spell.fire ? stance.fortitude : 0
      const difficulty = typeof hit.soak === 'number' ? hit.soak : rules.weapons.difficulty
      worth += weights[hit.type] * expectedAbsorbed(Math.min(99, hit.wounds) - sure, dice, difficulty, most)
    }
    if (hit.gathered > 0 && against.breaksAt && !who.condition.out) {
      const had = gatheredShare(gathered, against.breaksAt)
      worth += (most * (gatheredShare(gathered + hit.gathered, against.breaksAt) - had)) / (1 - had)
    }
    if (ahead === 0 || !threat) return worth
    const escape = against.resist?.roll === 'eachTurn' ? netChances(resisting, against.resist.difficulty)[0]! : 1
    let held = 0
    for (let turn = 1, chance = escape; turn <= Math.min(ahead, hit.lostTurns); turn++, chance *= escape) held += chance
    worth += WORTH.control * threat.whole * Math.max(0, held - lost)
    if (hit.dice + hit.physicalDice > 0) {
      const kept = before ? tollOf(before.dice, before.physicalDice, before.turns) : 0
      worth += WORTH.control * Math.max(0, tollOf(hit.dice, hit.physicalDice, hit.turns) - kept)
    }
    // Without blood a cainite falls, with no wound at all.
    if (hit.blood > 0 && who.sheet.kind === 'cainita') worth += hit.blood >= blood ? most : hit.blood * WORTH.blood * (blood < 10 ? 0.8 : 0.4)
    return worth + hit.stolenBlood * WORTH.blood * 0.5
  })
  // What the victim does to avoid it is already in what each success is worth.
  const { resist } = against
  const avoided = resist?.roll === 'once' && pays ? 1 - netChances(resisting, resist.difficulty)[0]! : 0
  const shield = spell.physical ? Math.max(0, stance.shield - who.lostDice) : 0
  const worths = plain.map((_, n) => {
    let chances = plain.map((__, i) => Number(i === n))
    if (shield > 0) chances = lessened(chances, shield, rules.weapons.difficulty)
    if (resist?.roll === 'opposed' && pays) chances = lessened(chances, resisting, resist.difficulty)
    return (1 - avoided) * chances.reduce((sum, p, i) => sum + p * plain[i]!, 0)
  })
  against.worth.set(key, worths)
  return worths
}

/** Chances of each number of successes of a power, which is one if nobody rolls. */
export const successesOf = (spell: Spell, against: Against, stand: Stand, guard: Guard, less = 0): readonly number[] =>
  spell.dice === undefined ? [0, 1] : netChances(rollDice(spell, stand, less), difficultyOf(against, guard))

export const average = (chances: readonly number[], worths: readonly number[], bonus = 0): number =>
  chances.reduce((sum, p, n) => sum + p * (worths[Math.min(worths.length - 1, n + bonus)] ?? 0), 0)

function spellWorth(spell: Spell, stand: Stand, guard: Guard, less: number, turns: number, threat?: Threat): number {
  const against = spell.against[guard.stance.id]
  return against ? average(successesOf(spell, against, stand, guard, less), spellWorths(spell, against, guard, turns, threat)) : 0
}

/** How a fight is going, for whoever thinks of bringing somebody else to it. */
export interface Field {
  threats: readonly Threat[]
  /** Wounds that the enemies do in a turn, and how many share them. */
  theirs: number
  us: number
  /** What has already been worked out of each power that summons. */
  calls: Map<Summoning, Map<number, Call>>
}

/** The creatures that a power brings with some successes: the attribute points of each, and the blood that it takes after the roll. */
export interface Call {
  points: number[]
  blood: number
  worth: number
}

const NOBODY: Call = { points: [], blood: 0, worth: 0 }

/** The best way of using some successes of a power that summons, with this much blood left. */
export function callOf(summoning: Summoning, who: Fighter, successes: number, blood: number, look: Pick<Outlook, 'turns' | 'price'> & { field: Field }): Call {
  if (successes < 1) return NOBODY
  const { summon, creatures } = summoning
  const here = summon.most === undefined ? 0 : who.summons.filter((f) => isUp(f) && creatures.includes(f.sheet)).length
  const { calls } = look.field
  let known = calls.get(summoning)
  if (!known) calls.set(summoning, known = new Map())
  const key = successes + 64 * (blood + 128 * here)
  let found = known.get(key)
  if (!found) known.set(key, found = bestCall(summoning, successes, blood, (summon.most ?? Infinity) - here, look))
  return found
}

function bestCall(
  { summon, boost, blood: cost, creatures }: Summoning, successes: number, blood: number, room: number, { field, turns, price }: Pick<Outlook, 'turns' | 'price'> & { field: Field },
): Call {
  const each = Math.min(creatures.length - 1, (summon.points ?? 0) * successes)
  const { theirs, us } = field
  // They act from the next turn on.
  const ahead = Math.min(turns - 1, summon.lasts?.[successes - 1] ?? Infinity)
  const worthOf = (points: number, count: number): number => {
    const { index, track } = creatures[points]!
    const aimed = theirs / (us + count)
    const up = Math.min(ahead, track.length / Math.max(0.01, aimed))
    return up * (field.threats[index]!.whole + WORTH.decoy * aimed)
  }
  let best = NOBODY
  for (let used = 1; used <= (summon.perSuccess ? successes : 1); used++) {
    const count = Math.min(room, summon.perSuccess ? used * summon.perSuccess : 1)
    const paid = summon.paidEach ? used * cost : 0
    if (count < 1 || paid > blood) break
    // As many as there is blood for, each as strong as it can be made that way.
    for (let times = 0; times === 0 || creatures[times * boost]; times++) {
      const dear = times * (summon.boost?.blood ?? 0)
      const boosted = times === 0 ? 0 : Math.min(count, Math.floor((blood - paid) / dear))
      if (times > 0 && boosted === 0) break
      const spent = paid + boosted * dear
      const worth = (count - boosted) * worthOf(each, count) + (boosted > 0 ? boosted * worthOf(times * boost, count) : 0) - spent * price
      if (worth > best.worth) best = { points: Array.from({ length: count }, (_, i) => (i < boosted ? times * boost : each)), blood: spent, worth }
      if (boost === 0) break
    }
  }
  return best
}

/** The roll to command what has come, harder the more successes brought it. */
export const commandOf = ({ dice, raisedBy, bodily, difficulty }: NonNullable<Summoning['control']>, successes: number, stand: Stand, less: number) =>
  ({ dice: rollDice({ dice, raisedBy, bodily }, stand, less), difficulty: Math.min(10, difficulty + successes) })

/** What each number of successes of a power that summons is worth. */
export function callWorths(summoning: Summoning, look: Outlook & { field: Field }, stand: Stand, less: number, blood: number, most: number): number[] {
  const left = summoning.summon.paidEach ? blood : blood - summoning.blood
  return Array.from({ length: most + 1 }, (_, n) => {
    const { worth } = callOf(summoning, look.who, n, left, look)
    if (n === 0 || worth === 0 || !summoning.control) return worth
    const { dice, difficulty } = commandOf(summoning.control, n, stand, less)
    return worth * netChances(dice, difficulty).slice(summoning.control.needs).reduce((sum, p) => sum + p, 0)
  })
}

/** The use of a main action: an attack, the turn it takes to reload one, or a power. */
export interface Main {
  attack?: Attack
  reloads?: boolean
  spell?: Spell
  summoning?: Summoning
  worth: number
}

/** What is taken into account to choose the main actions of a turn. */
interface Outlook {
  who: Fighter
  guard: Guard
  threat?: Threat
  /** Turns left to the fight, counting this one. */
  turns: number
  /** What a point of blood is worth. */
  price: number
  /** Missing when nobody would be summoned. */
  field?: Field
}

/** The best use of one main action, with these dice less. `last`: no better one is left this turn, so it may go to reloading. */
export function bestMain(look: Outlook, stand: Stand, less: number, blood: number, last: boolean, used = 0): Main {
  const { who, guard, threat, turns, price, field } = look
  let best: Main = { worth: 0 }
  for (const attack of stand.stance.attacks) {
    if (attack.blood > blood || (attack.claws && !stand.claws) || (attack.cost && !canPay(who.vitals, attack.cost))) continue
    const loaded = who.unloaded[attack.slot] === 0 && !(used & (1 << attack.slot))
    const ready = loaded && who.readyAt[attack.slot]! <= who.turns
    if (!ready && (!last || loaded)) continue
    const alone = attackWorth(attack, stand, guard, ready ? less : 0) - attack.blood * price
    const worth = ready ? alone : alone / (1 + attack.reload)
    if (worth > best.worth) best = { attack, reloads: !ready, worth }
  }
  for (const spell of stand.stance.spells) {
    if (spell.blood > blood || (spell.cost && !canPay(who.vitals, spell.cost))) continue
    const worth = spellWorth(spell, stand, guard, less, turns, threat) - spell.blood * price
    if (worth > best.worth) best = { spell, worth }
  }
  for (const summoning of field && turns > 1 ? stand.stance.summonings : []) {
    if (summoning.blood > blood || (summoning.cost && !canPay(who.vitals, summoning.cost))) continue
    const chances = summoning.dice === undefined ? [0, 1] : netChances(rollDice(summoning, stand, less), summoning.difficulty)
    const worths = callWorths(summoning, { ...look, field: field! }, stand, less, blood, chances.length - 1)
    const worth = average(chances, worths) - (summoning.summon.paidEach ? 0 : summoning.blood * price)
    if (worth > best.worth) best = { summoning, worth }
  }
  return best
}

/** What the main actions of a turn are worth together, less the blood they take. `first`: the usual one is still there. */
function mainsWorth(look: Outlook, stand: Stand, blood: number, first = true): number {
  const { extras } = look.who.sheet
  let sum = 0
  let left = blood
  let used = 0
  for (let i = first ? 0 : 1; i <= extras.length; i++) {
    const cost = i === 0 ? 0 : 1
    if (left < cost) break
    const main = bestMain(look, stand, i === 0 ? 0 : extras[i - 1]!, left - cost, i === extras.length || left - cost < 1, used)
    const gain = main.worth - cost * look.price
    if (i > 0 && gain <= 0) break
    sum += gain
    left -= cost + (main.attack && !main.reloads ? main.attack.blood : (main.spell ?? main.summoning)?.blood ?? 0)
    // What has to be reloaded is used once.
    if (main.attack && (main.reloads || main.attack.reload > 0)) used |= 1 << main.attack.slot
  }
  return sum
}

/** What somebody unhurt does in a turn to each of these enemies, on average, in the best of their forms. */
export function threatOf(who: Fighter, enemies: readonly Fighter[], threats?: readonly Threat[]): Threat {
  const blood = Math.min(who.sheet.perTurn, 99)
  const worth = (lostDice: number, lostPhysical: number) => {
    let most = 0
    for (const stance of who.sheet.stances) {
      if (stance !== who.stance && !stance.change) continue
      const stand = { ...standOf(who), stance, claws: who.sheet.claws !== undefined, lostDice, lostPhysical }
      const sum = enemies.reduce((total, enemy) => total + mainsWorth({
        who, guard: guardOf(enemy), turns: threats ? 2 : 0, threat: threats?.[enemy.sheet.index], price: 0.1,
      }, stand, blood), 0)
      most = Math.max(most, sum / Math.max(1, enemies.length))
    }
    return most
  }
  const whole = worth(0, 0)
  const less = (of: (n: number) => number) => Array.from({ length: MOST_LOST + 1 }, (_, n) => (n === 0 ? 0 : Math.max(0, whole - of(n))))
  return { whole, dice: less((n) => worth(n, 0)), physicalDice: less((n) => worth(0, n)) }
}

/** What to do with a turn before its main actions, and what to keep for after them. */
export interface Plan {
  /** Points of blood for each attribute. */
  raise: number[]
  heal: Wound[]
  /** Takes the claws out. */
  claws: boolean
  /** Changes into this form, with Rabia or a roll if it is a garou. */
  stance?: Stance
  rage?: boolean
  potencia: boolean
  /** Blood kept for absorbing until the next turn. */
  kept: number
  turns: number
  price: number
  field?: Field
}

export const noPlan = (): Plan => ({ raise: attributes().map(() => 0), heal: [], claws: false, potencia: false, kept: 0, turns: 1, price: WORTH.blood })

interface Change {
  plan: Pick<Plan, 'claws' | 'stance' | 'rage'>
  cost: number
  /** What it costs apart from blood, in wounds. */
  toll: number
  /** The actions it takes. */
  additional: boolean
  main: boolean
  chance: number
}

const STAY: Change = { plan: { claws: false }, cost: 0, toll: 0, additional: false, main: false, chance: 1 }

/** The ways of changing what somebody can do: the claws and the other forms. */
function changesOf(who: Fighter, blood: number): Change[] {
  const { sheet, stance, vitals } = who
  const changes: Change[] = [STAY]
  if (sheet.claws !== undefined && !who.clawsOut && sheet.claws <= blood && stance.attacks.some((a) => a.claws)) {
    changes.push({ ...STAY, plan: { claws: true }, cost: sheet.claws, additional: true })
  }
  for (const other of sheet.stances) {
    if (other === stance || !other.change) continue
    const { additional, cost } = other.change
    if (sheet.kind === 'garou') {
      const shift = shiftOf(stance.key, other.key, sheet.breed)
      if (!shift || (!shift.free && lostTheWolf(vitals))) continue
      const rage = !shift.free && (vitals.rage ?? 0) > 0
      const chance = shift.free || rage ? 1 : netChances(shiftDice(who), shift.difficulty).slice(shift.successes).reduce((sum, p) => sum + p, 0)
      changes.push({ plan: { claws: false, stance: other, rage }, cost: 0, toll: rage ? WORTH.rage : 0, additional, main: false, chance })
    } else if ((cost?.blood ?? 0) <= blood && canPay(vitals, cost)) {
      const toll = (cost?.resolucion ?? 0) * WORTH.resolucion
      changes.push({ plan: { claws: false, stance: other }, cost: cost?.blood ?? 0, toll, additional, main: !additional, chance: 1 })
    }
  }
  return changes
}

const SHIFTING = ['Resistencia', 'Impulso Primario']

export const shiftDice = (who: Fighter): number =>
  Math.max(0, SHIFTING.reduce((sum, t) => sum + (who.stance.traits[t] ?? 0), 0) + penaltyOf(who) - who.lostDice - who.lostPhysical)

/**
 * What to do this turn besides attacking. Every point of blood goes where it is expected to be worth the most wounds, done or
 * avoided, over what is left of the fight, until nothing is worth a point of blood. A raised attribute, the claws or a form count in
 * every turn to come, so they depend on how each one fights and on who they face: Fuerza is worth nothing to whoever does not strike.
 */
export function planOf(who: Fighter, victim: Fighter, { fighters, threats }: Table): Plan {
  const budget = spendable(who)
  const { sheet, vitals } = who

  const attackers: Fighter[] = []
  let mine = 0
  let theirs = 0
  let myHealth = 0
  let theirHealth = 0
  let us = 0
  for (const f of fighters) {
    if (!isUp(f)) continue
    const { whole } = threats[f.sheet.index]!
    if (areEnemies(who, f)) {
      attackers.push(f)
      theirs += whole
      theirHealth += boxesLeft(f)
    } else {
      us++
      mine += whole
      myHealth += boxesLeft(f)
    }
  }
  const turns = Math.min(WORTH.horizon, Math.max(1, Math.min(theirHealth / (mine + 0.01), myHealth / (theirs + 0.01))))
  const price = WORTH.blood * Math.min(1, Math.max(0.25, (sheet.perTurn * turns) / Math.max(1, vitals.blood - 5)))
  const field: Field = { threats, theirs, us, calls: new Map() }
  const none: Plan = { ...noPlan(), turns, price, field }
  const changes = changesOf(who, budget)
  if (victim.condition.out || (budget <= 0 && changes.length === 1)) return none

  const look: Outlook = { who, guard: guardOf(victim), threat: threats[victim.sheet.index], turns, price, field }
  const later = turns - 1
  const usual = sheet.kind === 'cainita' ? Math.min(sheet.perTurn, Math.max(0, vitals.blood - 5) / turns + 1) : 0

  const known = new Map<number, number>()
  const once = (key: number, work: () => number): number => {
    let found = known.get(key)
    if (found === undefined) {
      found = work()
      known.set(key, found)
    }
    return found
  }
  /** Wounds that the enemies are expected to do to this one in a turn. They share them out among everybody who is up. */
  const suffered = (stance: Stance, raised: readonly number[], braced = false) =>
    once(stance.id + STANCES * (2 * codeOf(sheet.defends, raised, sheet.mostRaised) + Number(braced)), () => {
      const guard: Guard = { who, stance, raised, braced }
      return attackers.reduce((sum, f) => sum + (f.lostTurns > 1 ? 0 : struck(f, guard)), 0) / us
    })
  const nowSuffered = suffered(who.stance, who.raised)
  const endangered = Math.min(1, Math.max(0.15, (nowSuffered * turns) / Math.max(1, boxesLeft(who)))) * WORTH.health
  const bracing = sheet.sureSoak && who.stance.fortitude > 0 && !who.braced
    // Once a turn, however many attack.
    ? endangered * (nowSuffered - suffered(who.stance, who.raised, true)) * Math.min(1, us / attackers.length) : 0

  /** What a way of spending is worth in the end, less what it costs. */
  const worthOf = (plan: Plan, change: Change, spent: number): number => {
    const raised = who.raised.map((n, i) => n + plan.raise[i]!)
    let { wounds } = vitals
    for (const w of plan.heal) wounds = removeWound(wounds, w)
    const penalty = who.ignoring > 0 ? 0 : plan.heal.length > 0 ? conditionOf(sheet.kind, sheet.stats, { ...vitals, wounds }).penalty : who.condition.penalty
    const within = (stance: Stance): number => {
      const stand: Stand = {
        stance, raised, claws: who.clawsOut || plan.claws, penalty, lostDice: who.lostDice, lostPhysical: who.lostPhysical, potencia: plan.potencia,
      }
      // The many ways of spending blood that are compared have most of this in common.
      const fighting = standing(stand, sheet)
      const now = once(-1 - 2 * (budget - spent + 64 * (Number(plan.potencia) + 2 * (Number(change.main) + 2 * fighting))), () =>
        mainsWorth(look, stand, budget - spent, !change.main))
      const then = later > 0 ? later * once(-2 - 2 * fighting, () =>
        mainsWorth(look, { ...stand, potencia: false, lostDice: 0, lostPhysical: 0 }, usual)) : 0
      const avoided = stance !== who.stance || plan.raise.some((n) => n > 0) ? (nowSuffered - suffered(stance, raised)) * (1 + later) : 0
      return now + then + endangered * avoided
    }
    const inForm = change.plan.stance ? change.chance * within(change.plan.stance) + (change.chance < 1 ? (1 - change.chance) * within(who.stance) : 0) : within(who.stance)
    return inForm + endangered * plan.heal.length + (plan.kept > 0 ? bracing : 0) - spent * price - change.toll
  }

  let best = none
  let bestWorth = -Infinity
  for (const change of changes) {
    let plan: Plan = { ...none, ...change.plan }
    let spent = change.cost
    let worth = worthOf(plan, change, spent)
    while (spent < budget) {
      const from = plan
      let next: { plan: Plan; cost: number; worth: number } | undefined
      const consider = (tried: Plan, cost: number) => {
        const found = worthOf(tried, change, spent + cost)
        if (found > worth && (!next || (found - worth) / cost > (next.worth - worth) / next.cost)) next = { plan: tried, cost, worth: found }
      }
      // The claws or another form may take the action in which blood raises attributes and heals.
      if (!change.additional && sheet.kind === 'cainita') {
        if (raisedIn(sheet.raises, who.raised) + raisedIn(sheet.raises, from.raise) < sheet.mostRaised) {
          for (const place of sheet.raises) consider({ ...from, raise: from.raise.map((n, i) => n + Number(i === place)) }, 1)
        }
        let left = vitals.wounds
        for (const w of from.heal) left = removeWound(left, w)
        const heal = from.heal.includes('a') ? undefined : nextHealing(who, left, budget - spent)
        if (heal) consider({ ...from, heal: [...from.heal, heal] }, healingCost(sheet.kind, heal))
      }
      if (sheet.sureDamage && !from.potencia) consider({ ...from, potencia: true }, 1)
      if (bracing > 0 && from.kept === 0) consider({ ...from, kept: 1 }, 1)
      if (!next) break
      plan = next.plan
      spent += next.cost
      worth = next.worth
    }
    if (worth > bestWorth) {
      best = plan
      bestWorth = worth
    }
  }
  return best
}

/** One number for all that changes what somebody can do. */
const standing = ({ stance, raised, claws, penalty }: Pick<Stand, 'stance' | 'raised' | 'claws' | 'penalty'>, { raises, mostRaised }: Fighter['sheet']): number =>
  stance.id + STANCES * (Number(claws) + 2 * (-penalty + 16 * codeOf(raises, raised, mostRaised)))

/** Wounds that the usual turn of somebody does to one victim. The same fighters meet in the same state over and over. */
function struck(who: Fighter, guard: Guard): number {
  if (who.lostDice + who.lostPhysical + guard.who.lostDice + guard.who.lostPhysical + guard.who.gathered.size > 0) return turnAgainst(who, guard)
  const from = standing({ stance: who.stance, raised: who.raised, claws: who.clawsOut, penalty: penaltyOf(who) }, who.sheet)
  let against = who.sheet.struck.get(from)
  if (!against) who.sheet.struck.set(from, against = new Map())
  const { defends, mostRaised } = guard.who.sheet
  const key = guard.stance.id + STANCES * (boxesLeft(guard.who) + BOXES * (Number(guard.braced) + 2 * codeOf(defends, guard.raised, mostRaised)))
  let found = against.get(key)
  if (found === undefined) {
    found = turnAgainst(who, guard)
    against.set(key, found)
  }
  return found
}

/** Sure successes only absorb the first blow. */
function turnAgainst(who: Fighter, guard: Guard): number {
  const { extras, perTurn } = who.sheet
  const stand = standOf(who)
  let sum = 0
  for (let i = 0; i <= Math.min(extras.length, perTurn); i++) {
    const at = i === 1 ? { ...guard, braced: false } : guard
    let best = 0
    for (const attack of who.stance.attacks) {
      if (attack.claws && !who.clawsOut) continue
      best = Math.max(best, attackWorth(attack, stand, at, i === 0 ? 0 : extras[i - 1]!) / (1 + attack.reload))
    }
    for (const spell of who.stance.spells) best = Math.max(best, spellWorth(spell, stand, at, i === 0 ? 0 : extras[i - 1]!, 0))
    sum += best
    if (i === 1) guard = at
  }
  return sum
}

/** Whether absorbing with sure successes is worth a point of blood, once the damage is known. */
export function worthBracing(guard: Guard, damage: number, type: Wound, physical: boolean, penetration: number, difficulty: number): boolean {
  const most = mostOf(guard.who)
  const without = expectedAbsorbed(damage, soakDice(guard, type, physical, penetration), difficulty, most)
  return without - expectedAbsorbed(damage - guard.stance.fortitude, soakDice({ ...guard, braced: true }, type, physical, penetration), difficulty, most) > WORTH.blood
}

/** Resolución for a roll: how much to add to it beforehand, and what is good enough not to roll again, by how many points are left. */
export interface Spending {
  added: number
  enough: number[]
}

/** The best way of spending up to these points on a roll. Each one adds a success before it, or rolls again after it. */
export function spendingOn(chances: readonly number[], worths: (successes: number) => number, points: number): Spending {
  const known = Array.from({ length: chances.length + points }, (_, n) => worths(n))
  let best: Spending = { added: 0, enough: [] }
  let bestWorth = -Infinity
  for (let added = 0; added <= points; added++) {
    const expected = (enough: number) => chances.reduce((sum, p, n) => sum + p * Math.max(enough, known[n + added]!), 0)
    const enough = [-Infinity]
    for (let left = 1; left <= points - added; left++) enough.push(expected(enough[left - 1]!) - WORTH.resolucion)
    const worth = expected(enough[points - added]!) - added * WORTH.resolucion
    if (worth > bestWorth) {
      best = { added, enough }
      bestWorth = worth
    }
  }
  return best
}

/** What this many wounds would cost somebody, for whom falling is worse than any of them. */
export function harmOf(who: Fighter, wounds: number, type: Wound): number {
  const most = mostOf(who)
  return Math.min(most, wounds) + (wounds >= most && type !== 'c' ? WORTH.fall : 0)
}

/** The same of the successes gathered against them by a power that breaks them when there are enough. */
export const strainOf = (who: Fighter, gathered: number, breaksAt: number): number =>
  mostOf(who) * gatheredShare(gathered, breaksAt) + (gathered >= breaksAt ? WORTH.fall : 0)

/** Whether to spend Resolución on ignoring the wounds, which lasts for some turns. */
export function worthIgnoring(who: Fighter, victim: Fighter, { threats }: Table, plan: Plan): boolean {
  if (who.condition.penalty === 0 || who.ignoring > 0) return false
  const look: Outlook = { who, guard: guardOf(victim), threat: threats[victim.sheet.index], turns: plan.turns, price: plan.price, field: plan.field }
  const stand = standOf(who, plan.potencia)
  const gain = mainsWorth(look, { ...stand, penalty: 0 }, spendable(who)) - mainsWorth(look, stand, spendable(who))
  return gain * Math.min(IGNORED_TURNS, plan.turns) > WORTH.resolucion
}

/** Turns that somebody ignores the penalties of their wounds for a point of Resolución. */
export const IGNORED_TURNS = 3

