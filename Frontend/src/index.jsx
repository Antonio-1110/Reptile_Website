import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { Analytics } from '@vercel/analytics/react'
import { stripQuery } from './analytics.js'
import { initSentry, rootErrorOptions } from './sentry.js'
import App from './App.jsx'
import './i18n'
import { applyTheme, readStoredTheme } from './theme/theme.js'

// Before the first render, so pages are drawn in the visitor's saved look.
applyTheme(readStoredTheme())
initSentry()

const root = createRoot(document.getElementById('root'), rootErrorOptions())

root.render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
    <Analytics beforeSend={stripQuery} />
  </StrictMode>
)
