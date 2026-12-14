// A small woodcut landscape. Seeded details keep the illustration stable across renders.
function scenery() {
  let seed = 91;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const round = Math.round;
  function ridge(heights: number[], roughness: number) {
    const points: number[] = [];
    function segment(y: number, end: number, width: number, amplitude: number) {
      if (width === 1) {
        points.push(round(y));
        return;
      }
      const middle = (y + end) / 2 + (rand() - 0.5) * amplitude;
      segment(y, middle, width / 2, amplitude * 0.66);
      segment(middle, end, width / 2, amplitude * 0.66);
    }
    heights
      .slice(1)
      .forEach((end, i) => segment(heights[i], end, 64, roughness));
    return points;
  }
  const hills = [
    ridge([129, 109, 80, 98, 57, 114, 86, 100, 126], 26),
    ridge([143, 132, 101, 60, 107, 122, 103, 128, 135], 22),
    ridge([150, 135, 122, 110, 134, 111, 72, 109, 137], 19),
    ridge([158, 119, 136, 149, 158, 146, 137, 119, 159], 12),
  ];
  function trees(start: number, end: number, base: number, tallest: number) {
    let path = "";
    for (let x = start; x < end; x += 3) {
      const h = round(
        (0.2 + rand() * 0.8) *
          tallest *
          (1 - Math.abs(x - (start + end) / 2) / (end - start)),
      );
      const y = base - round(rand() * 5);
      path += `M` + x + " " + y + "v-" + h;
      for (let j = 1; j < 10; j++) {
        const w = round(h * j * 0.015);
        path +=
          `M` +
          (x - w) +
          " " +
          round(y - h + h * j * 0.1) +
          "l" +
          w +
          " -" +
          round(h * 0.2) +
          " " +
          w +
          " " +
          round(h * 0.2);
      }
    }
    return path;
  }
  let ripples = "";
  for (let i = 0; i < 185; i++) {
    const depth = rand();
    ripples +=
      "M" +
      round(256 + (rand() - 0.5) * (470 - 280 * depth)) +
      " " +
      round(159 + depth * 36) +
      "h" +
      round(rand() * 18);
  }
  return {
    hills,
    ripples,
    pines: trees(29, 185, 161, 52) + trees(345, 490, 161, 64),
  };
}
const art = scenery();

export function Landscape() {
  return (
    <svg className="landscape" viewBox="0 0 512 204" aria-hidden="true">
      <defs>
        <linearGradient id="mist">
          {["black", "white", "white", "black"].map((color, i) => (
            <stop key={i} offset={[0, 0.24, 0.76, 1][i]} stopColor={color} />
          ))}
        </linearGradient>
        <mask id="edges">
          <rect width="512" height="204" fill="url(#mist)" />
        </mask>
        <pattern
          id="etch"
          width="4"
          height="5"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(32)"
        >
          <path d="M1 0v5" stroke="#fffaf0" strokeWidth="1.1" />
        </pattern>
        <linearGradient id="sun" x2="0" y2="1">
          <stop stopColor="#ed6739" />
          <stop offset="1" stopColor="#ffaf69" />
        </linearGradient>
      </defs>
      <g mask="url(#edges)">
        <circle cx="285" cy="76" r="48" fill="url(#sun)" />
        <path
          d="M97 77h72m-31 -5h54m121 -11h58m-65 5h94M208 92h109"
          stroke="#f6e3cd"
          strokeWidth="1.6"
        />
        {art.hills.map((hill, i) => {
          const d =
            "M0 158L" + hill.map((y, x) => x + " " + y).join(" ") + "L512 158Z";
          return (
            <g key={i}>
              <path
                d={d}
                fill={["#f2dbc1", "#d59c76", "#ac694b", "#704a35"][i]}
              />
              <path d={d} fill="url(#etch)" opacity=".72" />
            </g>
          );
        })}
        <path d={art.pines} fill="#493d2f" stroke="#493d2f" strokeWidth=".9" />
        <path d="M30 162H478M87 166H204M326 165H448" stroke="#805336" />
        <path d={art.ripples} stroke="#a96d46" opacity=".62" />
        <path
          d="M155 40q7 -1 10 5q4 -7 11 -8M189 26q5 0 8 4q3 -5 9 -6M192 55q4 0 6 3q3 -4 7 -4"
          stroke="#544133"
          fill="none"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
