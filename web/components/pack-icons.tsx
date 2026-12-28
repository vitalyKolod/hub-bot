import {
  Orbit, Shapes, Drama, Megaphone, Sunrise, Feather, Flower2, Blend,
  Mountain, TreePine, Snowflake, Wine, PartyPopper, Tags, Camera, Boxes, Clock, Flag, GalleryHorizontal, Palette, Repeat, Scissors, Captions, Clapperboard, Film, Folder, Image, Images,
  Layers3, LayoutGrid, PanelsTopLeft, Timer, Type, Video, WandSparkles,
} from 'lucide-react'
import { ProductLogo } from './subscription-card'

const categories: Record<string, typeof Film> = {
  'Motion Backgrounds': Video, 'Motion Titles': Captions, 'Still Backgrounds': Image,
  'Still Titles': Type, 'Pro Titles': PanelsTopLeft, 'Countdown Timers': Timer,
  'Pro Layers': Layers3, 'Slide Templates': GalleryHorizontal, Loops: Repeat, Countdown: Clock,
  'Stock Video': Film, 'Stock Photo': Camera, Banner: Flag, Photoshop: Images,
  'After Effects': WandSparkles, 'Premiere Pro': Scissors, 'Pro Theme': Palette, 'Pro Bundle': Boxes,
}

export function packProductIcon(id: string) {
  return <ProductLogo id={id} fallback={<Layers3 aria-hidden size={16}/>} />
}

export function packCategoryIcon(name: string) {
  const Icon = Object.hasOwn(categories, name) ? categories[name] : LayoutGrid
  return <Icon aria-hidden size={16}/>
}

export function packTopicIcon(name: string) {
  const Icon = /psd|photoshop/i.test(name) ? Images : /футаж/i.test(name) ? Clapperboard : Folder
  return <Icon aria-hidden size={16}/>
}

const themes: Record<string, typeof Film> = {
  'Природа': Mountain, 'Рождество': TreePine, 'Зима': Snowflake,
  'Причастие': Wine, 'Весёлые': PartyPopper, 'Абстракция': Blend,
  'Геометрия': Shapes, 'Драматичные': Drama, 'Космос': Orbit,
  'Объявления': Megaphone, 'Пасха': Sunrise, 'Спокойные': Feather,
  'Цветы': Flower2,
}

export function packThemeIcon(name: string) {
  if (name === 'Христианские символы') return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M10 2h4v5h6v4h-6v11h-4V11H4V7h6z"/>
    </svg>
  )
  const Icon = Object.hasOwn(themes, name) ? themes[name] : Tags
  return <Icon aria-hidden size={16}/>
}
