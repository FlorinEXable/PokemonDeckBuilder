import type { Legality } from '../../shared/legality'

export const LEGALITY_LABELS: Record<Legality['status'], string> = {
  legal: 'Legal',
  'not-yet-legal': 'Not legal yet',
  'not-legal': 'Not legal',
}
