import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import ErrorBoundary from '@/components/ErrorBoundary.jsx'
import { reloadOnceForChunk } from '@/lib/lazyRetry.js'
window.addEventListener('vite:preloadError', (e) => { e.preventDefault(); reloadOnceForChunk(); })
import '@/index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <ErrorBoundary><App /></ErrorBoundary>
)
