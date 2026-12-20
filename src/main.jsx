import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { preloadSupabase } from './supabase'
import { initErrorReporting } from './analytics'
import { installNoLoupe } from './noLoupe'

// Crash reports (opt-out and rate limits live in analytics.js); first, so errors while mounting count too.
initErrorReporting()

// iOS text magnifier guard (selectstart / touch defaults on gameplay surfaces); see noLoupe.js.
installNoLoupe()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
)

// Pull the Supabase SDK chunk in when idle, after first paint.
preloadSupabase()

// Ads (src/ads/index.js): its own lazy chunk that starts itself, and only in a build with VITE_ADSENSE_CLIENT.
// vite.config.js always defines that variable ('' when unset), so a build without it drops this line and
// never emits the chunk.
if (import.meta.env.VITE_ADSENSE_CLIENT) import('./ads').catch(() => {})
