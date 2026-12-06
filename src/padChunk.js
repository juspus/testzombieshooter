// The lazy chunk behind the upright-phone control pad: the pure geometry and the pad panel (which pulls in
// the status strip as a further chunk). Only usePadLayout imports it, and only on a touch screen.
export * from './padGeometry'
export { default as PadPanel } from './components/PadPanel'
