import { serif } from "@/app/fonts/serif";

/** A headline with one word in an italic serif and in the hues of the page. `accent` is a part of `title`, so a screen reader hears one sentence. */
export const AccentTitle = ({ title, accent }: { title: string; accent: string }) => {
  const [before, after] = title.split(accent);
  return (
    <span className={`${serif.variable} accent-title`}>
      {before}
      {after === undefined ? null : <em className="accent-word ls-ink">{accent}</em>}
      {after}
    </span>
  );
};
