// FASTLIFE CODE identity + connection indicator, injected by the gateway.
// Shows a pill only when something is wrong: offline, engine restarting, or sign-in expired.
(() => {
  const NAME = 'FASTLIFE CODE'
  const fixTitle = () => {
    const t = document.title
    if (t && !t.includes(NAME)) document.title = t.replace(/^(DSH( Local Build)?|DeepSeek Harness)\b/, NAME) || NAME
  }
  const pill = document.createElement('div')
  pill.id = 'fastlife-status'; pill.setAttribute('role', 'status'); pill.setAttribute('aria-live', 'polite')
  pill.dataset.state = 'online'
  const show = (state, html) => { pill.dataset.state = state; pill.innerHTML = '<span class="dot"></span><span>' + html + '</span>' }
  async function check() {
    if (!navigator.onLine) return show('offline', 'Hors ligne : vérifiez votre connexion.')
    try {
      const r = await fetch('/__fastlife/session', { cache: 'no-store', credentials: 'same-origin' })
      if (r.status === 401) return show('expired', 'Session expirée. <a href="/__fastlife/login">Se reconnecter</a>')
      const s = await r.json()
      if (!s.engineReady) return show('starting', 'Le moteur redémarre…')
      show('online', '')
    } catch { show('offline', 'Serveur injoignable (veille Render possible). Nouvel essai…') }
  }
  const start = () => {
    document.body.appendChild(pill); fixTitle()
    const title = document.querySelector('title')
    if (title) new MutationObserver(fixTitle).observe(title, { childList: true, characterData: true, subtree: true })
    check(); setInterval(check, 20000)
    addEventListener('online', check); addEventListener('offline', check)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check() })
  }
  if (document.body) start(); else addEventListener('DOMContentLoaded', start)
})()
