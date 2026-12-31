# Make it yours

Rachel and the family are ours, shown as an example ([LICENSE-DRAWINGS.md](../LICENSE-DRAWINGS.md)). This page says where your own go. After each change look at it with `scripts/demo`
(start it again, it reads the files once). On the Show it appears after `systemctl --user restart talk-it-done talk-it-done-screen`.

What only needs a command, such as the wake word, the voice and the hours, stands in [settings.md](settings.md). The numbers of the home page: [my-day.md](my-day.md). Films: [films.md](films.md).

## Your own figure

Just Rachel is eight small pictures in `service/src/show/rachel/`, WebP with a clear background. Put yours there under the same names:

| File | Size | What is on it |
|---|---|---|
| `bust-her.webp` | 332 x 380 | the figure from the chest up, eyes open, mouth closed. Also the small picture in the settings |
| `bust-lids.webp` | the same | only the closed eyelids. They are laid over it for a blink |
| `bust-m1.webp`, `bust-m2.webp` | the same | only the mouth, half open and open, on a patch of skin. They take turns while it speaks |
| `full-her.webp`, `full-lids.webp`, `full-m1.webp`, `full-m2.webp` | 118 x 320 | the same four of the whole figure, which stands in the yard on the home page |

- All four of a set have the same size and lie exactly on each other: whatever is not lid or mouth is clear. Another size works when its shape is the same (83 to 95, and 59 to 160).
- Nothing to blink with? A picture that is wholly clear will do for the lids and mouths.
- **Leave the films out then.** The home with the cows and the scenes show our Rachel, not your figure. Without them the home page is the yard, with yours in it: [films.md](films.md). In the demo the button
  "Without her films" shows it.
- The name: `name:` in `service/src/assistants.mjs`, any you like. Leave `id: 'rachel'` as it is: the page and the films go by it.

Use a drawing that is yours, and ask the person it shows.

**Line Rachel** is harder. She is a list of points: `people.rachel` in the line `const DATA=` of `service/src/show/line.html`, one closed path for each face (`face`, `face_closed`,
`face_talk1`, `face_smile` and so on), all with the same number of points, so that one can turn into the other. There is no tool for it here. A story is easier: copy one that begins with `story({key:`
in the same file, give it a new `key`, and draw with `P`. Its `when` says at which time of the day it comes.

## One more assistant

Beside the two, in two steps. We tried it with a figure called Sam:

1. `service/src/assistants.mjs`, one line more: `{ id: 'sam', name: 'Sam', voice: 'nora', page: 'sam.html' },`. The voice is a recording in `service/speech/`.
2. Its page: copy `service/src/show/show.html` to `sam.html` beside it and replace `{{rachel/` by `{{sam/` in it. Put the eight pictures into `service/src/show/sam/`. Colours and
   the yard are plain CSS and SVG in that file. The cows are Just Rachel's alone: Sam has the yard.

Sam is then under the cog, with the first letter of the name as the small picture. The voice follows the choice only while the voice of this PC is `qwen0.6b-bright` or another recorded
one of an assistant.

## A new page

One more page to swipe to, after the clock. We tried it with a shopping list. For Just Rachel's look:

1. `service/src/show/show.html`: after the last `</section>`, still inside `<div id="track">`:

   ```html
   <section class="page" id="pShop"><div class="sky"></div>
   <h2 style="position:absolute;left:36px;top:12px;margin:0;font-size:44px">Shopping</h2>
   <p style="position:absolute;left:36px;top:100px;font-size:40px;line-height:60px">Milk<br>Bread</p></section>
   ```

   and one `<i></i>` more in `<div id="dots">`.
2. Its name at the end of `PAGES`, at the top of `service/src/show/machine.js`.

**To fill it with something that changes**, follow how the page Agents does it: the PC calls a function of the page, `window.agents` in `machine.js`, from `service/src/screen.mjs`. Three rules
of the house: text from outside is put in as text and never as HTML, the page is loaded once and then only called, and nothing is drawn while nothing moves.

Room: 960 x 454 points, the last 40 for the dots. Write for an old browser (Chrome 118), in letters that can be read from two metres: 30 points and more.

Line Rachel's page is another file, `service/src/show/line-rachel.html`, where a page is a shape of the line. A new one there is a day of work, not ten minutes.

## Keep it whole

`cd service && npm ci && npm test` says whether everything still fits. For the full run it needs Google Chrome or Chromium, and ffmpeg (`sudo apt install ffmpeg`, or `TALK_IT_DONE_FFMPEG`
with the path of one). The tests take the names and the pages from the code: with another name for Just Rachel, with Sam and with the shopping list in, all of them passed. One test
counts the scenes: after a new name in `scenes.mjs`, change the numbers in `test/acts.test.mjs`.
