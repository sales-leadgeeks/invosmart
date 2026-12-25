#!/usr/bin/env node
// Writes the three Lottie animations in components/motion/lottie. They are drawn
// here, in code: plain shape layers, no expressions, images, texts or effects.
// The colors are the --art-* tokens of app/globals.css; every fill also has the
// name of its token as a class, so the page can color it for a dark theme.
//
//   node scripts/generate-lottie.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(resolve(root, "app/globals.css"), "utf8");
const FPS = 30;

/** "ink" -> [r, g, b, 1] from the light values of the stylesheet. */
const color = (name) => {
  const value = name === "on" ? "13 22 54" : name === "ink" ? /--color-primary: ([\d ]+);/.exec(css)[1] : name === "success" ? /--color-success: ([\d ]+);/.exec(css)[1] : new RegExp(`--art-${name}: #([0-9a-f]{6});`).exec(css)[1];
  const rgb = value.includes(" ") ? value.split(" ").map(Number) : [0, 2, 4].map((at) => Number.parseInt(value.slice(at, at + 2), 16));
  return [...rgb.map((channel) => Math.round((channel / 255) * 1000) / 1000), 1];
};

// ---- Values: a constant, or [frame, value] pairs with one shared easing -------
/** cubic-bezier(0.23, 1, 0.32, 1), like everything else that moves. */
const OUT = { o: { x: 0.23, y: 1 }, i: { x: 0.32, y: 1 } };
const SOFT = { o: { x: 0.45, y: 0 }, i: { x: 0.55, y: 1 } };
const FALL = { o: { x: 0.6, y: 0 }, i: { x: 0.9, y: 0.6 } };
const value = (input, ease = OUT) => {
  const moves = Array.isArray(input) && Array.isArray(input[0]);
  if (!moves) return { a: 0, k: input };
  const list = (entry) => (Array.isArray(entry) ? entry : [entry]);
  return {
    a: 1,
    k: input.map(([frame, at, own], index) => {
      const curve = own ?? ease;
      return index === input.length - 1 ? { t: frame, s: list(at) } : { t: frame, s: list(at), o: { x: [curve.o.x], y: [curve.o.y] }, i: { x: [curve.i.x], y: [curve.i.y] } };
    }),
  };
};

// ---- Shapes --------------------------------------------------------------------
const rect = (x, y, width, height, radius = 0) => ({ ty: "rc", p: value([x + width / 2, y + height / 2]), s: value([width, height]), r: value(radius) });
const circle = (x, y, size) => ({ ty: "el", p: value([x, y]), s: value([size, size]) });
const ellipse = (x, y, width, height) => ({ ty: "el", p: value([x, y]), s: value([width, height]) });
/** Points as [x, y] or [x, y, inX, inY, outX, outY]. */
const path = (points, closed = false) => ({
  ty: "sh",
  ks: value({ c: closed, v: points.map(([x, y]) => [x, y]), i: points.map(([, , x = 0, y = 0]) => [x, y]), o: points.map(([, , , , x = 0, y = 0]) => [x, y]) }),
});
const fill = (name) => ({ ty: "fl", c: value(color(name)), o: value(100), r: 1, cl: `art-${name}` });
/** The hues of app/living-surface.css. The player replaces them with those of the reader (components/motion/Lottie.tsx), so a gradient carries their names. */
const surface = readFileSync(resolve(root, "app/living-surface.css"), "utf8");
const hue = (name) => (name === "white" ? [1, 1, 1] : [0, 2, 4].map((at) => Math.round((Number.parseInt(new RegExp(`--${name}: #([0-9a-f]{6});`).exec(surface)[1].slice(at, at + 2), 16) / 255) * 1000) / 1000));
const gradient = (names, start, end, opacity = 100) => ({ ty: "gf", nm: names.join(" "), o: value(opacity), r: 1, t: 1, s: value(start), e: value(end), g: { p: names.length, k: value(names.flatMap((name, index) => [index / (names.length - 1), ...hue(name)])) } });
const line = (name, width) => ({ ty: "st", c: value(color(name)), o: value(100), w: value(width), lc: 2, lj: 2, cl: `art-${name}-line` });
const trim = (end, ease) => ({ ty: "tm", s: value(0), e: value(end, ease), o: value(0), m: 1 });
const group = (...items) => ({ ty: "gr", it: [...items, { ty: "tr", p: value([0, 0]), a: value([0, 0]), s: value([100, 100]), r: value(0), o: value(100) }] });

/** A layer turns and grows around `at`. */
const layer = (nm, shapes, { at = [0, 0], move = at, scale = [100, 100], turn = 0, opacity = 100, ease } = {}) => ({
  ddd: 0,
  ty: 4,
  nm,
  sr: 1,
  ks: { o: value(opacity, ease), r: value(turn, ease), p: value(move, ease), a: value(at), s: value(scale, ease) },
  shapes,
  ip: 0,
  st: 0,
  bm: 0,
});

/** The first layer is on top. */
const animation = (nm, width, height, frames, layers) => ({ v: "5.13.0", fr: FPS, ip: 0, op: frames, w: width, h: height, nm, ddd: 0, assets: [], layers: layers.map((entry, index) => ({ ...entry, ind: index + 1, op: frames })) });

// ---- 1. Nothing to do yet: the nota yawns, pulls up the pink copy and sleeps ----
const sleepingNota = () => {
  const END = 140;
  const foot = [120, 164];
  // Two calm breaths once it sleeps.
  const breath = [[0, [100, 100]], [14, [100, 100]], [26, [96, 105]], [40, [100, 100]], [66, [100, 100]], [84, [101.5, 97.5], SOFT], [102, [100, 100], SOFT], [120, [101.5, 97.5], SOFT], [END - 1, [100, 100]]];
  const body = { at: foot, scale: breath, turn: [[0, 0], [44, 0], [66, -5], [END - 1, -5]], ease: SOFT };
  const eye = (x) => path([[x - 8, 96, 0, 0, 3, 6], [x + 8, 96, -3, 6, 0, 0]]);
  const zed = (size) => path([[-size, -size], [size, -size], [-size, size], [size, size]]);
  const snore = (nm, start, from, to, size, width) =>
    layer(nm, [group(zed(size), line("ink", width))], { move: [[start, from], [start + 44, to]], opacity: [[start, 0], [start + 12, 100]], scale: [[start, [50, 50]], [start + 24, [100, 100]]], turn: 8 });
  return animation("Sleeping nota", 240, 190, END, [
    snore("z small", 66, [160, 66], [172, 54], 5, 3.5),
    snore("z middle", 78, [168, 54], [190, 38], 7, 4),
    snore("z large", 90, [178, 42], [212, 20], 9, 4.5),
    layer("blanket", [group(path([[64, 128, 0, 0, 14, -12], [104, 126, -14, 8, 14, -8], [146, 126, -14, 8, 12, -6], [178, 124], [180, 168], [62, 168]], true), fill("pink")), group(path([[70, 131, 0, 0, 12, -8], [104, 132, -14, 8, 14, -8], [146, 132, -14, 8, 10, -5], [172, 130]]), line("rose", 5))], {
      at: foot,
      move: [[0, [120, 196]], [46, [120, 196]], [70, foot]],
      opacity: [[0, 0], [46, 0], [54, 100]],
    }),
    layer("eyes shut", [group(eye(102), eye(138), line("deep", 4))], { ...body, opacity: [[0, 0], [22, 0], [24, 100], [36, 100], [38, 0], [50, 0], [54, 100]] }),
    layer("eyes open", [group(circle(102, 97, 9), circle(138, 97, 9), fill("deep"))], { ...body, opacity: [[0, 100], [22, 100], [24, 0], [36, 0], [38, 100], [50, 100], [54, 0]] }),
    layer("yawn", [group(ellipse(120, 114, 15, 17), fill("rose"))], { ...body, at: [120, 114], move: [120, 114], turn: 0, scale: [[0, [0, 0]], [14, [30, 12]], [26, [100, 100]], [36, [100, 100]], [46, [0, 0]]], ease: SOFT }),
    layer("binding", [group(...[84, 96, 108, 120, 132, 144, 156].map((x) => circle(x, 52, 4.5)), fill("paper")), group(rect(72, 40, 96, 24, 3), fill("ink"))], body),
    layer("sheet", [group(rect(84, 74, 34, 7), fill("deep")), group(rect(72, 42, 96, 124, 3), fill("paper"))], body),
    layer("books", [group(rect(74, 44, 96, 122, 3), fill("yellow"))], { ...body, turn: [[0, 5], [44, 5], [66, 1], [END - 1, 1]] }),
    layer("shadow", [group(ellipse(122, 169, 132, 12), fill("tint"))], { opacity: 45 }),
  ]);
};

// ---- 2. Paid: a rubber stamp comes down and leaves a ring with a check ----------
const paidStamp = () => {
  const END = 46;
  const HIT = 13;
  const LIFT = 21;
  const ring = [80, 124];
  const tool = { at: [80, 104], move: [[0, [98, 30], FALL], [HIT, [80, 142]], [LIFT, [80, 142]], [LIFT + 14, [66, 26]]], turn: [[0, 14, FALL], [HIT, 0], [LIFT, 0], [LIFT + 14, -14]], scale: [[HIT, [100, 100]], [HIT + 2, [106, 90]], [LIFT, [100, 100]]], opacity: [[0, 0], [5, 100], [LIFT + 5, 100], [LIFT + 13, 0]] };
  const spark = (degrees) => {
    const [x, y] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    const at = (distance) => [Math.round((ring[0] + x * distance) * 10) / 10, Math.round((ring[1] + y * distance) * 10) / 10];
    return path([at(48), at(62)]);
  };
  return animation("Paid stamp", 160, 176, END, [
    layer("handle", [group(circle(80, 34, 34), fill("yellow")), group(path([[72, 46], [88, 46], [93, 82], [67, 82]], true), fill("gold"))], tool),
    layer("block", [group(rect(40, 80, 80, 20, 5), fill("ink")), group(rect(46, 98, 68, 9), fill("deep"))], tool),
    layer("sparks", [group(...[-150, -120, -60, -30, 0, 180].map(spark), trim([[HIT, 0], [HIT + 9, 100]]), line("yellow", 5))], { opacity: [[0, 0], [HIT - 1, 0], [HIT, 100], [HIT + 6, 100], [HIT + 14, 0]] }),
    layer("check", [group(path([[66, 125], [76, 135], [96, 113]]), trim([[LIFT + 3, 0], [LIFT + 16, 100]]), line("success", 8))], { opacity: [[0, 0], [LIFT + 2, 0], [LIFT + 3, 100]] }),
    layer("ring", [group(circle(...ring, 72), line("success", 6)), group(circle(...ring, 57), line("success", 2))], { at: ring, opacity: [[0, 0], [LIFT, 0], [LIFT + 2, 100]], scale: [[LIFT, [82, 82]], [LIFT + 12, [100, 100]]], turn: -8 }),
  ]);
};

// ---- 3. Nothing to do yet, on a living surface: a letter yawns and falls asleep in its glossy envelope ----
const sleepingEnvelope = () => {
  const END = 140;
  const foot = [120, 168];
  // It stretches for the yawn, sinks into the envelope, and breathes twice.
  const sheet = { at: foot, move: [[0, foot], [12, foot], [24, [120, 160]], [38, foot], [66, [120, 176]], [84, [120, 172]], [102, [120, 176]], [120, [120, 172]], [END - 1, [120, 176]]], turn: [[0, 0], [40, 0], [66, -5], [END - 1, -5]], ease: SOFT };
  const eye = (x) => path([[x - 8, 78, 0, 0, 3, 6], [x + 8, 78, -3, 6, 0, 0]]);
  const zed = (size) => path([[-size, -size], [size, -size], [-size, size], [size, size]]);
  const snore = (nm, start, from, to, size, width) =>
    layer(nm, [group(zed(size), line("ink", width))], { move: [[start, from], [start + 44, to]], opacity: [[start, 0], [start + 12, 100]], scale: [[start, [50, 50]], [start + 24, [100, 100]]], turn: 8 });
  const round = 14;
  const pocket = path([[52, 92, 0, 0, 0, 0], [112, 131, -6, -4, 5, 3.5], [128, 131, -5, 3.5, 6, -4], [188, 92], [188, 168 - round, 0, 0, 0, 8], [188 - round, 168, 8, 0], [52 + round, 168, 0, 0, -8, 0], [52, 168 - round, 0, 8]], true);
  return animation("Sleeping envelope", 240, 190, END, [
    snore("z small", 66, [172, 56], [182, 46], 5, 3.5),
    snore("z middle", 78, [180, 46], [200, 32], 7, 4),
    snore("z large", 90, [190, 36], [220, 17], 9, 4.5),
    layer("gloss", [group(path([[56, 100], [110, 135, -4, -2.6, -20, 4], [56, 146, 16, 2]], true), gradient(["white", "white"], [56, 96], [90, 146], 38))]),
    layer("pocket", [group(pocket, gradient(["c1", "c2", "c3"], [60, 92], [180, 170]))]),
    layer("eyes shut", [group(eye(104), eye(136), line("on", 4))], { ...sheet, opacity: [[0, 0], [18, 0], [20, 100], [30, 100], [32, 0], [46, 0], [50, 100]] }),
    layer("eyes open", [group(circle(104, 78, 9), circle(136, 78, 9), fill("on"))], { ...sheet, opacity: [[0, 100], [18, 100], [20, 0], [30, 0], [32, 100], [46, 100], [50, 0]] }),
    layer("yawn", [group(ellipse(120, 93, 13, 14), fill("on"))], { at: [120, 93], move: [[0, [120, 93]], [12, [120, 93]], [24, [120, 85]], [38, [120, 93]]], scale: [[0, [40, 12]], [12, [40, 12]], [24, [100, 100]], [32, [100, 100]], [42, [0, 0]]], ease: SOFT }),
    layer("letter", [
      group(rect(90, 50, 36, 8, 4), gradient(["c1", "c2"], [90, 50], [126, 50])),
      group(rect(76, 36, 88, 110, 14), gradient(["white", "white", "c3"], [96, 36], [160, 160])),
      group(rect(74, 34, 92, 114, 16), gradient(["c3", "c3"], [0, 0], [1, 1], 55)),
    ], sheet),
    layer("flap", [group(path([[52, 94], [110, 43, -5, 4, 6, -5], [130, 43, -6, -5, 5, 4], [188, 94], [188, 150], [52, 150]], true), gradient(["c3", "c2"], [120, 40], [120, 130]))]),
    layer("shadow", [group(ellipse(120, 171, 150, 14), gradient(["c2", "c3"], [60, 170], [180, 170]))], { opacity: 30 }),
  ]);
};

mkdirSync(resolve(root, "components/motion/lottie"), { recursive: true });
for (const [name, content] of [["sleeping-nota", sleepingNota()], ["paid-stamp", paidStamp()], ["sleeping-envelope", sleepingEnvelope()]]) {
  const file = `components/motion/lottie/${name}.json`;
  const text = `${JSON.stringify(content)}\n`;
  writeFileSync(resolve(root, file), text);
  console.log(`${file} ${(text.length / 1024).toFixed(1)} kB`);
}
