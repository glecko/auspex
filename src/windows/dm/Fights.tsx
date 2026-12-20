import { fightStats } from '../../core/creatures'
import type { Called, Fight, Id } from '../../core/model'
import { sameCall } from '../../core/summons'
import { NATURAL, formsOf, startingForm } from '../../../wod_system/src/creatures'
import { es } from '../../ui/strings'
import { useApp } from './app'
import { StartingForm, VisibilityChoice } from './Combat'
import { AddByName, Stepper, TextField } from './Fields'
import { Icon } from './Icon'
import { NpcPicker, kindOf, summonOffers } from './People'
import { FightSimulation } from './Simulation'

type Enemy = Fight['enemies'][number]

const same = (a: Enemy, b: Enemy) =>
  a.npc === b.npc && !!a.ally === !!b.ally && (a.visibility ?? 3) === (b.visibility ?? 3) && !!a.reinforcement === !!b.reinforcement && a.form === b.form && sameCall(a, b)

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

/** How many there are on each side. Allies are only mentioned if there are any. */
function sidesOf(enemies: Enemy[]): string {
  const allies = enemies.filter((e) => e.ally).length
  return [es.plan.enemies(enemies.length - allies), ...(allies > 0 ? [es.plan.allies(allies)] : [])].join(' · ')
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
                <small>{sidesOf(enemies)}</small>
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
          <div className="fight-body">
            <Roster fight={fight} />
            <FightSimulation fight={fight} />
          </div>
          <button className="quiet remove" data-mark onClick={() => remove('fight', fight.id, fight.title)}>
            <Icon name="trash" />
            {es.plan.removeFight}
          </button>
        </div>
      ) : <p className="hint">{es.plan.chooseFight}</p>}
    </div></section>
  )
}

function Roster({ fight }: { fight: Fight }) {
  const { state, dispatch, look, thumbUrl } = useApp()
  const { npcs, players } = state.campaign
  const change = (enemies: Enemy[]) => dispatch({ type: 'fight/change', fight: fight.id, patch: { enemies } })
  if (fight.enemies.length === 0) return <p className="hint">{es.plan.noEnemies}</p>
  return (
    <ul className="roster">
      {packsOf(fight.enemies).map(({ enemy, n }, i) => {
        const npc = npcs[enemy.npc]
        const name = npc?.name ?? es.missing
        const summoner = enemy.by === undefined ? undefined : (players.find((p) => p.id === enemy.by) ?? npcs[enemy.by])
        const others = fight.enemies.filter((e) => !same(e, enemy))
        const at = fight.enemies.findIndex((e) => same(e, enemy))
        /** The whole pack changes together and stays in its place. */
        const become = (to: Enemy, count = n) => change(others.toSpliced(fight.enemies.slice(0, at).filter((e) => !same(e, enemy)).length, 0, ...Array<Enemy>(count).fill(to)))
        const forms = npc ? formsOf(fightStats(state.campaign, npc, enemy), npc.forms) : []
        const usual = forms.find((f) => f.key === startingForm(forms))?.name ?? NATURAL
        return (
          <li key={i} data-away={enemy.visibility === 1}>
            <button className="roster-npc" data-mark disabled={!npc} onClick={() => look({ type: 'npc', id: enemy.npc })}>
              <span className="face">{npc?.portrait && <img src={thumbUrl(npc.portrait)} alt="" />}</span>
              <span>
                <b>{name}</b>
                {npc && <small>{[summoner ? es.combat.summonedBy(summoner.name) : kindOf(npc), enemy.boost && es.combat.boosted(enemy.boost)].filter(Boolean).join(' · ')}</small>}
              </span>
            </button>
            <Stepper label={es.edit.howMany(name)} value={n} min={1} max={30} onChange={(to) => become(enemy, to ?? 1)} />
            <button
              className="toggle ally" data-mark aria-pressed={!!enemy.ally} title={es.plan.allyHint}
              onClick={() => become({ ...enemy, ally: enemy.ally ? undefined : true })}
            >
              {es.plan.ally}
            </button>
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
  const fight = state.campaign.fights[id]
  if (!fight) return null
  /** On the side of whoever summons them, and there from when they are. */
  const add = (npc: Id, { by, boost }: Called = {}) => {
    const summoner = fight.enemies.find((e) => e.npc === by)
    const ally = summoner ? summoner.ally : state.campaign.players.some((p) => p.id === by)
    const added = { npc, ...(ally && { ally }), ...(summoner?.reinforcement && { reinforcement: true }), ...(by !== undefined && { by }), ...(boost && { boost }) }
    dispatch({ type: 'fight/change', fight: fight.id, patch: { enemies: [...fight.enemies, added] } })
  }
  const participants = [...state.campaign.players.map((p) => p.id), ...fight.enemies.map((e) => e.npc)]
  return <NpcPicker key={fight.id} title={es.plan.addEnemy} first={summonOffers(state, participants)} taken={fight.enemies} onAdd={add} />
}
