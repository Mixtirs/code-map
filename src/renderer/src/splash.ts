// The small loading window shown while the main window gets ready (see src/main/index.ts).
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource/ibm-plex-mono/latin-600.css'
import './splash.css'

// The main process says which theme to use and whether to animate (Settings > Motion).
const q = new URLSearchParams(location.search)
const root = document.documentElement
root.dataset.theme = q.get('theme') === 'light' ? 'light' : 'dark'
root.dataset.motion = q.get('motion') === 'full' ? 'full' : 'static'
