import { memo } from "react";

function noise(index: number) {
  const n = Math.sin(index * 151.7) * 12843.457;
  return n - Math.floor(n);
}

function ridge(points: number[], seed: number, trees = 0) {
  const height = (x: number) => {
    const u = (x / 800) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(u));
    return (
      points[i] +
      (points[i + 1] - points[i]) * (u - i) +
      2 * Math.sin(x / 8 + seed) +
      1.8 * Math.cos(x / 4) +
      noise(x + seed) * 3
    );
  };
  const path = Array.from({ length: 401 }, (_, i) => i * 2 + "," + height(i * 2).toFixed(1)).join(
    " ",
  );
  return (
    <g>
      <polygon points={"0,194 " + path + " 800,194"} />
      {trees > 0 &&
        Array.from({ length: 165 }, (_, i) => {
          const x = i * 5 + noise(i) * 4;
          const h = trees * (0.2 + noise(i + seed) ** 2);
          return (
            <use
              key={i}
              href="#fir"
              transform={`translate(${x} ${height(x) + 6}) scale(${h / 100})`}
            />
          );
        })}
    </g>
  );
}

export const Landscape = memo(function Landscape() {
  return (
    <svg
      className="landscape"
      aria-hidden="true"
      viewBox="0 0 800 190"
      preserveAspectRatio="xMaxYMid slice"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#c7d5ff" />
          <stop offset=".54" stopColor="#ffdfd6" />
          <stop offset="1" stopColor="#ffeabf" />
        </linearGradient>
        <linearGradient id="fog">
          <stop stopColor="#f1f1ff" />
          <stop offset=".35" stopColor="#eeefff" stopOpacity=".96" />
          <stop offset=".69" stopColor="#e2e6ff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="sun">
          <stop stopColor="#ffcb88" />
          <stop offset="1" stopColor="#ffe0a9" stopOpacity="0" />
        </radialGradient>
        <path
          id="fir"
          d="M0 -100L-6 -74L-2 -76L-10 -57L-5 -59L-13 -39L-6 -42L-17 -21L-9 -24L-20 -6L-1 -9L0 0L2 -9L18 -4L9 -25L15 -21L7 -42L13 -38L5 -60L10 -56L3 -77L6 -73Z"
        />
      </defs>
      <path fill="url(#sky)" d="M0 0h800v190H0z" />
      <circle cx="622" cy="94" r="122" fill="url(#sun)" />
      <circle cx="622" cy="94" r="37" fill="#fff9df" />
      <g fill="#fff" opacity=".47">
        <path d="M365 54q71 -9 83 -4q39 -7 83 3l-51 2zM629 65q62 -11 114 -6l57 -7v11zM528 30l80 -4 34 3z" />
      </g>
      <g fill="#b9b5e3">
        {ridge([120, 103, 123, 114, 116, 91, 67, 94, 123, 91, 79, 97, 113, 90, 112, 83, 70], 12)}
      </g>
      <g fill="#938fd3">
        {ridge(
          [140, 118, 126, 132, 115, 122, 96, 81, 100, 115, 124, 139, 123, 120, 98, 103, 86],
          8,
        )}
      </g>
      <g fill="#7778c6">
        {ridge([158, 157, 133, 114, 146, 124, 107, 137, 160, 139, 127, 106, 91], 5, 14)}
      </g>
      <g fill="#545aad">{ridge([180, 162, 190, 143, 123, 144, 159, 176, 155, 148, 133], 2, 31)}</g>
      <g fill="#333e88">{ridge([205, 200, 205, 205, 186, 199, 185, 164, 149], 73, 61)}</g>
      <g fill="none" stroke="#565186" strokeWidth="1.7" strokeLinecap="round">
        <path d="M523 58q5 -1 9 4q1 -6 8 -8M550 41q4 0 6 3q1 -4 6 -5M505 43q3 -1 5 2q1 -4 5 -5" />
      </g>
      <path fill="url(#fog)" d="M0 0h800v190H0z" />
    </svg>
  );
});
