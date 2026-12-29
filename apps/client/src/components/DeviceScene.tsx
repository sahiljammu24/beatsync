const SCREENS = [
  { x: 8, y: 74, width: 262, height: 166, rx: 10 },
  { x: 298, y: 104, width: 82, height: 162, rx: 14 },
  { x: 408, y: 34, width: 184, height: 232, rx: 12 },
];
const GROOVES = [64, 92, 120, 148, 176, 204, 232];

/** One record seen through three screens: the devices show parts of the same thing, not copies. */
export const DeviceScene = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 600 284" className={className} aria-hidden>
    <clipPath id="device-screens">
      {SCREENS.map((screen) => (
        <rect key={screen.x} {...screen} />
      ))}
    </clipPath>
    <g clipPath="url(#device-screens)">
      <rect width="600" height="284" className="fill-neutral-800" />
      <g
        className="animate-[spin_9s_linear_infinite] motion-reduce:animate-none"
        style={{ transformOrigin: "322px 158px" }}
      >
        <circle cx="322" cy="158" r="262" className="fill-primary-400" />
        <path d="M322 158 L584 158 A262 262 0 0 0 507 -27 Z" className="fill-primary-200" />
        <path d="M322 158 L60 158 A262 262 0 0 0 137 343 Z" className="fill-primary-200" />
        {GROOVES.map((r) => (
          <circle key={r} cx="322" cy="158" r={r} fill="none" strokeWidth="2" className="stroke-primary-600" />
        ))}
        <circle cx="322" cy="158" r="36" className="fill-neutral-950" />
        <circle cx="336" cy="146" r="7" className="fill-white" />
      </g>
    </g>
    {SCREENS.map((screen) => (
      <rect key={screen.x} {...screen} fill="none" strokeWidth="5" className="stroke-white" />
    ))}
    <path d="M5 254 H273" strokeWidth="7" strokeLinecap="round" className="stroke-white" />
  </svg>
);
