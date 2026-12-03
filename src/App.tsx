import { useEffect, useState } from 'react'
import { Home } from './components/Home'
import { Session, type SessionTab } from './components/Session'
import { unlockAudio } from './lib/feedback'

type Route = { name: 'home' } | { name: 'receive'; data: string } | { name: 'session'; id: string; tab: SessionTab }

function parse(): Route {
  const m = location.hash.match(/^#\/l\/([\w-]+)\/(skanna|papper|jamfor|snabb)/)
  if (m) return { name: 'session', id: m[1], tab: m[2] as SessionTab }
  const recv = location.hash.match(/^#\/i\/([\w-]+)/)
  if (recv) return { name: 'receive', data: recv[1] }
  const legacy = location.hash.match(/^#\/skanna\/([\w-]+)/) // äldre länkar
  return legacy ? { name: 'session', id: legacy[1], tab: 'skanna' } : { name: 'home' }
}

export function App() {
  const [route, setRoute] = useState<Route>(parse)

  useEffect(() => {
    const on = () => setRoute(parse())
    window.addEventListener('hashchange', on)
    // iOS kräver en tryckning för att ljud ska få spelas senare.
    const unlock = () => unlockAudio()
    window.addEventListener('pointerdown', unlock, { passive: true })
    return () => {
      window.removeEventListener('hashchange', on)
      window.removeEventListener('pointerdown', unlock)
    }
  }, [])

  const openSession = (id: string) => (location.hash = `#/l/${id}/skanna`)
  const setTab = (id: string, tab: SessionTab) => (location.hash = `#/l/${id}/${tab}`)
  const goHome = () => (location.hash = '#/')

  return (
    route.name === 'session' ? (
      <Session key={route.id} sessionId={route.id} tab={route.tab} onTab={(t) => setTab(route.id, t)} onExit={goHome} />
    ) : (
      <Home key={route.name === 'receive' ? route.data.slice(0, 24) : 'home'} onOpen={openSession} linkData={route.name === 'receive' ? route.data : undefined} />
    )
  )
}
