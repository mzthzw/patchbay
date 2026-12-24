import type { JSX } from "react";
const D = {
  search: <><circle cx="7" cy="7" r="4.25" /><path d="m10.200 10.200 3.300 3.300" /></>, close: <path d="m4 4 8 8M12 4l-8 8" />, up: <path d="m4 10 4-4 4 4" />, down: <path d="m4 6 4 4 4-4" />, right: <path d="m6 4 4 4-4 4" />, left: <path d="m10 4-4 4 4 4" />,
  sun: <><circle cx="8" cy="8" r="2.750" /><path d="M8 1.500v1.500M8 13v1.500M1.500 8H3M13 8h1.500M3.400 3.400l1.100 1.100M11.500 11.500l1.100 1.100M12.600 3.400l-1.100 1.100M4.500 11.500l-1.100 1.100" /></>, moon: <path d="M13 9.600A5.500 5.500 0 0 1 6.400 3a5.500 5.500 0 1 0 6.600 6.600Z" />,
  check: <path d="m3.500 8.500 3 3 6-7" />, copy: <><rect x="5.500" y="5.500" width="8" height="8" rx="1.500" /><path d="M10.500 5.500v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" /></>, stop: <rect x="4.250" y="4.250" width="7.500" height="7.500" rx="1" />, send: <path d="M8 13V3.500M4 7l4-4 4 4" />, gear: <path d="M2 4.500h6M12 4.500h2M2 11.500h2M8 11.500h6M10 2.750v3.500M6 9.750v3.500" />, plus: <path d="M8 3.500v9M3.500 8h9" />, minus: <path d="M3.500 8h9" />, out: <path d="M6.500 3.500h-3v9h9v-3M9 3h4v4M13 3 7.500 8.500" />,
} satisfies Record<string, JSX.Element>;
export type IconName = keyof typeof D;
export const Icon = ({ name, size = 16 }: { name: IconName; size?: number }) => <svg className="icon" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{D[name]}</svg>;
