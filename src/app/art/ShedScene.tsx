import { HenShape } from './Birds';

/** An open-sided shed on a clear morning, with hens and a feed bin: what the home page shows before, or instead of, the 3D farm. */
export function ShedScene({ label, className }: { label: string; className?: string }) {
  return (
    <svg viewBox="0 0 640 440" preserveAspectRatio="xMidYMax slice" role="img" aria-label={label} className={className}>
      <rect width="640" height="440" fill="#D5EEFA" />
      <circle cx="540" cy="76" r="34" fill="#FFCB3D" />
      <g fill="#fff">
        <path d="M70 92c4-20 32-22 40-6 14-10 34 0 32 16H58c-4-6 4-12 12-10z" />
        <path d="M352 58c4-14 24-16 30-4 10-6 24 0 22 12h-62c-2-6 4-10 10-8z" opacity=".8" />
      </g>
      <path d="M0 266c90-44 190-40 288-20s230 14 352-22v216H0z" fill="#B9DE9A" />
      <path d="M0 306c120-22 250-14 350-8s200 4 290-10v152H0z" fill="#8CC56C" />
      {/* the shed */}
      <path d="M118 334h400l22 14H96z" fill="#C9BDA6" />
      <rect x="126" y="212" width="384" height="124" fill="#5E4B38" />
      <rect x="126" y="288" width="384" height="48" fill="#E7C98C" />
      <g>
        {[150, 214, 292, 360, 432].map((x, i) => (
          <g key={x} transform={`translate(${x} ${274 + (i % 2) * 6}) scale(.42)`}>
            <HenShape kind="broiler" />
          </g>
        ))}
      </g>
      <g stroke="#fff" strokeOpacity=".3" strokeWidth="1.4">
        {Array.from({ length: 31 }, (_, i) => (
          <path key={i} d={`M${138 + i * 12} 212v92`} />
        ))}
        {[228, 244, 260, 276, 292].map((y) => (
          <path key={y} d={`M126 ${y}h384`} />
        ))}
      </g>
      <rect x="126" y="304" width="384" height="32" fill="#F4EFE2" />
      <path d="M126 304h384" stroke="#D3C9B2" strokeWidth="3" />
      <g fill="#F2B632">
        <path d="M130 212h120v24q-60 10-120 0zM258 212h120v24q-60 10-120 0zM386 212h120v24q-60 10-120 0z" />
      </g>
      <g fill="#7E8B8F">
        <rect x="122" y="206" width="8" height="132" />
        <rect x="250" y="206" width="8" height="132" />
        <rect x="378" y="206" width="8" height="132" />
        <rect x="506" y="206" width="8" height="132" />
      </g>
      <path d="M92 214l64-74h324l64 74z" fill="#A9BCC4" />
      <path d="M92 214h452l-7-9H99z" fill="#7F949D" />
      <g stroke="#8FA5AE" strokeWidth="2">
        {Array.from({ length: 14 }, (_, i) => (
          <path key={i} d={`M${172 + i * 22.6} 140L${116 + i * 31} 205`} />
        ))}
      </g>
      <rect x="152" y="135" width="332" height="8" rx="4" fill="#7F949D" />
      {/* feed bin */}
      <g>
        <path d="M566 338v-34M602 338v-34" stroke="#6D7C80" strokeWidth="6" />
        <path d="M556 226h56v60l-18 24h-20l-18-24z" fill="#E9F0F2" />
        <path d="M556 226l28-22 28 22z" fill="#C4D2D7" />
        <path d="M556 250h56M556 274h56" stroke="#C4D2D7" strokeWidth="3" />
      </g>
      {/* hens in front */}
      <g transform="translate(58 322) scale(.86)">
        <HenShape kind="layer" />
      </g>
      <g transform="translate(330 344) scale(-.74 .74)">
        <HenShape kind="desi" />
      </g>
      <g transform="translate(392 340) scale(.8)">
        <HenShape kind="broiler" />
      </g>
      <g stroke="#5FA24B" strokeWidth="3" strokeLinecap="round">
        <path d="M28 420l-4-12M34 420l2-14M40 420l6-10M520 424l-4-12M526 424l2-14M532 424l6-10M206 428l-4-10M212 428l2-12M218 428l5-9" />
      </g>
    </svg>
  );
}
