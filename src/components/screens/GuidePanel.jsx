// How to play: one tab per platform (PC, phone held sideways, phone upright), each with its
// controls, then the rules every platform shares. Lazy chunk (lazyUi.js): the main bundle is tight.
import { useState } from 'react'
import { Panel, Tabs, SectionLabel } from '../ui'
import { getIsMobileScreen } from './shared'
import './guide.css'

const PC = [
  ['W A S D', 'Move (arrow keys work too)'],
  ['Mouse', 'Look (click the game to lock the cursor)'],
  ['Left click', 'Shoot (hold for automatic guns)'],
  ['R', 'Reload'],
  ['Wheel', 'Switch gun'],
  ['Q', 'Knife / gun'],
  ['G', 'Hold to cook a grenade, release to throw'],
  ['E', 'Hold: board windows, buy, open doors, revive. Tap at the chest: supplies'],
  ['T', 'Hold between waves to skip the countdown'],
  ['P / Esc', 'Pause (Esc also frees the cursor)'],
  ['V', 'Push to talk (co-op voice)'],
  ['1 - 5', 'Send zombies (Zombie Mail)'],
]

const TOUCH = [
  ['Stick', 'Move: drag anywhere on the stick side'],
  ['Drag', 'Look: drag anywhere on the other side'],
  ['FIRE', 'Shoot (hold for automatic guns). Aim assist is on by default'],
  ['USE', 'Hold: board windows, buy, open doors, revive. Tap at the chest: supplies'],
  ['Reload', 'Reload (the round arrow)'],
  ['KNIFE / GUN', 'Swap to the knife and back'],
  ['GREN', 'Hold to cook a grenade, release to throw'],
  ['Arrows', 'Next gun (shows once you carry two)'],
  ['SKIP', 'Hold between waves to skip the countdown'],
  ['Pause', 'Top corner; settings are in there'],
  ['MAIL', 'Send zombies (Zombie Mail)'],
]

// Upright: the look drag works on the view and on the pad's free space.
const TOUCH_UPRIGHT = TOUCH.map((r) => (r[0] === 'Drag' ? ['Drag', 'Look: drag the view, or any free part of the pad'] : r))

const RULES = [
  ['Survive', 'Zombies come in waves through the windows. Each wave is bigger. Downed with no one to revive you ends the run.'],
  ['Board up', 'Hold USE / E at a window to nail up planks (two per window, they cost a little). Lose none in a wave for a bonus.'],
  ['Earn', 'Hits and kills pay money. Headshots and knife kills pay more.'],
  ['Spend', 'The supply chest (guns, ammo, grenades, bandages), the Mystery Box, perk machines and doors to new rooms.'],
  ['Between waves', 'A short break to restock. Skip it when you are ready.'],
  ['Co-op', 'Revive a downed partner by holding USE / E next to them. Money and ammo are your own.'],
]

function defaultTab() {
  if (!getIsMobileScreen()) return 'pc'
  return window.innerHeight > window.innerWidth ? 'upright' : 'phone'
}

export default function GuidePanel({ action }) {
  const [tab, setTab] = useState(defaultTab)
  return (
    <Panel
      title="How to play"
      action={action}
      testid="guide-panel"
      tabs={<Tabs value={tab} onChange={setTab} tabs={[
        { id: 'pc', label: 'PC' },
        { id: 'phone', label: 'Phone' },
        { id: 'upright', label: 'Upright' },
      ]} />}
    >
      <div className="ui-stack">
        {tab === 'pc' && <Keys rows={PC} />}
        {tab === 'phone' && <>
          <Sketch upright={false} />
          <div className="ui-note">Hold the phone sideways. Left-handed mode and button size are in Settings.</div>
          <Keys rows={TOUCH} />
        </>}
        {tab === 'upright' && <>
          <Sketch upright />
          <div className="ui-note">Hold the phone upright: the view is on top, the control pad below, like a handheld. The HP and ammo strip sits on the pad.</div>
          <Keys rows={TOUCH_UPRIGHT} />
        </>}
        <SectionLabel>The game</SectionLabel>
        <dl className="guide-rules">
          {RULES.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </div>
    </Panel>
  )
}

function Keys({ rows }) {
  return (
    <>
      <SectionLabel>Controls</SectionLabel>
      <dl className="guide-keys">
        {rows.map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}
      </dl>
    </>
  )
}

// A rough picture of the touch layout: where the stick and the buttons sit.
function Sketch({ upright }) {
  return (
    <div className={`guide-sketch${upright ? ' guide-sketch--upright' : ''}`} aria-hidden="true">
      <div className="guide-sketch__view">VIEW</div>
      <div className="guide-sketch__pad">
        <div className="guide-sketch__stick">MOVE</div>
        <div className="guide-sketch__btns">
          <span>GREN</span><span>KNIFE</span><span>R</span>
          <span>USE</span><span className="is-fire">FIRE</span>
        </div>
      </div>
    </div>
  )
}
