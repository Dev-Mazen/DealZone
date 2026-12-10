import { Package } from 'lucide-react'
import { SECTOR_ICONS } from '../../shared/sectorWording'

/** The icon a sector template names (wording.icon); a neutral package icon when it names none. */
export default function SectorIcon({ icon, ...props }) {
  const Icon = SECTOR_ICONS[String(icon || '').toLowerCase()] || Package
  return <Icon {...props} />
}
