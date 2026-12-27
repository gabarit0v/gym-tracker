import type { ReactNode, SVGProps } from 'react'

// Line icons drawn in currentColor, so they follow the theme
const icon = (children: ReactNode) =>
  function Icon({ size = 24, ...p }: SVGProps<SVGSVGElement> & { size?: number }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
        {children}
      </svg>
    )
  }

export const HomeIcon = icon(<path d="M4 10.8 12 4l8 6.8V19a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H5.5A1.5 1.5 0 0 1 4 19z" />)
export const UserIcon = icon(<><circle cx="12" cy="8.5" r="4" /><path d="M4.5 20c.8-3.7 3.8-5.5 7.5-5.5s6.7 1.8 7.5 5.5" /></>)
export const FeedIcon = icon(<><path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" /><path d="M7.5 9h4v4h-4zM14.5 9.5h2.5M14.5 12.5h2.5M7.5 16h9.5" /></>)
export const SearchIcon = icon(<><circle cx="11" cy="11" r="6" /><path d="m15.5 15.5 4.5 4.5" /></>)
export const HeartIcon = icon(<path d="M12 19.5S4 15 4 9.3A4.2 4.2 0 0 1 12 7.5a4.2 4.2 0 0 1 8 1.8c0 5.7-8 10.2-8 10.2z" />)
export const HeartFullIcon = icon(<path d="M12 19.5S4 15 4 9.3A4.2 4.2 0 0 1 12 7.5a4.2 4.2 0 0 1 8 1.8c0 5.7-8 10.2-8 10.2z" fill="currentColor" />)
export const CommentIcon = icon(<path d="M5.5 5h13A1.5 1.5 0 0 1 20 6.5v8a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 4v-4h-1A1.5 1.5 0 0 1 4 14.5v-8A1.5 1.5 0 0 1 5.5 5z" />)
export const LockIcon = icon(<path d="M6.5 11h11v8.5h-11zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />)
export const CameraIcon = icon(<><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.5-2.5h5L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" /><circle cx="12" cy="13" r="3.5" /></>)
export const AddUserIcon = icon(<><circle cx="10" cy="8.5" r="4" /><path d="M3 20c.7-3.7 3.3-5.5 7-5.5 2 0 3.7.5 5 1.6M18.5 13.5v6M15.5 16.5h6" /></>)
export const OfflineIcon = icon(<path d="M4 4l16 16M8.5 8.5A5.5 5.5 0 0 0 7 11a4 4 0 0 0 .5 8H16M11.5 6.6A5.5 5.5 0 0 1 17.3 11a4 4 0 0 1 2.5 6.3" />)
export const CloudIcon = icon(<path d="M7.5 19a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.5 0 4 4 0 0 1-.5 8z" />)
export const GiftIcon = icon(<path d="M4.5 11.5h15V19a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19zM3.5 7.5h17v4h-17zM12 7.5v13M12 7.5C9.5 7.5 7.5 6.8 7.5 5.2 7.5 4.2 8.2 3.5 9.2 3.5c1.8 0 2.8 2 2.8 4zM12 7.5c2.5 0 4.5-.7 4.5-2.3 0-1-.7-1.7-1.7-1.7-1.8 0-2.8 2-2.8 4z" />)
export const FlameIcon = icon(<path d="M12 3.5c.5 3.5 5.5 5.5 5.5 10.5a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-4.5.3 1.5 1 2.2 1.8 2.5-.3-3.5.2-6.5 1.7-8.5z" />)
export const DumbbellIcon = icon(<path d="M9 12h6M6.5 6.5v11M9 5v14M15 5v14M17.5 6.5v11M4 9.5v5M20 9.5v5" />)
export const ChartIcon = icon(<path d="M4 20h16M7 16v-4M12 16V5M17 16V9" />)
export const SparkIcon = icon(<path d="M11 4.5 12.8 10l5.7 2-5.7 2L11 19.5 9.2 14l-5.7-2 5.7-2zM18.5 3.5v4M16.5 5.5h4" />)
export const SlidersIcon = icon(<><path d="M4 8h9M17 8h3M4 16h3M11 16h9" /><circle cx="15" cy="8" r="2" /><circle cx="9" cy="16" r="2" /></>)
export const BackIcon = icon(<path d="M14.5 5.5 8 12l6.5 6.5" />)
export const NextIcon = icon(<path d="M9.5 5.5 16 12l-6.5 6.5" />)
export const UpIcon = icon(<path d="m6 14.5 6-6 6 6" />)
export const DownIcon = icon(<path d="m6 9.5 6 6 6-6" />)
export const CheckIcon = icon(<path d="m5 12.5 4.5 4.5L19 7.5" />)
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />)
export const MinusIcon = icon(<path d="M5 12h14" />)
export const CloseIcon = icon(<path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />)
export const MoreIcon = icon(<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" strokeWidth={3} />)
export const PlayIcon = icon(<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />)
export const TrophyIcon = icon(<path d="M8 4h8v5.5a4 4 0 0 1-8 0zM8 6H4.5c0 3 1.5 4.5 3.7 4.7M16 6h3.5c0 3-1.5 4.5-3.7 4.7M12 13.5V17M8.5 20h7M12 17c-1.5 0-2.5 1-2.5 3M12 17c1.5 0 2.5 1 2.5 3" />)
export const NoteIcon = icon(<path d="M5 5.5A1.5 1.5 0 0 1 6.5 4h11A1.5 1.5 0 0 1 19 5.5V15l-5 5H6.5A1.5 1.5 0 0 1 5 18.5zM19 15h-3.5a1.5 1.5 0 0 0-1.5 1.5V20M8.5 8.5h7M8.5 12h4" />)
export const EyeIcon = icon(<><path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6z" /><circle cx="12" cy="12" r="2.5" /></>)
export const EyeOffIcon = icon(<path d="M4 4l16 16M10 6.2A9 9 0 0 1 12 6c5.7 0 9 6 9 6a16 16 0 0 1-2.7 3.3M6.2 7.7A15.5 15.5 0 0 0 3 12s3.3 6 9 6a8.6 8.6 0 0 0 4-1M10.3 10.3a2.5 2.5 0 0 0 3.4 3.4" />)
export const SendIcon = icon(<path d="M12 19V5.5M6 11l6-6 6 6" strokeWidth={2.3} />)
export const PlateIcon = icon(<><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="2.5" /></>)
export const CalendarIcon = icon(<path d="M5 6.5h14v12A1.5 1.5 0 0 1 17.5 20h-11A1.5 1.5 0 0 1 5 18.5zM5 10.5h14M8.5 4v4M15.5 4v4" />)
export const OrderIcon = icon(<path d="M8 4.5v15M4.5 16 8 19.5l3.5-3.5M16 19.5v-15M12.5 8 16 4.5 19.5 8" />)
export const ReplaceIcon = icon(<path d="M19.5 11A7.5 7.5 0 0 0 5.8 7.8M4.5 13a7.5 7.5 0 0 0 13.7 3.2M5.5 3.8v4.4h4.4M18.5 20.2v-4.4h-4.4" />)
export const LinkIcon = icon(<path d="M10 14.5a3.8 3.8 0 0 0 5.4 0l3-3A3.8 3.8 0 0 0 13 6.1l-1 1M14 9.5a3.8 3.8 0 0 0-5.4 0l-3 3a3.8 3.8 0 0 0 5.4 5.4l1-1" />)
export const UnlinkIcon = icon(<path d="M16 13.9l2.4-2.4A3.8 3.8 0 0 0 13 6.1l-1.5 1.5M8 10.1l-2.4 2.4a3.8 3.8 0 0 0 5.4 5.4l1.5-1.5M4.5 4.5l15 15" />)
export const GripIcon = icon(<path d="M5 8h14M5 12h14M5 16h14" />)
export const TrashIcon = icon(<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.3 10.5v5.5M13.7 10.5v5.5" />)
export const ImportIcon = icon(<path d="M12 4v10.5M7.5 10.5 12 15l4.5-4.5M4.5 15.5v2A2.5 2.5 0 0 0 7 20h10a2.5 2.5 0 0 0 2.5-2.5v-2" />)
export const BoltIcon = icon(<path d="M13 3.5 5.5 13.5H11l-1 7 8-10.5h-5.5z" />)
