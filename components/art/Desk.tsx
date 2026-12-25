import type { CSSProperties } from "react";

import { Coins, Envelope, NotaPad, Pen, Stamp } from "./objects";
import { move } from "./move";

const at = (left: string, top: string, width: string, turn = 0): CSSProperties => ({ left, top, width, rotate: `${turn}deg` });

/** The nota, ready to be written on. For pages with a short form or a few words. */
export const Desk = () => (
  <div aria-hidden className="relative aspect-[10/9]">
    <div className="absolute" style={at("0%", "36%", "44%", -8)}><div {...move("translateY(-4px)")}><Envelope /></div></div>
    <div className="absolute" style={at("26%", "0%", "54%")}><NotaPad /></div>
    <div className="absolute" style={at("62%", "40%", "34%")}><div {...move("translate(-10px, 8px)")}><Pen /></div></div>
    <div className="absolute" style={at("6%", "72%", "30%")}><Coins /></div>
    <div className="absolute" style={at("76%", "66%", "22%")}><div {...move("translateY(6px)", { delay: 40 })}><Stamp /></div></div>
  </div>
);
