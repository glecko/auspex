import { membersOf, npcStats, playerStats } from '../../core/creatures'
import type { Fight, Id } from '../../core/model'
import { NATURAL, characterState, formsOf, ownedPowers, startingForm } from '../../../wod_system/src/creatures'
import { estimateFight, hardnessOf, type Fighter } from '../../../wod_system/src/estimate'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { StartingForm, VisibilityChoice } from './Combat'
import { AddByName, Stepper, TextField } from './Fields'
import { Icon } from './Icon'
import { NpcPicker, kindOf } from './People'

type Enemy = Fight['enemies'][number]

const same = (a: Enemy, b: Enemy) =>
  a.npc === b.npc && (a.visibility ?? 3) === (b.visibility ?? 3) && !!a.reinforcement === !!b.reinforcement && a.form === b.form

/** Six wolves are one line with a ×6, not six lines. */
function packsOf(enemies: Enemy[]): { enemy: Enemy; n: number }[] {
  const packs: { enemy: Enemy; n: number }[] = []
  for (const enemy of enemies) {
    const pack = packs.find((p) => same(p.enemy, enemy))
    if (pack) pack.n++
    else packs.push({ enemy, n: 1 })
  }
  return packs
}

/** Fights prepared beforehand: which ones there are and who is in the chosen one. */
export function FightScreen() {
  const { state, fight: id, openFight, create, dispatch, remove } = useApp()
  const { fights } = state.campaign
  const fight = fights[id]
  return (
    <section className="pane"><div className="fights">
      <nav aria-label={es.screens.fights}>
        <ul>
          {Object.values(fights).map(({ id, title, enemies }) => (
            <li key={id}>
              <button data-mark aria-current={id === fight?.id} onClick={() => openFight(id)}>
                <b>{title}</b>
                <small>{es.plan.enemies(enemies.length)}</small>
              </button>
            </li>
          ))}
        </ul>
        <AddByName label={es.plan.newFight} onCreate={(title) => openFight(create.fight(title))} />
      </nav>
      {fight ? (
        <div className="fight-plan" key={fight.id}>
          <TextField
            heading required label={es.plan.title} value={fight.title}
            onChange={(title) => dispatch({ type: 'fight/change', fight: fight.id, patch: { title }, typing: true })}
          />
          <Roster fight={fight} />
          <Hardness fight={fight} />
          <button className="quiet remove" data-mark onClick={() => remove('fight', fight.id, fight.title)}>
            <Icon name="trash" />
            {es.plan.removeFight}
          </button>
        </div>
      ) : <p className="hint">{es.plan.chooseFight}</p>}
    </div></section>
  )
}

/** Roughly how hard it will be: what each side does in a turn, against what the other can take. */
function Hardness({ fight }: { fight: Fight }) {
  const { state } = useApp()
  const { players, npcs } = state.campaign
  const ours = players.map((player): Fighter => ({ stats: playerStats(player, state.live.settings) }))
  const can = (enemy: Enemy) => {
    const npc = npcs[enemy.npc]
    return npc !== undefined && ownedPowers(npcStats(npc)).some((p) => p.damage)
  }
  const estimate = (enemies: Enemy[]) => estimateFight(ours, enemies.filter(can).map(({ npc: id, form }): Fighter => {
    const npc = npcs[id]!
    const stats = npcStats(npc)
    return characterState(npc.kind, stats, npc.forms, undefined, startingForm(formsOf(stats, npc.forms), form))
  }))
  const atFirst = fight.enemies.filter((e) => !e.reinforcement)
  const all = [{ label: es.plan.hardness, found: estimate(atFirst) }, ...(atFirst.length < fight.enemies.length ? [{ label: es.plan.withReinforcements, found: estimate(fight.enemies) }] : [])]
  const unknown = [...new Set(fight.enemies.filter((e) => !can(e)).flatMap((e) => npcs[e.npc]?.name ?? []))]
  if (ours.length === 0 || fight.enemies.length === 0) return null
  return (
    <section className="hardness">
      {all.map(({ label, found }) => found && (
        <div key={label} data-hardness={hardnessOf(found)}>
          <p>{label}: <b>{es.plan.hard[hardnessOf(found)]}</b></p>
          <p>{es.plan.side(es.plan.players, found.ours)}</p>
          <p>{es.plan.side(es.plan.adversaries, found.theirs)}</p>
        </div>
      ))}
      {unknown.length > 0 && <p className="hint">{es.plan.withoutAttacks(unknown)}</p>}
    </section>
  )
}

function Roster({ fight }: { fight: Fight }) {
  const { state, dispatch, look, thumbUrl } = useApp()
  const { npcs } = state.campaign
  const change = (enemies: Enemy[]) => dispatch({ type: 'fight/change', fight: fight.id, patch: { enemies } })
  if (fight.enemies.length === 0) return <p className="hint">{es.plan.noEnemies}</p>
  return (
    <ul className="roster">
      {packsOf(fight.enemies).map(({ enemy, n }, i) => {
        const npc = npcs[enemy.npc]
        const name = npc?.name ?? es.missing
        const others = fight.enemies.filter((e) => !same(e, enemy))
        const at = fight.enemies.findIndex((e) => same(e, enemy))
        /** The whole pack changes together and stays in its place. */
        const become = (to: Enemy, count = n) => change(others.toSpliced(fight.enemies.slice(0, at).filter((e) => !same(e, enemy)).length, 0, ...Array<Enemy>(count).fill(to)))
        const forms = npc ? formsOf(npcStats(npc), npc.forms) : []
        const usual = forms.find((f) => f.key === startingForm(forms))?.name ?? NATURAL
        return (
          <li key={i} data-away={enemy.visibility === 1}>
            <button className="roster-npc" data-mark disabled={!npc} onClick={() => look({ type: 'npc', id: enemy.npc })}>
              <span className="face">{npc?.portrait && <img src={thumbUrl(npc.portrait)} alt="" />}</span>
              <span>
                <b>{name}</b>
                {npc && <small>{kindOf(npc)}</small>}
              </span>
            </button>
            <Stepper label={es.edit.howMany(name)} value={n} min={1} max={30} onChange={(to) => become(enemy, to ?? 1)} />
            <button className="toggle" aria-pressed={!!enemy.reinforcement} title={es.edit.reinforcementHint} onClick={() => become({ ...enemy, reinforcement: enemy.reinforcement ? undefined : true })}>
              {es.combat.reinforcement}
            </button>
            <StartingForm forms={forms} value={enemy.form ?? usual} name={name} onChange={(form) => become({ ...enemy, form: form === usual ? undefined : form })} />
            <VisibilityChoice value={enemy.visibility ?? 3} onChange={(visibility) => become({ ...enemy, visibility: visibility === 3 ? undefined : visibility })} />
            <button className="tool" title={es.edit.take(name)} aria-label={es.edit.take(name)} onClick={() => change(others)}>
              <Icon name="close" />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** Beside the roster: everybody who could join it. */
export function FightRecruit() {
  const { state, dispatch, fight: id } = useApp()
  const { fights, npcs } = state.campaign
  const fight = fights[id]
  if (!fight) return null
  const add = (npc: Id) => dispatch({ type: 'fight/change', fight: fight.id, patch: { enemies: [...fight.enemies, ...membersOf(npcs, npc).map((member) => ({ npc: member }))] } })
  return <NpcPicker key={fight.id} title={es.plan.addEnemy} count={(npc) => fight.enemies.filter((e) => membersOf(npcs, npc).includes(e.npc)).length} onAdd={add} />
}
