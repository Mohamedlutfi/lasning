import type { ReactNode } from 'react'

function Svg({ children, size = 28 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="square" strokeLinejoin="miter" aria-hidden>
      {children}
    </svg>
  )
}
type P = { size?: number }

export const MicIcon = (p: P) => (
  <Svg {...p}>
    <rect x="9" y="2.5" width="6" height="12" rx="3" />
    <path d="M5 11.5a7 7 0 0 0 14 0M12 18.5V22" />
  </Svg>
)
export const KeyboardIcon = (p: P) => (
  <Svg {...p}>
    <rect x="2.5" y="5.5" width="19" height="13" />
    <path d="M6 9.5h.01M10 9.5h.01M14 9.5h.01M18 9.5h.01M6.5 14.5h11" />
  </Svg>
)
export const CameraIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3 8h4l2-3h6l2 3h4v12H3z" />
    <circle cx="12" cy="13.5" r="3.5" />
  </Svg>
)
export const PauseIcon = (p: P) => (
  <Svg {...p}>
    <path d="M8 4v16M16 4v16" strokeWidth={4.5} />
  </Svg>
)
export const PlayIcon = (p: P) => (
  <Svg {...p}>
    <path d="M6 3.5v17l14-8.5z" fill="currentColor" />
  </Svg>
)
export const BackIcon = (p: P) => (
  <Svg {...p}>
    <path d="M15 4 7 12l8 8" />
  </Svg>
)
export const TrashIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4 7h16M9 7V3.5h6V7M6 7l1 14h10l1-14M10 11v6M14 11v6" />
  </Svg>
)
export const TorchIcon = (p: P) => (
  <Svg {...p}>
    <path d="M7 3h10l-2 7v11h-6V10zM8 7h8" />
  </Svg>
)
export const ListIcon = (p: P) => (
  <Svg {...p}>
    <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
  </Svg>
)
export const CopyIcon = (p: P) => (
  <Svg {...p}>
    <rect x="8" y="8" width="13" height="13" />
    <path d="M16 8V3H3v13h5" />
  </Svg>
)
export const CheckIcon = (p: P) => (
  <Svg {...p}>
    <path d="m4 12.5 5 5L20 6.5" strokeWidth={3.4} />
  </Svg>
)
export const ArrowIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4 12h16M13 5l7 7-7 7" strokeWidth={3.2} />
  </Svg>
)
export const ScanIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16" />
  </Svg>
)
export const PaperIcon = (p: P) => (
  <Svg {...p}>
    <path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7" />
  </Svg>
)
export const CompareIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4" />
  </Svg>
)
export const CloseIcon = (p: P) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6 6 18" strokeWidth={3} />
  </Svg>
)
export const TableIcon = (p: P) => (
  <Svg {...p}>
    <path d="M3.5 5h17v14h-17zM3.5 10h17M3.5 15h17M9 5v14M15 5v14" />
  </Svg>
)
export const ShareIcon = (p: P) => (
  <Svg {...p}>
    <path d="M12 3v12M7 8l5-5 5 5M5 13v8h14v-8" />
  </Svg>
)
export const PrintIcon = (p: P) => (
  <Svg {...p}>
    <path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z" />
  </Svg>
)
export const LockIcon = (p: P) => (
  <Svg {...p}>
    <rect x="5" y="11" width="14" height="10" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </Svg>
)
export const BoltIcon = (p: P) => (
  <Svg {...p}>
    <path d="M13 2 5 13h6l-1 9 8-12h-6z" />
  </Svg>
)
