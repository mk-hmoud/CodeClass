import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'

// After a deploy, a tab that was open before it asks for page files that no
// longer exist. Reload to get the new ones, but not over and over.
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('reloadedForUpdate'))
  if (Date.now() - last < 30_000) return
  sessionStorage.setItem('reloadedForUpdate', String(Date.now()))
  window.location.reload()
})

createRoot(document.getElementById("root")!).render(<App />);
