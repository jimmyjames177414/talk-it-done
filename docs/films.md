# The films of Just Rachel

Two things about Just Rachel are films: [her home with the highland cows](screen.md#the-home-with-the-highland-cows), and 43 short scenes, such as a king's cheer when a task is done, a coffee on the porch, a ride down the street on
a cow, all of them under the stars at night. **They are not in this repo, and nothing needs them.** Without them she stands in her yard, blinks, listens and speaks:

<img src="pictures/yard.png" width="480" alt="Just Rachel without the films: she stands at today's post of a fence in her yard, with the numbers of the day around her">

(`scripts/demo` brings three small ones of her home along, so that you can see it before you download anything. They are for the demo only.)

| | |
|---|---|
| Where | `~/.local/share/talk-it-done/scenes/<name>.mp4`, and the home in the folder `cow` there. Another folder: `TALK_IT_DONE_FILMS` |
| Names of the scenes | those in `SCENES` in `service/src/scenes.mjs`, such as `king.mp4`. Each one counts by itself: any number of them will do |
| Names of the home | those in `COW` there. `cow/dayginger.mp4` is the light and the colour: `day`, `evening` or `night`, and `ginger`, `black` or `cream`. `cow/scratchdayginger.mp4` is something small in it: `scratch`, `fringe`, `shoulder` or `bird` in front |
| Form | 960 x 454, H.264 (main profile, yuv420p, `+faststart`), sound, if any, inside as AAC, 2 to 20 seconds |
| Size | about 245 MB for the 58 of the download |
| Which are there | `scripts/doctor` counts them. A new or changed one goes to the Show by itself within a few minutes |

**They come as a separate download:** one file, `films.tar`, beside [the release `films-2`](https://github.com/jimmyjames177414/talk-it-done/releases/tag/films-2). It is not in the history of
this repo, because that would keep every old version for good.

```bash
mkdir -p ~/.local/share/talk-it-done/scenes
curl -fL https://github.com/jimmyjames177414/talk-it-done/releases/download/films-2/films.tar | tar -x -C ~/.local/share/talk-it-done/scenes
```

There are 58 in it. Five have sound: `king` and `or` say a few words, and `knock`, `clear` and `meeting` have effects. The Show plays it only while Voice is on.

What they are:

| How many | What |
|---|---|
| 37 | scenes: 22 for something that happens or while nothing does, 15 of the little town for a time of the day |
| 6 | long ones with the cow: `flick`, `flower`, `street`, `apple`, `book` and `call`. They come by like those of the town, and only with the ginger cow |
| 15 | her home with the ginger cows: day, evening and night, and four small things in each. **The black and the cream ones are still being made** and come with a later download. Until then ginger stands in for them |

The scene of the drive, `jeep`, is not in it: its car looks too much like a real make. The films are not under the MIT licence: [LICENSE-DRAWINGS.md](../LICENSE-DRAWINGS.md), which is in the file too.

**No room?** Delete what you do not want. The home needs all three lights of a colour, else the ginger ones stand in. With no `cow` folder at all it is the yard again, and the scenes still play.

## Your own

Any film with one of these names plays at that moment. The table in `service/src/scenes.mjs` says when each one comes: `king` when a task is done, `knock` when a session waits for you, `morning`
when the voice comes on, `coffee` some time by day while nothing happens. To bring one into the form:

```bash
ffmpeg -i mine.mov -t 10 -vf "scale=960:454:force_original_aspect_ratio=increase,crop=960:454,fps=30" \
  -c:v libx264 -profile:v main -pix_fmt yuv420p -c:a aac -movflags +faststart ~/.local/share/talk-it-done/scenes/king.mp4
```

They play with Just Rachel. Line Rachel draws her own.

A home of your own is three films, `cow/dayginger.mp4`, `cow/eveningginger.mp4` and `cow/nightginger.mp4`. Each has to end on the picture it begins with. The numbers and the herd keep their places, so leave
room for them where the ones of the download do: the sky for the numbers, a fence in the middle for the herd, a board at the right for the hours left.
