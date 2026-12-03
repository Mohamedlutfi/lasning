import { useEffect, useState } from 'react'

/** Vanlig layout eller handskläge (större knappar). Sparas lokalt per telefon. */
export type Layout = 'normal' | 'glove'

const KEY = 'lasning.layout'

function read(): Layout {
  try {
    return localStorage.getItem(KEY) === 'glove' ? 'glove' : 'normal'
  } catch {
    return 'normal'
  }
}

function apply(l: Layout) {
  document.documentElement.dataset.ui = l
}

/** Anropas en gång vid start så att rätt läge syns direkt. */
export function initLayout() {
  apply(read())
}

const listeners = new Set<(l: Layout) => void>()

export function setLayout(l: Layout) {
  try {
    localStorage.setItem(KEY, l)
  } catch {
    /* ingen lagring */
  }
  apply(l)
  listeners.forEach((fn) => fn(l))
}

export function useLayout(): [Layout, (l: Layout) => void] {
  const [l, setL] = useState<Layout>(read)
  useEffect(() => {
    listeners.add(setL)
    return () => void listeners.delete(setL)
  }, [])
  return [l, setLayout]
}
