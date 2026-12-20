// Seed Duel and versus-result UI live in their own chunks (a solo player never loads them).
// Keep these three lazy(): a static import would pull the chunks into the main bundle.
import { lazy } from 'react'
import { loadDuelUi, loadVersusResult } from '../../versusChunks'

// Seed Duel and versus-result UI live in their own chunks (a solo player never loads them).
export const DuelPanel = lazy(() => loadDuelUi().then((m) => ({ default: m.DuelPanel })))
export const DuelDeath = lazy(() => loadDuelUi().then((m) => ({ default: m.DuelDeath })))
export const VersusResult = lazy(() => loadVersusResult())
// How to play: read once or twice, so it stays out of the main bundle.
export const GuidePanel = lazy(() => import('./GuidePanel'))
// iOS Safari tip: renders nothing on every other device, so it stays out of the main bundle too.
export const InstallHint = lazy(() => import('../InstallHint'))
