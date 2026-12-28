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

export function SectionArt({ kind }: { kind: 'news' | 'forum' | 'learning' }) {
  const hatch = useId()
  const shade = `url(#${hatch})`
  const accent = 'var(--glow, var(--accent))'
  return (
    <svg aria-hidden="true" className="section-art" viewBox="0 0 280 154" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <Hatching id={hatch}/>
      <ellipse cx="140" cy="78" rx="137" ry="43" transform="rotate(-14 140 78)" strokeWidth="1" strokeDasharray="1 5"/>
      <circle cx="7" cy="110" r="3" fill="#171717"/>
      <circle cx="253" cy="28" r="3" fill="#171717"/>
      <path d="M37 145 53 135H224L241 145Z" fill={shade} stroke="none"/>
      {kind === 'news' && <g transform="rotate(-6 140 80)">
        <path d="M83 47H55v69q0 12 13 12h15" fill="#121212"/>
        <path d="M61 54H75v61H61z" fill={shade} stroke="none"/>
        <path d="M68 128q10 0 10-12V22h139v94q0 12-12 12Z" fill="#141414"/>
        <path d="M91 38h65m-65 9h43" stroke={accent} strokeWidth="4"/>
        <path d="M91 58h113M91 114h46m11-42h56m-56 14h56m-56 14h56m-56 14h36" strokeWidth="1.2"/>
        <rect x="91" y="71" width="46" height="31" rx="3" fill={shade}/>
        <path d="M92 101 109 83l9 9 6-5 12 14Z" stroke={accent} fill="#201a17"/>
        <circle cx="124" cy="79" r="3" fill={accent} stroke="none"/>
        <path d="M229 31l11-3m-16-5 8-10m-18 1 1-10" stroke={accent} strokeWidth="2"/>
      </g>}
      {kind === 'forum' && <>
        <g transform="rotate(-8 106 64)">
          <path d="M57 18h96q12 0 12 12v52q0 12-12 12H94l-25 20V94H57q-12 0-12-12V30q0-12 12-12Z" fill="#121212"/>
          <path d="M50 52V32q0-9 10-9h29Z" stroke="none" fill={shade}/>
          <circle cx="76" cy="53" r="7" stroke={accent}/>
          <path d="M63 73c2-13 24-13 26 0m10-24h45m-45 12h26" stroke={accent} strokeWidth="2.5"/>
        </g>
        <g transform="rotate(7 179 89)">
          <path d="M139 55h79q12 0 12 12v38q0 12-12 12h-9v17l-23-17h-47q-12 0-12-12V67q0-12 12-12Z" fill="#19171c" stroke={accent} strokeWidth="2"/>
          <path d="M200 60h17q8 0 8 8v14Z" fill={shade} stroke="none"/>
          {[159,179,199].map(x => <circle key={x} cx={x} cy="86" r="4" fill={accent} stroke="none"/>)}
        </g>
      </>}
      {kind === 'learning' && <>
        <rect x="49" y="24" width="176" height="103" rx="9" fill="#101010"/>
        <g strokeWidth="1">
          <rect x="56" y="31" width="162" height="88" rx="3" fill="#191919" stroke="#707070"/>
          <path d="M56 43H218M85 43v76m91-76v76" stroke="#696969"/>
          {[63, 69, 75].map(x => <circle key={x} cx={x} cy="37" r="1.5" fill="#ccc" stroke="none"/>)}
          <path d="M108 37h15m5 0h8m5 0h15" stroke="#888" strokeWidth="2"/>
          <path d="M62 51h14m-14 7h17m-17 14h12m-12 7h15m-15 7h10" stroke="#999" strokeWidth="2"/>
          <rect x="59" y="62" width="23" height="6" rx="2" fill={accent} stroke="none"/>
          {[0, 1, 2, 3, 4, 5].map(i => (
            <g key={i} transform={`translate(${91 + i % 2 * 41} ${51 + Math.floor(i / 2) * 22})`}>
              <rect width="36" height="18" rx="2" fill="#0c0c0d" stroke={i === 1 ? accent : '#646464'} strokeWidth={i === 1 ? 2 : 1}/>
              <path d="M8 7h20M12 11h12" stroke="#ddd" strokeWidth="1.4"/>
            </g>
          ))}
          <rect x="181" y="50" width="32" height="22" rx="2" fill="#080808" stroke="#888"/>
          <path d="M186 60h22m-18 4h14M182 79h18m-18 6h26" stroke="#ddd"/>
          <path d="M183 108V98m5 10V92m5 16v-7" stroke={accent} strokeWidth="2"/>
        </g>
        <path d="M37 127h200l-10 10H47Z" fill="#161616"/>
        <path d="M119 127h36l-4 5h-28Z" fill={shade}/>
        <g transform="rotate(10 219 28)">
          <rect x="191" y="1" width="56" height="56" rx="15" fill="#141414" stroke="none"/>
          <image href="/icons/propresenter.svg" x="195" y="5" width="48" height="48"/>
        </g>
      </>}
    </svg>
  )
}

export function InboxArt() {
  const hatch = useId()
  return <svg aria-hidden="true" viewBox="0 0 220 124" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <Hatching id={hatch}/>
    <ellipse cx="110" cy="63" rx="108" ry="33" transform="rotate(-14 110 63)" strokeDasharray="1 5" strokeWidth="1"/>
    <circle cx="6" cy="89" r="3" fill="#171717"/>
    <path d="M37 118 53 108H169L185 118Z" fill={`url(#${hatch})`} stroke="none"/>
    <path d="M48 51 109 10 172 51v55H48Z" fill="#111"/>
    <rect x="65" y="21" width="90" height="74" rx="7" fill="#1e1e1e"/>
    <path d="M82 38h38m-38 10h56m-56 10h29" stroke="#aaa" strokeWidth="2"/>
    <path d="M48 51 110 86 172 51v47q0 8-8 8H56q-8 0-8-8Z" fill="#171717"/>
    <path d="M49 103 93 77m34 0 44 26"/>
    <path d="M54 62v30L79 77Z" fill={`url(#${hatch})`} stroke="none"/>
    <circle cx="164" cy="29" r="21" fill="#171717" stroke="var(--accent)" strokeWidth="2"/>
    <path d="m154 29 7 7 13-14" stroke="var(--accent)" strokeWidth="3"/>
  </svg>
}
