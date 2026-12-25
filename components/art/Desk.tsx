import type { CSSProperties } from "react";

import { GlossyNota } from "./GlossyNota";
import { move } from "./move";
import { Coins, Envelope, Pen } from "./objects";

const at = (left: string, top: string, width: string, turn = 0): CSSProperties => ({ left, top, width, rotate: `${turn}deg` });

/** The nota, ready to be picked up, with a few of the things that belong to it. For pages with a short form or a few words. */
export const Desk = () => (
  <div aria-hidden className="moves relative mx-auto aspect-square w-full max-w-[30rem]">
    <div className="absolute" style={at("0%", "4%", "30%", -10)}><div {...move("translateY(-6px)")}><Envelope /></div></div>
    <div className="absolute" style={at("70%", "0%", "22%", 6)}><div {...move("translate(-8px, 8px)", { delay: 40 })}><Pen /></div></div>
    <div className="absolute" style={at("2%", "72%", "24%")}><div {...move("translateY(-5px)", { delay: 70 })}><Coins /></div></div>
    <GlossyNota className="absolute left-[14%] top-[12%] w-[74%]" />
  </div>
);
