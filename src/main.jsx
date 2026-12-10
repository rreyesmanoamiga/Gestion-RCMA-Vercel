import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx' // ← alias consistente con el resto del proyecto
import './index.css'

// Borra la copia de datos que guardaba la versión anterior de la app
// (los datos ya siempre se leen del servidor).
if ('caches' in window) caches.delete('supabase-api-cache').catch(() => {})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)