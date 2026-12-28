import { useId } from 'react'

function Hatching({ id }: { id: string }) {
  return <defs>
    <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse">
      <path d="M0 6 6 0" stroke="#fff" strokeWidth=".7" opacity=".55"/>
    </pattern>
  </defs>
}

export function SubscriptionArt() {
  const hatch = useId()
  return (
    <svg aria-hidden="true" className="subscription-art" viewBox="0 0 400 158" fill="none" stroke="currentColor">
      <Hatching id={hatch}/>
      <ellipse cx="200" cy="75" rx="194" ry="43" transform="rotate(-10 200 75)" strokeDasharray="2 4"/>
      <circle cx="13" cy="103" r="3" fill="#141414"/>
      <circle cx="368" cy="22" r="3" fill="#141414"/>
      <path d="M22 157 39 146H360L378 157Z" fill={`url(#${hatch})`} stroke="none"/>
      {[
        { id: 'procontent', name: 'ProContent', transform: 'translate(91 84) rotate(-11) scale(.91)' },
        { id: 'cmg', name: '', transform: 'translate(309 84) rotate(11) scale(.91)' },
        { id: 'propresenter', name: 'ProPresenter', transform: 'translate(200 74)' },
      ].map(({id, name, transform}) => (
        <g key={id} transform={transform}>
          <rect x="-63" y="-71" width="126" height="142" rx="14" fill="#101010" strokeWidth="1.25"/>
          <path d="M-59 -24V-56Q-59 -67 -48 -67H-4Z" fill={`url(#${hatch})`} stroke="none"/>
          {name ? <>
            <image href={`/icons/${id}.svg`} x="-34" y="-44" width="68" height="68"/>
            <text x="0" y="46" textAnchor="middle" fill="white" stroke="none" fontSize="13" fontWeight="750">{name}</text>
          </> : <image href="/icons/cmg.svg" x="-54" y="-54" width="108" height="108"/>}
        </g>
      ))}
    </svg>
  )
}

export function RenewalArt() {
  const hatch = useId()
  return (
    <svg aria-hidden="true" className="renewal-art" viewBox="0 0 264 148" fill="none" stroke="currentColor" strokeLinejoin="round" strokeLinecap="round">
      <Hatching id={hatch}/>
      <ellipse cx="132" cy="76" rx="132" ry="35" transform="rotate(-18 132 76)" strokeDasharray="2 4"/>
      <circle cx="8" cy="105" r="3" fill="#151515"/>
      <circle cx="243" cy="29" r="3" fill="#151515"/>
      <path d="M32 143 50 131H216L233 143Z" fill={`url(#${hatch})`} stroke="none"/>
      <path d="M174 21Q188 16 191 30L215 120Q218 132 207 132H157Z" fill="#101010"/>
      <path d="M186 29 211 128H159Z" fill={`url(#${hatch})`} stroke="none"/>
      <g transform="translate(80 20) skewX(-19)">
        <rect width="109" height="112" rx="8" fill="#121212" strokeWidth="1.4"/>
        <path d="M0 23H109"/>
        {Array.from({ length: 10 }, (_, i) =>
          <rect key={i} x={14 + i % 4 * 23} y={36 + Math.floor(i / 4) * 24} width="11" height="11" rx="1"/>)}
      </g>
      {[94, 122, 150, 178].map(x => <path key={x} d={`M${x} 31c-13 0 -3 -28 6 -28q8 0 2 17`} strokeWidth="1.6"/>)}
      <circle cx="159" cy="104" r="32" fill="#141414" stroke="none"/>
      <g stroke="var(--accent)" strokeWidth="2">
        <circle cx="159" cy="104" r="27"/>
        <path d="M159 88V104H171"/>
      </g>
    </svg>
  )
}

export function FilmArt() {
  const hatch = useId()
  return (
    <svg aria-hidden="true" className="film-art" viewBox="0 0 234 154" fill="none" stroke="currentColor">
      <Hatching id={hatch}/>
      <path d="M15 151 30 142H182L199 151Z" fill={`url(#${hatch})`} stroke="none"/>
      <circle cx="111" cy="74" r="70" strokeDasharray="2 4"/>
      <circle cx="98" cy="5" r="3" fill="#151515"/>
      <g transform="translate(4 50) rotate(-4)">
        <rect width="220" height="74" rx="2" fill="#111"/>
        {[5, 66].map(y => <g key={y}>{Array.from({ length: 15 }, (_, i) =>
          <rect key={i} x={7 + i * 14.3} y={y} width="6" height="3" strokeWidth=".8"/>)}</g>)}
        {[8, 156].map(x => <rect key={x} x={x} y="14" width="56" height="45" rx="3" strokeOpacity=".6"/>)}
        <image href="/icons/cmg.svg" x="9" y="10" width="54" height="54"/>
        <image href="/icons/procontent.svg" x="168" y="21" width="32" height="32"/>
      </g>
      <g transform="translate(116 78) rotate(-47)">
        <path d="M-4 45V60H4V45" fill="#111"/>
        <rect x="-7" y="57" width="14" height="45" rx="5" fill="#111"/>
        <rect x="-5" y="59" width="10" height="41" rx="4" fill={`url(#${hatch})`} stroke="none"/>
        <circle r="47" fill="#121212" strokeWidth="1.5"/>
        <circle r="43"/>
      </g>
      <image href="/icons/storyloops.svg" x="87" y="49" width="58" height="58"/>
    </svg>
  )
}
