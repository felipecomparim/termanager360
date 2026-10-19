import { createRoot } from 'react-dom/client'
import '@xterm/xterm/css/xterm.css'
import './styles.css'
import { App } from './App'
import { useStore } from './state/store'
import { readBuffer } from './lib/terminals'

if (window.api.debug) Object.assign(window, { __tm360: { store: useStore, readBuffer } })

createRoot(document.getElementById('root')!).render(<App />)
