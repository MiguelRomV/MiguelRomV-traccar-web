import fs from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";

export const types = [
  "sedan",
  "pickup",
  "moto-sport",
  "moto-box",
  "truck-box",
  "truck-dump",
  "bus",
  "truck-trailer",
  "crane",
  "excavator",
  "bulldozer",
  "grader",
  "mining-truck",
];
const colors = [
  "#0A76C4",
  "#E53935",
  "#43A047",
  "#FB8C00",
  "#546E7A",
  "#212121",
  "#ECEFF1",
];
const project = (x, y, z) => [48 + (x - y) * 0.86, 61 + (x + y) * 0.43 - z];
const points = (coords) =>
  coords
    .map((v) =>
      project(...v)
        .map((n) => n.toFixed(2))
        .join(","),
    )
    .join(" ");
const face = (coords, fill, extra = "") =>
  `<polygon points="${points(coords)}" fill="${fill}" ${extra}/>`;
const box = (x, y, z, w, d, h, fill = "currentColor") => {
  const top = [
    [x, y, z + h],
    [x + w, y, z + h],
    [x + w, y + d, z + h],
    [x, y + d, z + h],
  ];
  const side = [
    [x, y + d, z],
    [x + w, y + d, z],
    [x + w, y + d, z + h],
    [x, y + d, z + h],
  ];
  const front = [
    [x + w, y, z],
    [x + w, y + d, z],
    [x + w, y + d, z + h],
    [x + w, y, z + h],
  ];
  return (
    face(top, fill, 'class="body-fill"') +
    face(top, "#fff", 'opacity=".3"') +
    face(side, fill, 'class="body-fill"') +
    face(front, fill, 'class="body-fill"') +
    face(front, "#000", 'opacity=".23"') +
    face(side, "#000", 'opacity=".08"')
  );
};
const wheel = (x, y, r = 5) => {
  const [cx, cy] = project(x, y, 1);
  return `<ellipse cx="${cx}" cy="${cy}" rx="${r * 0.72}" ry="${r}" fill="#212121" stroke="#424242" stroke-width="1.5"/><ellipse cx="${cx + 0.7}" cy="${cy}" rx="${r * 0.38}" ry="${r * 0.65}" fill="#ECEFF1"/><ellipse cx="${cx + 0.7}" cy="${cy}" rx="${r * 0.16}" ry="${r * 0.3}" fill="#424242"/>`;
};
const cab = (x, y, w = 13, d = 18, h = 15) =>
  box(x, y, 7, w, d, h) +
  face(
    [
      [x + 2, y + d, 10],
      [x + w - 2, y + d, 10],
      [x + w - 2, y + d, 7 + h - 2],
      [x + 2, y + d, 7 + h - 2],
    ],
    "#1A1A1A",
  ) +
  face(
    [
      [x + w, y + 2, 13],
      [x + w, y + d - 2, 13],
      [x + w, y + d - 2, 7 + h - 2],
      [x + w, y + 2, 7 + h - 2],
    ],
    "#1A1A1A",
  ) +
  face(
    [
      [x + 3, y + d, 7 + h - 3],
      [x + w - 3, y + d, 7 + h - 3],
      [x + w - 4, y + d, 7 + h - 6],
      [x + 3, y + d, 7 + h - 6],
    ],
    "#fff",
    'opacity=".17"',
  );
const arm = (a, b, width = 5) => {
  const [x1, y1] = project(...a),
    [x2, y2] = project(...b);
  return `<path d="M${x1},${y1} L${x2},${y2}" stroke="currentColor" stroke-width="${width}" stroke-linecap="round"/><path d="M${x1},${y1 - 1} L${x2},${y2 - 1}" stroke="#fff" stroke-opacity=".3" stroke-width="1"/>`;
};
const tracks = () =>
  box(-24, 12, 0, 49, 7, 6, "#212121") +
  Array.from({ length: 10 }, (_, i) =>
    face(
      [
        [-23 + i * 5, 19, 1],
        [-22 + i * 5, 19, 1],
        [-22 + i * 5, 19, 5],
        [-23 + i * 5, 19, 5],
      ],
      "#B0BEC5",
    ),
  ).join("");
const icon = (type) => {
  const moto = type.startsWith("moto");
  const heavy = ["excavator", "bulldozer", "grader", "mining-truck"].includes(
    type,
  );
  const d = moto ? 6 : heavy ? 24 : 19;
  const w =
    type === "truck-trailer" ? 63 : type === "bus" ? 57 : moto ? 36 : 48;
  const left = -w / 2,
    right = w / 2;
  let parts = `<ellipse cx="50" cy="86" rx="38" ry="8" fill="#000" opacity=".18"/>`;
  parts +=
    wheel(left + 9, 0, heavy ? 7 : 5) + wheel(right - 8, 0, heavy ? 7 : 5);
  if (moto) {
    parts +=
      arm([left + 5, 3, 2], [0, 3, 11], 3) +
      arm([0, 3, 11], [right - 5, 3, 2], 3) +
      box(-7, 0, 8, 16, d, 6) +
      box(-13, 0, 13, 11, d, 2, "#212121") +
      arm([right - 6, 3, 3], [right - 8, 3, 21], 2) +
      arm([right - 8, 0, 21], [right - 8, 8, 21], 2);
    parts +=
      type === "moto-box"
        ? box(-16, -2, 14, 12, 10, 10)
        : face(
            [
              [3, 0, 9],
              [16, 0, 7],
              [11, 0, 21],
              [5, 0, 19],
            ],
            "currentColor",
            'class="body-fill"',
          );
  } else {
    parts += box(left, 0, 3, w, d, 6);
    if (type === "sedan")
      parts +=
        cab(-12, 0, 25, d, 12) +
        box(left, 0, 9, 11, d, 2) +
        box(13, 0, 9, 11, d, 2);
    else if (type === "pickup")
      parts +=
        cab(4, 0, 20, d, 15) +
        box(left, 0, 9, 26, d, 7) +
        box(left + 2, 2, 15, 22, d - 4, 1, "#616161");
    else if (type === "bus")
      parts +=
        box(left, 0, 9, w, d, 21) +
        Array.from({ length: 7 }, (_, i) =>
          face(
            [
              [left + 3 + i * 7, d, 16],
              [left + 8 + i * 7, d, 16],
              [left + 8 + i * 7, d, 27],
              [left + 3 + i * 7, d, 27],
            ],
            "#1A1A1A",
          ),
        ).join("") +
        cab(right - 12, 0, 12, d, 21);
    else if (type === "truck-box" || type === "truck-trailer")
      parts +=
        box(left, 0, 9, w - 16, d, 25) +
        cab(right - 15, 0, 15, d, 17) +
        Array.from({ length: 7 }, (_, i) =>
          face(
            [
              [left + 3 + (i * (w - 20)) / 7, d, 12],
              [left + 3 + (i * (w - 20)) / 7, d, 30],
              [left + 4 + (i * (w - 20)) / 7, d, 30],
              [left + 4 + (i * (w - 20)) / 7, d, 12],
            ],
            "#fff",
            'opacity=".15"',
          ),
        ).join("");
    else if (type === "truck-dump" || type === "mining-truck")
      parts +=
        cab(right - 14, 0, 14, d, 17) +
        box(left - 2, -2, 10, w - 12, d + 4, 17) +
        box(left, 0, 25, w - 16, d, 2, "#616161");
    else if (type === "crane")
      parts +=
        cab(right - 13, 0, 13, d, 16) +
        box(-14, 2, 9, 15, 15, 15) +
        arm([-8, 9, 24], [-29, 9, 52], 7) +
        arm([-29, 9, 52], [-36, 9, 52], 4) +
        arm([-36, 9, 52], [-36, 9, 27], 1);
    else if (type === "excavator")
      parts +=
        tracks() +
        cab(0, 3, 15, 15, 24) +
        box(-17, 1, 9, 17, 17, 12) +
        arm([9, 9, 31], [28, 9, 45], 7) +
        arm([28, 9, 45], [34, 9, 17], 5) +
        box(28, 2, 5, 12, 15, 12, "#616161");
    else if (type === "bulldozer")
      parts +=
        tracks() +
        cab(-8, 2, 15, 17, 23) +
        box(7, 1, 9, 17, 18, 10) +
        box(24, -3, 2, 4, 30, 16, "#B0BEC5");
    else if (type === "grader")
      parts +=
        cab(-20, 1, 14, 18, 25) +
        box(1, 3, 8, 23, 13, 6) +
        box(1, -3, 1, 4, 27, 7, "#B0BEC5") +
        arm([-4, 10, 13], [15, 10, 9], 3);
    parts +=
      face(
        [
          [right, 2, 7],
          [right, 6, 7],
          [right, 6, 9],
          [right, 2, 9],
        ],
        "#FFC107",
      ) +
      face(
        [
          [right, d - 6, 7],
          [right, d - 2, 7],
          [right, d - 2, 9],
          [right, d - 6, 9],
        ],
        "#FFC107",
      ) +
      face(
        [
          [right, 7, 4],
          [right, d - 7, 4],
          [right, d - 7, 6],
          [right, 7, 6],
        ],
        "#B0BEC5",
      ) +
      face(
        [
          [left, d, 5],
          [left + 3, d, 5],
          [left + 3, d, 8],
          [left, d, 8],
        ],
        "#D32F2F",
      );
  }
  if (!["excavator", "bulldozer"].includes(type))
    parts +=
      wheel(left + 9, d, heavy ? 7 : 5) + wheel(right - 8, d, heavy ? 7 : 5);
  if (type === "truck-trailer")
    parts += wheel(left + 18, d) + wheel(left + 25, d);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><defs><linearGradient id="${type}-shine" x2="0" y2="1"><stop stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity=".7"/></linearGradient></defs>${parts}</svg>`;
};
const dir = fileURLToPath(
  new URL("../../src/resources/icons/vehicles/v2/", import.meta.url),
);
await fs.mkdir(dir, { recursive: true });
for (const type of types) await fs.writeFile(dir + type + ".svg", icon(type));
const preview = `<!doctype html><html lang="es"><meta charset="utf-8"><title>VigilaTeh · vehículos v2</title><style>body{font:14px system-ui;background:#edf2f7;color:#172536;padding:30px}h1{font-size:28px}#grid{display:grid;grid-template-columns:repeat(7,200px);gap:12px}.tile{background:white;border-radius:16px;padding:12px;text-align:center;box-shadow:0 4px 16px #17253612}.tile img{width:200px;height:200px}.small{width:32px!important;height:32px!important}button{margin:4px;padding:12px;border-radius:8px}#selected{width:200px;height:200px}</style><h1>VigilaTeh · 13 vehículos / 7 colores</h1><label>Vehículo <select id="type">${types.map((t) => `<option>${t}</option>`).join("")}</select></label><div id="colors">${colors.map((c) => `<button data-color="${c}" style="background:${c}" aria-label="${c}">${c}</button>`).join("")}</div><img id="selected" alt="Vista seleccionada"><div id="grid"></div><script>const types=${JSON.stringify(types)},colors=${JSON.stringify(colors)},svg={};let selectedColor=colors[0];const url=(t,c)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg[t].replaceAll('currentColor',c));const update=()=>document.querySelector('#selected').src=url(document.querySelector('#type').value,selectedColor);Promise.all(types.map(async t=>{svg[t]=await(await fetch(t+'.svg')).text()})).then(()=>{for(const t of types)for(const c of colors){const div=document.createElement('div');div.className='tile';div.innerHTML='<img alt="'+t+' '+c+'" src="'+url(t,c)+'"><div>'+t+' · '+c+'</div><img class="small" alt="32px" src="'+url(t,c)+'">';document.querySelector('#grid').append(div)}update();document.querySelector('#type').onchange=update;document.querySelectorAll('[data-color]').forEach(b=>b.onclick=()=>{selectedColor=b.dataset.color;update()});window.previewReady=true});</script></html>`;
await fs.writeFile(
  dir + "preview.html",
  preview.replace("<title>", '<link rel="icon" href="data:,"><title>'),
);
