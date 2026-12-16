import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './styles.css'
import App from './App'
import { SesionProvider } from './lib/sesion'
import { ToastProvider } from './components/ui'
import { iniciarSincronia } from './lib/sincronia'

iniciarSincronia()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <SesionProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </SesionProvider>
    </HashRouter>
  </StrictMode>,
)
