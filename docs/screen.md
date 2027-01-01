# The screen of the Show

`service/src/screen.mjs` keeps one page on an Echo Show that runs Kiosk Satellite. The PC opens every connection. The page is loaded once; after that the PC only calls
its functions, so nothing flashes. `scripts/demo` shows it in a browser.

| Swipe | What is there |
|---|---|
| Home | Your day in numbers ([my-day.md](my-day.md)), who waits for you, and the next meeting. With Just Rachel also [the time](#the-time-in-the-sky) and [a cow for each session at work](#the-home-with-the-highland-cows) |
| One to the left | The assistant, large. It comes by itself when the Show listens, thinks or speaks |
| Sessions | Your sessions, those that need you first. A tap shows one in full, with its buttons |
| Agents | How many agents run on the PC. Of each only a short title, and only when every word of it is on a list of harmless words |
| Videos | What `scripts/play-on-show` put on the shelf, for 14 days |
| Clock | A large clock and the date |

The cog, top right, has the assistants, with Just Rachel the colour of her cows, and Play everything: all that the one you picked can show, one after another. A page goes back to Home after a minute without a touch.

## The assistants

- **Just Rachel** lives with her highland cows, and plays short films when something happens. Both are films, a separate download ([films.md](films.md)). Without them she stands in her yard. She listens,
  thinks and speaks either way.
- **Line Rachel** is one white line that draws everything: her face, a coffee, a kite, a beagle. She needs no films. Put a finger on the line and pull.

The voice follows the one you pick, when the voice of this PC is `qwen0.6b-bright` or `qwen0.6b-line`.

A new one, or a new page: [make-it-yours.md](make-it-yours.md).

## The home with the highland cows

<img src="pictures/herd.gif" width="640" alt="Just Rachel, a highland cow and her calf in a pasture. At the fence cow after cow comes in, until twelve stand in a pile and a small sign says: and 2 more">

| What you see | What it is |
|---|---|
| The film behind the numbers | Rachel, a cow and her calf, 12 seconds that come round: by day from 7:00 to 16:30, in the evening to 19:30, then the night. It changes when the round is over |
| Something small, now and then | Every three to six minutes, once nobody has touched or said anything for a minute: she scratches the cow, brushes the hair out of its eyes, reads with it looking over her shoulder, or a bird rides on its horn |
| A cow at the fence | One for each session at work, up to seven beside each other. From eight on they pile up, up to twelve. Then a small sign says "and 3 more" |
| A cow with a bell | A session that waits for you. She rings it every few seconds |
| Nobody at the fence | No session is at work |

<img src="pictures/bird.gif" width="440" alt="Just Rachel's home: a bird lands on the horn of the cow and rides along">

- **At work** means that Claude is busy in it, or that a job of it runs in the background. **Waits** means that it needs you at the PC, or has a question open for your yes. An idle session has no cow. Agents have none
  either: they have a page of their own. The herd gets two numbers from the PC and never a name.
- "1 waits for you" counts only those that need you at the PC, so there can be a bell more. In a pile only the six in front can have a bell.
- **The colour** is under the cog: Ginger, Black, Cream, or a new one every day. It is kept in `~/.local/state/talk-it-done/cow.json`. Until all three films of a colour (day, evening, night) are on the Show, ginger stands in and the
  setting says "not here yet".
- **Without the films** she stands in her yard, at today's post of the sprint fence, and there is no herd and no colour to choose. In hours whose film is missing it is the yard too.
- A film runs behind the numbers all day. **How warm that makes a Show we have not measured.** If yours gets too warm, delete the folder `cow` of the films on the PC: then it is the yard again.
- The films behind it are played by `service/src/show/loops.js`. `herd.js` beside it says which one comes next, and draws the herd.

## A question with choices

In "Acts without a yes" a session's question comes up for a minute after it was read out, with its choices as big buttons. Later it stands there when you open that session. Tap one, or say "Computer, the second one". A page that rests
never shows it. One that does not fit with all its choices has no buttons, and says that it is answered at the PC. Which questions are not answered here: [safety.md](safety.md#questions-with-choices).

<img src="pictures/choices.png" width="560" alt="Line Rachel's page with the question: which database should the website use? Three big buttons with numbers: SQLite, Postgres, None yet">

## The time in the sky

<img src="pictures/clock.gif" width="640" alt="The home of Just Rachel with the time 12:04 PM large in the sky. A red pencil rubs out the 4 and draws a 5">

| What | How |
|---|---|
| The time | Large in the sky, as if drawn in coloured pencil. Twelve hours, with a small AM or PM |
| Every minute | A red pencil rubs out the digit that changes with its other end, and draws the new one. About three seconds |
| Every hour | A blue bird flies in with the pencil in its beak, sweeps the old time away and writes the new one. About six seconds |
| Under it | The next meeting: "3:30 PM" or "None left". From ten minutes before it, "in 5 min" on amber, then "now" for five minutes. Without meetings in [your day](my-day.md) it is the day: "Friday, January 1" |

- The time is the one of the PC.
- Nothing moves while she listens or speaks, under words or Settings, on another page, during a film over the whole page, or when the screen is asked for less motion. The right time simply stands there.
- With numbers older than 70 minutes the meeting is only a time again, and nothing counts down.
- In the page: `service/src/show/clock.js`, for the pasture and the yard. Each place is a small canvas, and only the new piece of a line is drawn into it. Between two minutes nothing runs. On one Echo Show 5 the turn of a
  minute ran at 45 pictures a second.

## A tap while it listens

A video in the room can keep the listening going. While the Show listens, a small line says what a tap anywhere on the page does. After the tap it says "Got your tap".

| Talk It Done runs in | The line says | What the tap does |
|---|---|---|
| WSL, on Windows | "Tap: pause the video" | It pauses all that plays on this PC, in any program that the media keys of Windows can steer. The room is quiet, you may speak on, and the request ends by itself after your last word |
| WSL, and nothing plays there, something plays on all the same, or Windows does not answer in four seconds | the same | The listening ends at once, with what you said so far |
| Linux itself | "Tap: stop listening" | The listening ends at once, with what you said so far |

- It only ever pauses. Nothing here starts a video again. What it asks Windows is how many programs play, never what.
- It counts once for each request. While the Show listens a tap opens nothing else and a swipe does nothing. Yes and No of an open question stay what they are, and then the line is not there.
- It works for a request into the [headset](headset.md) too, by a tap on the Show.
- A voice much fainter than yours, by more than 25 dB, does not keep the listening going in the first place.
- **The way:** `show/hold.js` sends the tap, `hold` in `service/src/desk.mjs` decides, and `service/src/media.mjs` asks `service/media/pause.ps1`, a small program for the PowerShell that Windows has. It runs only while somebody is listened to.

Tested in a browser and with pretend programs, not on a Show with this copy.

## Sessions

A button acts on the session as it stood there: if it has changed since, nothing is done and it says so. Yes, Stop and Reopen want your finger for a second, because a
drop of water taps too. All of them need Voice to be on.

## The talk

Each request gets a number and stands there with what became of it: sent, worked on, waiting, answered, or not done and why. One that was understood too late is not sent;
a tap sends it after all. Three minutes after its last word it is gone. "Ask", "Yes" and "No" on the page do what the same words do.

## What the page may do

It only tells what was tapped, and the PC checks each of these: fixed words, sessions that exist, nothing older than twelve seconds. Text from outside is always put in as
text. The password of the app stays in `~/.config/talk-it-done/screen.json`, for you alone.
