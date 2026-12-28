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

export type ArtKind = 'news' | 'forum' | 'learning' | 'payments' | 'requests' | 'cart' | 'packs' |
  'favorites' | 'recent' | 'search' | 'review' | 'events' | 'access'

export function SectionArt({ kind }: { kind: ArtKind }) {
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
      {kind === 'payments' && <>
        <g transform="rotate(10 169 77)">
          <path d="M124 13l8 5 8-5 8 5 8-5 8 5 8-5 8 5 8-5 8 5 8-5 8 5v105h-88Z" fill="#141414"/>
          <path d="M137 35h62m-62 11h29m15 0h18m-62 12h42m8 0h12" strokeWidth="2"/>
          <path d="M137 69h62" strokeDasharray="2 4"/>
          <path d="M173 82h26v29h-26z" fill={shade} stroke="none"/>
        </g>
        <g transform="rotate(-8 122 90)">
          <rect x="49" y="52" width="145" height="81" rx="12" fill="#111"/>
          <path d="M50 68h143v13H50z" fill={shade}/>
          <rect x="64" y="93" width="24" height="17" rx="4" stroke={accent} strokeWidth="2"/>
          <path d="M64 101h24m-12-8v17" stroke={accent}/>
          <path d="M65 120h22m8 0h22m8 0h22m8 0h22" strokeWidth="3"/>
          <circle cx="161" cy="100" r="8" stroke={accent}/><circle cx="171" cy="100" r="8" stroke={accent}/>
        </g>
      </>}
      {kind === 'requests' && <>
        <path d="M59 86 82 53h116l23 33v31q0 11-11 11H70q-11 0-11-11Z" fill="#111"/>
        <path d="M68 81 86 59h108l18 22Z" fill={shade} stroke="none"/>
        <path d="M59 86h46l10 15h50l10-15h46" strokeWidth="2"/>
        <g transform="rotate(-8 139 58)">
          <rect x="95" y="23" width="91" height="69" rx="8" fill="#141414"/>
          <path d="M106 36h18m-18 9h11m41 35h17" opacity=".65"/>
          <path d="M126 54l17-17 17 17m-17-16v37" stroke={accent} strokeWidth="4"/>
        </g>
        <path d="M203 20v16m-8-8h16m-137 6v10m-5-5h10" stroke={accent} strokeWidth="2"/>
      </>}
      {kind === 'cart' && <g transform="rotate(-5 140 77)">
        <path d="M92 66V21h49v44Zm58-4V36h43v26Z" fill="#131313"/>
        <path d="M108 22v18l8-5 8 5V22m40 15v20h12V37" fill={shade}/>
        <path d="M42 25h23l25 85h102" strokeWidth="3"/>
        <path d="M74 53h145l-20 45H87Z" fill="#181818" stroke={accent} strokeWidth="2.5"/>
        <path d="M83 69h126m-121 14h115M104 54l8 43m18-43 3 43m23-43-3 43m30-43-8 43" stroke={accent}/>
        {[106,181].map(x=><circle key={x} cx={x} cy="124" r="8" fill="#171717" strokeWidth="2.5"/>)}
      </g>}
      {['packs','favorites','recent','search'].includes(kind) && <>
        <g transform="rotate(-10 129 75)">
          <rect x="59" y="26" width="138" height="90" rx="10" fill="#141414"/>
          <rect x="64" y="31" width="128" height="80" rx="7" fill={shade} stroke="none"/>
        </g>
        <rect x="74" y="39" width="138" height="90" rx="10" fill="#141414"/>
        <path d="M75 112 112 76l25 24 18-17 45 45H83q-8 0-8-8Z" fill={shade}/>
        <circle cx="141" cy="64" r="9" stroke={accent} strokeWidth="2"/>
        <g stroke={accent} strokeWidth="3" fill="#151515">
          {kind === 'favorites' && <path d="M169 25h31v54l-15-12-16 12Z"/>}
          {kind === 'packs' && <path d="M166 25h26l8 8h26v42h-60Z"/>}
          {kind === 'recent' && <><circle cx="193" cy="51" r="27"/><path d="M193 34v18l12 6"/></>}
          {kind === 'search' && <><path d="m203 92 31 33" strokeWidth="6"/><circle cx="184" cy="72" r="29"/><path d="M169 69q3-10 14-12" strokeWidth="2"/></>}
        </g>
      </>}
      {(kind === 'review' || kind === 'events') && <g transform="rotate(-6 140 80)">
        <rect x="82" y="22" width="114" height="113" rx="10" fill="#141414"/>
        <rect x="88" y="28" width="102" height="101" rx="6" fill={shade} stroke="none"/>
        <rect x="95" y="32" width="88" height="91" rx="3" fill="#161616"/>
        <rect x="116" y="14" width="46" height="24" rx="6" fill="#101010"/>
        {[55,78,101].map(y=><g key={y}>
          <path d={`M126 ${y}h45m-45 7h28`} opacity=".85"/>
          {kind === 'review' ? <path d={`M104 ${y}l4 5 9-10`} stroke={accent} strokeWidth="2.5"/> :
            <circle cx="111" cy={y+2} r="4" stroke={accent}/>}
        </g>)}
        {kind === 'events' && <path d="M111 61v15m0 8v15" stroke={accent}/>}
      </g>}
      {kind === 'access' && <>
        <path d="M105 75V49a35 35 0 0 1 70 0v26h-12V49a23 23 0 0 0-46 0v26Z" fill={shade}/>
        <rect x="80" y="61" width="120" height="70" rx="13" fill="#131313"/>
        <path d="M135 96a10 10 0 1 1 10 0l3 17h-16Z" stroke={accent} strokeWidth="2"/>
      </>}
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
