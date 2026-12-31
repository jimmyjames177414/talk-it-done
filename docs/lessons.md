# What we learned

Measured on one Echo Show 5 (2nd generation) and one PC, in December 2026. Your numbers will differ.

1. **A quiet voice near a fan is the hard case.** Our voice stood only 5 to 10 dB above a large fan. On 28 long test requests made to sound like that, Whisper `small.en` got 39 of 100 words wrong and Parakeet v2 got 24 wrong. Whisper also wrote fluent sentences that nobody had said.

2. **Changing the speech program helped. Cleaning the sound did not.** Noise reduction and cutting out the quiet parts brought nothing. Parakeet was also faster on seven real requests: 0.5 to 1.5 seconds instead of 1.6 to 6.9. It needs about 1.3 GB of memory and cannot be told names in advance.

3. **Test with sound from your own room.** On 90 computer-made sentences, half of them with echo and fan noise added, the two speech programs were almost equal: 80 and 79 exact. Our real, quieter sound showed the difference. Telling speakers apart was wrong only 2 to 4% of the time on made voices, and was no use on real recordings from the Show.

4. **People pause longer than you think.** Home Assistant ended a request after 0.7 seconds of silence, which cut people off in mid-thought. One real pause lasted 3.0 seconds. We now allow three seconds, five once somebody has spoken for more than 3.5 seconds, and count an "uh" as speech.

5. **Keep processor time free for listening.** While the PC was making videos, writing down one request took from 34 seconds to 3 minutes. With the video work held to 8 of 20 processors, 24 seconds of speech took 2.3 seconds.

6. **Speak long answers in pieces.** While the sound of an answer is still being made, the Show does not listen for its wake word, so nobody can break off one long piece. We send up to 220 characters at a time. An answer of 724 characters came in five pieces and took 56 seconds.

7. **A short silence is better than a second voice.** Our main voice needs 15 to 45 seconds to load, and a change of voice in between confused more than waiting did. The answer now waits up to a minute, and a small backup voice speaks only when the main one cannot come at all.

8. **Memory is tight on both sides.** With the voice and screen programs running, 89 of the Show's 974 MB were free. On the PC, the natural voice takes about 3 GB of memory and 4 GB on the graphics card, so it cannot share the card with a video maker.

9. **Draw only when something moves.** At rest our page went from 57 pictures a second to about one. The Show's processor load fell from 80 to 94% to 41 to 47%, and its chip from 71 to 55 °C.

10. **Write for an old browser.** We write the Show's pages for Chrome 118. By the public browser tables it lacks, for example, `light-dark()`, CSS anchor positioning, `Promise.withResolvers` and the newer `Set` methods. Load the page once and change it by calls, because loading it again flashed black in our test. Pictures the app takes of its screen are black where a video plays.

11. **Ask for a spoken yes before anything that cannot be undone.** That means deleting, publishing and writing to people. Of about five thousand real tool calls the rule would have stopped fewer than two hundred, so it rarely gets in the way. A yes counts once, for that one kind of action, for five minutes. It guards against words heard wrong. It does not prove who spoke.

12. **"It does not answer" is often the connection.** The Show takes one voice connection at a time, so a second computer that holds it looks like a broken Show. A reply without any sound can also leave it waiting for 30 seconds, so we send a tenth of a second of silence instead.

13. **Another voice in the room can hold the listening open.** In one real request a voice 28 dB fainter than the speaker's kept it going for 46 seconds instead of 8. Words more than 25 dB fainter than yours no longer count. A louder voice cannot be told apart from yours surely enough, so for that there is a tap on the Show.
