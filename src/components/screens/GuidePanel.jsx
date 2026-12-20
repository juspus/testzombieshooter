// How to play: one tab per platform (PC, phone held sideways, phone upright): the goal, the
// essential controls, what Use does, the extra controls, then tips. Lazy chunk (lazyUi.js): the main bundle is tight.
import { useState } from 'react'
import { Panel, Tabs, SectionLabel } from '../ui'
import { getIsMobileScreen } from './shared'

// Text rule (owner, 2026-12-20): written for players with ADHD. Most important first, short
// chunks, verb-first lines of a few words, no paragraphs. Essentials before extras.

// The whole game in three lines, shown first on every tab.
const GOAL = ['Survive the waves.', 'Board up the windows.', 'Spend money to get stronger.']

const PC = [
  ['W A S D', 'Move'],
  ['Mouse', 'Look'],
  ['Click', 'Shoot'],
  ['R', 'Reload'],
  ['E', 'Use (hold)'],
]
const PC_MORE = [
  ['Wheel', 'Next gun'],
  ['Q', 'Knife'],
  ['G', 'Grenade (hold, let go)'],
  ['T', 'Skip break (hold)'],
  ['P', 'Pause'],
  ['V', 'Talk (co-op)'],
  ['1 - 5', 'Send zombies (Mail)'],
]

const TOUCH = [
  ['Stick', 'Move'],
  ['Drag', 'Look'],
  ['FIRE', 'Shoot'],
  ['Reload', 'Reload'],
  ['USE', 'Use (hold)'],
]
const TOUCH_UP = TOUCH.map((r) => (r[0] === 'Drag' ? ['Drag', 'Look (view or pad)'] : r))
const TOUCH_MORE = [
  ['Arrows', 'Next gun'],
  ['KNIFE', 'Knife'],
  ['GREN', 'Grenade (hold, let go)'],
  ['SKIP', 'Skip break (hold)'],
  ['Pause', 'Pause, settings'],
  ['MAIL', 'Send zombies (Mail)'],
]

// "Use" means one thing everywhere: hold it near something.
const USE = ['Window: add planks', 'Door, box, machine: buy', 'Chest: shop', 'Partner down: revive']

const TIPS = [
  'Hits and kills pay.',
  'Headshots and knife kills pay more.',
  'Keep your planks: wave bonus.',
  'Co-op: your money is yours.',
]

function defaultTab() {
  if (!getIsMobileScreen()) return 'pc'
  return window.innerHeight > window.innerWidth ? 'upright' : 'phone'
}

export default function GuidePanel({ action }) {
  const [tab, setTab] = useState(defaultTab)
  return (
    <Panel
      title="Guide"
      action={action}
      testid="guide-panel"
      tabs={<Tabs value={tab} onChange={setTab} tabs={[
        { id: 'pc', label: 'PC' },
        { id: 'phone', label: 'Phone' },
        { id: 'upright', label: 'Upright' },
      ]} />}
    >
      <div className="ui-stack">
        <List label="Goal" items={GOAL} />
        {tab === 'pc' && <>
          <Keys label="Controls" rows={PC} />
          <List label="Use does" items={USE} />
          <Keys label="More" rows={PC_MORE} />
        </>}
        {tab !== 'pc' && <>
          <Sketch upright={tab === 'upright'} />
          <Keys label="Controls" rows={tab === 'upright' ? TOUCH_UP : TOUCH} />
          <List label="Use does" items={USE} />
          <Keys label="More" rows={TOUCH_MORE} />
          <div className="ui-note">Left-handed: Settings.</div>
        </>}
        <List label="Tips" items={TIPS} />
      </div>
    </Panel>
  )
}

function Keys({ label, rows }) {
  return (
    <>
      <SectionLabel>{label}</SectionLabel>
      <dl className="guide-keys">
        {rows.map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}
      </dl>
    </>
  )
}

function List({ label, items }) {
  return (
    <>
      <SectionLabel>{label}</SectionLabel>
      <ul className="guide-list">{items.map((t) => <li key={t}>{t}</li>)}</ul>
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
