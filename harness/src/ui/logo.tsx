import letters from '../shared/logo.json';

/** The CCXT mark: a solid square in the text color, with the letters cut out of it. */
export const Logo = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 9 9" role="img" aria-label="CCXT" shapeRendering="crispEdges">
    <path fill="currentColor" fillRule="evenodd" d={`M0 0H9V9H0Z${letters.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}Z`).join('')}`} />
  </svg>
);
