"""Speaks for Talk It Done in a voice that Piper does not have: Kokoro, Pocket TTS or Qwen3-TTS, over Wyoming on 127.0.0.1.

Two processes. The one Home Assistant talks to holds a small Piper voice, which always works. The other holds the better voice:
ending it is the only way to give a graphics card back whole, and it can crash or hang without an answer going unspoken.
Rather a pause than a second voice : while the better voice loads, or comes back after it broke, or is a little slower
than speech, an answer waits for it in silence. Piper speaks only when it cannot come: another program has the card, or it does not work.
What is spoken is never logged or written to a file: errors carry only their kind.
"""
import argparse, asyncio, glob, itertools, json, logging, os, queue, re, shutil, signal, struct, sys, threading, time
from functools import partial

import numpy as np

RATE = 24000                    # all three make this, and Piper is turned into it: an answer cannot change its rate half way
CHUNK = 2400                    # samples in one event, a tenth of a second
HERE = os.path.dirname(os.path.abspath(__file__))
HOLD = 60                       # seconds an answer waits for the better voice. Loading takes 15 to 45
CRAWL = 2.5                     # a pace over this is too long to wait for: 10 seconds of speech would take 25
WARM = 'Good morning. This is a short sentence to get ready.'
LOG = logging.getLogger('voice')
MARK = re.compile('[\U000E0000-\U000E007F]+')      # the name of a voice in front of a text, see marked() in voices.mjs
def pcm(a):                     # turned up, a few peaks would be cut off: above .7 they are bent instead
    b = np.abs(a); return (np.sign(a) * np.where(b > .7, .7 + .3 * np.tanh((b - .7) / .3), b) * 32767).astype('<i2').tobytes()
quiet = lambda s: np.zeros(int(RATE * s), 'float32')


# ---- The process with the better voice ----
def sentences(text):
    from sentence_stream import SentenceBoundaryDetector
    d = SentenceBoundaryDetector()
    return [s for s in (*d.add_chunk(text), d.finish()) if s.strip()]


def kokoro(o):
    from kokoro_onnx import Kokoro
    import onnxruntime as rt
    so = rt.SessionOptions(); so.intra_op_num_threads = 8                       # one for every core is slower while others work too
    k = Kokoro.from_session(rt.InferenceSession(os.path.join(o.models, 'kokoro-v1.0.onnx'), so, providers=['CPUExecutionProvider']), os.path.join(o.models, 'voices-v1.0.bin'))
    def say(text):
        for i, s in enumerate(sentences(text)):
            if i: yield quiet(.3)                       # it cuts the silence off both ends
            yield k.create(s, voice=o.voice, lang='en-gb' if o.voice[0] == 'b' else 'en-us')[0]
    return say


def pocket(o):
    from pocket_tts import TTSModel
    m = TTSModel.load_model(); state = m.get_state_for_audio_prompt(o.voice)
    return lambda text: (np.asarray(a).reshape(-1) for a in m.generate_audio_stream(state, text))


def qwen(o):
    import torch
    from faster_qwen3_tts import FasterQwen3TTS
    m = FasterQwen3TTS.from_pretrained(f'Qwen/Qwen3-TTS-12Hz-{o.model}-Base')
    known = {}
    def ref(voice):                                     # the voice, and the words it says there
        if voice not in known:
            flac = os.path.join(HERE, f'{voice}.flac'); said = open(os.path.join(HERE, f'{voice}.txt'), encoding='utf-8').read().strip()
            if not said or not os.path.getsize(flac): raise ValueError('an empty recording')
            known[voice] = flac, said
        return known[voice]
    ref(o.voice)
    def speak(text, voice):
        flac, said = ref(voice)
        torch.manual_seed(101)                          # the same every time, so the voice does not wander between answers
        for a, _, _ in m.generate_voice_clone_streaming(text=text, language='English', ref_audio=flac,
                                                        ref_text=said, chunk_size=8, max_new_tokens=50 + 2 * len(text)):
            yield np.asarray(a, 'float32').reshape(-1)
    def say(text, voice=None):
        begun = False
        if voice and voice != o.voice:
            try:
                for a in speak(text, voice): begun = True; yield a
                return
            except Exception:
                if begun: raise                         # half a sentence in one voice is not finished in another
        yield from speak(text, o.voice)
    return say


def worker(o):
    out = os.fdopen(os.dup(1), 'wb'); null = os.open(os.devnull, os.O_WRONLY)
    os.dup2(null, 1); os.dup2(null, 2)                  # the libraries print, and some of what they print is the text
    def send(kind, data=b''): out.write(kind + struct.pack('<I', len(data)) + data); out.flush()
    jobs, stopped = queue.Queue(), [0]
    def listen():
        for line in sys.stdin:
            m = json.loads(line)
            if 'stop' in m: stopped[0] = m['stop']
            else: jobs.put(m)
        os._exit(0)                                     # the other process is gone
    threading.Thread(target=listen, daemon=True).start()
    try:
        say = {'kokoro': kokoro, 'pocket': pocket, 'qwen': qwen}[o.engine](o)
        for _ in range(2): t = time.time(); n = sum(len(a) for a in say(WARM)); took = time.time() - t     # the first one is slow
        send(b'R', json.dumps({'pace': took * RATE / max(n, 1)}).encode())
    except Exception as e: send(b'X', f'{type(e).__name__}: {e}'[:300].encode()); os._exit(1)
    while True:
        m = jobs.get()
        try:
            for a in say(m['text'], *([m['voice']] if m.get('voice') else [])):
                if stopped[0] >= m['id']: break
                send(b'A', pcm(a * o.gain))
            send(b'E')
        except Exception as e: send(b'X', type(e).__name__.encode())


# ---- The graphics card, which other programs need more ----
def others(mine):
    """Does another program on this Linux work with the card? nvidia-smi names none under WSL, but each has this device open and CUDA loaded: a browser
    has only the device, and needs little. One that was given an empty stand-in there (it is to run without the card) does not count."""
    try: card = os.stat('/dev/dxg').st_rdev
    except OSError: return False
    for d in glob.glob('/proc/[0-9]*/fd'):
        pid = d.split('/')[2]
        if int(pid) in mine: continue
        try:
            if any(os.readlink(f'{d}/{f}') == '/dev/dxg' and os.stat(f'{d}/{f}').st_rdev == card for f in os.listdir(d)) and open(f'/proc/{pid}/comm').read().strip() != 'nvidia-smi' and 'libcuda' in open(f'/proc/{pid}/maps').read(): return True
        except OSError: pass
    return False


async def free_mb():
    smi = '/usr/lib/wsl/lib/nvidia-smi'
    try: p = await asyncio.create_subprocess_exec(smi if os.path.exists(smi) else 'nvidia-smi', '--query-gpu=memory.free', '--format=csv,noheader,nounits', stdout=-1, stderr=-3)
    except OSError: return 0                            # no such card here
    try: return int((await asyncio.wait_for(p.communicate(), 10))[0].split()[0])
    except (asyncio.TimeoutError, ValueError, IndexError):
        if p.returncode is None: p.kill()
        return 0


def ram_mb(): return next(int(l.split()[1]) for l in open('/proc/meminfo') if l.startswith('MemAvailable')) // 1024     # loading takes about 3 GB of it


def disk_mb():
    try: return shutil.disk_usage('/mnt/c').free >> 20
    except OSError: return 1 << 30


async def spare_mb():
    """What Windows can still give to programs before its page file on C: has to grow. 0 when it does not say."""
    try:
        p = await asyncio.create_subprocess_exec('/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe', '-NoProfile', '-NonInteractive', '-Command',
            '$q=Get-CimInstance Win32_PerfRawData_PerfOS_Memory; [int](($q.CommitLimit-$q.CommittedBytes)/1MB)', stdin=-3, stdout=-1, stderr=-3)
        try: return int((await asyncio.wait_for(p.communicate(), 15))[0])
        finally:
            if p.returncode is None: p.kill()
    except (OSError, ValueError, asyncio.TimeoutError): return 0


async def c_full(free, both):
    """Windows keeps what this voice holds, up to 3.5 GB, in its page file. That only costs room on C: when the file has to grow, and a full C: stops
    everything there. That file can be 20 GB with 5 GB to spare, and a full drive alone then keeps the voice away without a reason. So with less than
    free on C:, what counts is that and the spare memory together."""
    d = disk_mb()
    return d < 150 or (d < free and d + await spare_mb() < both)


class Better:
    """The better voice, when it is there. state is for people and for scripts/speech, which reads it as the voice's version."""
    def __init__(self, o): self.o, self.now, self.p, self.id, self.last, self.not_before, self.slow_until, self.loading, self.lock, self.wanted, self.crawls, self.why = o, 'resting', None, 0, time.time(), 0, 0, None, asyncio.Lock(), False, False, None

    @property
    def state(self): return 'too slow' if self.now == 'ready' and time.time() < self.slow_until else self.now

    def slow(self, pace):
        self.slow_until, self.crawls = time.time() + 60, pace > CRAWL
        LOG.info('%s takes %.1f times as long as speech right now: for a minute %s', self.o.name, pace, 'Piper speaks' if self.crawls else 'each part is made whole before it is said')

    @property
    def speaks(self): return self.now == 'ready' and not (self.state == 'too slow' and self.crawls)

    async def short(self):
        """What there is too little of to load it, or None."""
        if await asyncio.to_thread(others, {os.getpid()}): return 'another program works with the graphics card'
        if (n := await free_mb()) < self.o.need: return f'the graphics card has {n} MB free'
        if (n := ram_mb()) < 3500: return f'this Linux has {n} MB of memory free'
        if await c_full(1500, 4000): return f'drive C: has {disk_mb()} MB free and Windows little memory to spare'

    async def start(self):
        self.p, self.frames, self.skip, self.wanted = await asyncio.create_subprocess_exec(*self.o.command, stdin=-1, stdout=-1), asyncio.Queue(), 0, False
        async def read(out, to):                        # on its own, so a listener who leaves cannot leave half a frame behind
            try:
                while True: kind, n = struct.unpack('<cI', await out.readexactly(5)); to.put_nowait((kind, await out.readexactly(n)))
            except asyncio.IncompleteReadError: to.put_nowait((b'Q', b'it ended'))
        self.reading = asyncio.create_task(read(self.p.stdout, self.frames))

    async def frame(self, seconds):
        while True:
            kind, data = await asyncio.wait_for(self.frames.get(), seconds)
            if not self.skip or kind == b'Q': return kind, data
            if kind != b'A': self.skip -= 1             # the end of one that was broken off

    def send(self, m): self.p.stdin.write((json.dumps(m) + '\n').encode())

    async def drop(self, state, why=''):
        p, self.p, self.now = self.p, None, state
        if p:
            if p.returncode is None: p.kill()
            await p.wait()
        LOG.info('%s: %s%s', self.o.name, state, f' ({why})' if why else '')

    def wake(self):
        if self.p is None and not self.loading and time.time() >= self.not_before: self.loading = asyncio.create_task(self.load())

    async def load(self):
        t = time.time(); self.now = 'loading'
        try:
            if self.o.need:
                why, was = await self.short(), self.why; self.why = why and re.sub(r'\d+', '', why)
                if why:
                    self.now = 'card busy'
                    if self.why != was: LOG.info('%s cannot load, Piper speaks: %s', self.o.name, why)
                    return
            await self.start()
            kind, data = await self.frame(240)
            if self.wanted: return await self.drop('card busy', self.wanted)
            if kind != b'R': LOG.warning('%s did not load: %s', self.o.name, data.decode()); self.not_before = time.time() + 60; return await self.drop('failed')
            if (pace := json.loads(data)['pace']) > 1: self.slow(pace)
            self.last, self.now = time.time(), 'ready'; LOG.info('%s is ready after %.0f seconds', self.o.name, time.time() - t)
        except Exception as e:
            LOG.warning('%s did not load: %s', self.o.name, type(e).__name__); self.not_before = time.time() + 60; await self.drop('failed')
        finally: self.loading = None

    async def say(self, text, voice=None):
        async with self.lock:
            if self.now != 'ready': raise RuntimeError(self.now)
            self.id += 1; self.last = t = time.time(); made, over = 0, False
            try:
                self.send({'id': self.id, 'text': text, **({'voice': voice} if voice else {})})
                while True:
                    kind, data = await self.frame(15 if self.o.need else 4 + len(text) / 25)      # rather a pause than a second voice
                    if kind != b'A': over = kind != b'Q'; break
                    made += len(data) / 2 / RATE
                    yield data
                if kind != b'E' or not made: raise RuntimeError(data.decode() or 'no sound')
                if time.time() - t > made + 2: self.slow((time.time() - t) / made)
            except (GeneratorExit, asyncio.CancelledError):                     # the listener left
                if not over: self.skip += 1; self.send({'stop': self.id})
                raise
            except Exception as e:
                if not over: await self.drop('failed')  # it hangs or is gone
                raise RuntimeError(str(e) if type(e) is RuntimeError else type(e).__name__) from None
            finally: self.last = time.time()

    async def watch(self):
        """Gives the card back when another program wants it, or the memory or C: runs out, or nothing was said for a while.
        With --rest 0 it stays, and comes back by itself: else the first answer after a rest is in Piper's voice. With --hours only then."""
        def stays(): t = time.localtime(); return not self.o.rest and (not self.o.hours or self.o.hours[0] <= t.tm_hour + t.tm_min / 60 < self.o.hours[1])
        for turn in itertools.count(1):
            await asyncio.sleep(3)
            try:
                if self.p is None:
                    if stays() and turn * 3 % self.o.again < 3: self.wake()
                    continue
                if self.p.returncode is not None and not self.loading: await self.drop('failed'); continue
                if not self.o.need: continue
                why = 'another program works with the graphics card' if await asyncio.to_thread(others, {os.getpid(), self.p.pid}) else 'this Linux is out of memory' if ram_mb() < 1000 else \
                    'the graphics card is full' if turn % 5 == 0 and self.now == 'ready' and await free_mb() < 300 else 'drive C: and the memory of Windows are full' if turn % 10 == 0 and await c_full(900, 900) else None
                if why:
                    if self.loading: self.wanted = why; self.p.kill(); continue
                    async with self.lock: await self.drop('card busy', why)
                elif not stays() and self.now == 'ready' and time.time() - self.last > (self.o.rest or 600):
                    async with self.lock: await self.drop('resting')
            except Exception as e: LOG.warning('the watch: %s', type(e).__name__)


# ---- The process Home Assistant talks to ----
class Piper:
    def __init__(self, path):
        from piper_tts import PiperVoice
        self.v, self.lock = PiperVoice.load(path), asyncio.Lock()

    def make(self, text):
        a = np.concatenate([c.audio_float_array for c in self.v.synthesize(text)] or [quiet(0)]); n = round(len(a) * RATE / self.v.config.sample_rate)
        return pcm(np.fft.irfft(np.fft.rfft(a), n) * (n / len(a))) if len(a) else b''

    async def say(self, text):
        for i, s in enumerate(sentences(text)):
            async with self.lock: a = await asyncio.to_thread(self.make, s)
            yield (pcm(quiet(.2)) if i else b'') + a


class Hush:                        # a reply without a word in it: the Echo has to be given a sound, or it waits for one for 30 seconds and hears nobody
    async def say(self, text): yield pcm(quiet(.1))


class Still:                       # what is heard while an answer waits
    async def say(self): yield pcm(quiet(.25))


async def given(parts):
    for a in parts: yield a


def parser():
    p = argparse.ArgumentParser(); a = p.add_argument
    a('--engine', choices=['kokoro', 'pocket', 'qwen'], required=True); a('--voice', required=True); a('--name', required=True); a('--model', default='')
    a('--models', default=''); a('--piper', required=True); a('--port', type=int, default=10200); a('--gain', type=float, default=1)
    a('--need', type=int, default=0, help='MB of graphics memory it takes; 0 is a voice that needs no card'); a('--rest', type=float, default=600, help='seconds without a word until it gives the card back; 0: it stays')
    a('--hours', type=lambda h: [float(x) for x in h.split('-')], help='with --rest 0: it stays only then, like 6.75-23.25; else ten minutes')
    a('--again', type=float, default=120, help='with --rest 0: seconds between two tries to come back')
    a('--follow', default='', help='the voice follows the assistant on the Show: rachel=rachel,line=line'); a('--choice', default='', help='the file that says which assistant')
    a('--worker', action='store_true'); a('--pretend', help='for the tests: a program to run as the better voice')
    return p


async def serve(o):
    from sentence_stream import SentenceBoundaryDetector
    from wyoming.audio import AudioChunk, AudioStart, AudioStop
    from wyoming.error import Error
    from wyoming.info import Attribution, Describe, Info, TtsProgram, TtsVoice
    from wyoming.server import AsyncEventHandler, AsyncTcpServer
    from wyoming.tts import Synthesize, SynthesizeChunk, SynthesizeStart, SynthesizeStop, SynthesizeStopped

    o.command = [sys.executable, o.pretend] if o.pretend else [sys.executable, os.path.abspath(__file__), *sys.argv[1:], '--worker']
    piper, better = await asyncio.to_thread(Piper, o.piper), Better(o)

    theirs = dict(x.split('=') for x in o.follow.split(',') if x) if o.engine == 'qwen' else {}
    if o.voice not in theirs.values(): theirs = {}      # the user chose another voice by hand: that one it is
    def whose(said):
        """The voice for one answer: the one the text was written for, else the assistant's that is chosen now, else the one it was started with."""
        if said in theirs.values(): return said
        try:
            with open(o.choice, encoding='utf-8') as f: return theirs[json.load(f)['id']]
        except (OSError, ValueError, KeyError, TypeError): return o.voice

    # It goes by the name of Piper: Home Assistant and scripts/speech know it by that, so nothing has to change there
    def info():
        by = Attribution(name=o.engine, url='')
        return Info(tts=[TtsProgram(name='piper', description='Talk It Done\'s voice', attribution=by, installed=True, version='1', supports_synthesize_streaming=True,
            voices=[TtsVoice(name=o.name, description=o.name, attribution=by, installed=True, version=better.state, languages=['en_US'])])])

    class Handler(AsyncEventHandler):
        def __init__(self, *a): super().__init__(*a); self.streaming, self.text, self.job = False, None, None

        async def handle_event(self, event):
            if Describe.is_type(event.type): await self.write_event(info().event())
            elif SynthesizeStart.is_type(event.type): self.streaming, self.split = True, SentenceBoundaryDetector(); self.begin(True)
            elif SynthesizeChunk.is_type(event.type) and self.streaming:
                for s in self.split.add_chunk(self.bare(SynthesizeChunk.from_event(event).text)): self.text.put_nowait(s)
            elif SynthesizeStop.is_type(event.type) and self.streaming: self.text.put_nowait(self.split.finish()); self.text.put_nowait(None); self.streaming = False
            elif Synthesize.is_type(event.type) and not self.streaming:             # in a stream it repeats the whole text, for old servers
                self.begin(False); self.text.put_nowait(self.bare(Synthesize.from_event(event).text)); self.text.put_nowait(None)
            return True

        def begin(self, stream):
            self.text, before, self.said = asyncio.Queue(), self.job, []
            self.job = asyncio.create_task(self.speak(self.text, stream, before, self.said))

        def bare(self, text):
            if not self.said and (m := MARK.search(text)): self.said.append(''.join(chr(ord(c) - 0xE0000) for c in m[0]))
            return MARK.sub('', text)

        async def disconnect(self):
            if self.job: self.job.cancel()

        async def groups(self, text):
            """What is there already, up to about 250 letters at once: a voice sounds best when it sees where the text goes."""
            last = False
            while not last:
                s = await text.get()
                if s is None: return
                await asyncio.sleep(.02)
                parts = sentences(' '.join(s.split()))
                while not text.empty():
                    if (s := text.get_nowait()) is None: last = True; break
                    parts += sentences(' '.join(s.split()))
                group = ''
                for s in parts:
                    if group and len(group) + len(s) > 250: yield group; group = ''
                    group = f'{group} {s}'.strip()
                if group: yield group

        async def speak(self, text, stream, before, said):
            if before: await asyncio.wait([before])
            fmt = dict(rate=RATE, width=2, channels=1); first = True; to = None; tries = 2
            async def play(sound):
                nonlocal first
                try:
                    async for data in sound:
                        if first: await self.write_event(AudioStart(**fmt).event()); first = False
                        for i in range(0, len(data), CHUNK * 2): await self.write_event(AudioChunk(audio=data[i:i + CHUNK * 2], **fmt).event())
                finally: await sound.aclose()
            async def calm(job):                        # silence, as long as the job takes, so that the Echo does not think the answer is over
                job = asyncio.ensure_future(job)
                try:
                    while not (await asyncio.wait([job], timeout=.25))[0]: await play(Still().say())
                    return job.result()
                finally: job.cancel()
            async def there():
                t = time.time()
                while better.loading and time.time() - t < HOLD: await asyncio.sleep(.1)
                return better.speaks
            async def whole(sound): return [a async for a in sound]
            try:
                better.wake()
                async for words in self.groups(text):
                    if not any(c.isalnum() for c in words): await play(Hush().say(words)); continue
                    if not first: await self.write_event(AudioChunk(audio=pcm(quiet(.25)), **fmt).event())
                    if theirs and not to: to = whose(said[0] if said else '')      # once: one answer keeps one voice
                    while tries and await calm(there()):
                        sound = better.say(words, to)
                        try:
                            if better.state == 'too slow': sound = given(await calm(whole(sound)))
                            await play(sound); break
                        except RuntimeError as e: tries -= 1; better.wake(); LOG.warning('%s broke (%s): %s', o.name, e, 'once more' if tries else 'Piper says it')
                    else: tries = 0; await play(piper.say(words))
                if first: await self.write_event(AudioStart(**fmt).event())
                await self.write_event(AudioStop().event())
                if stream: await self.write_event(SynthesizeStopped().event())
            except OSError: pass                        # the listener left
            except Exception as e:
                LOG.error('could not speak: %s', type(e).__name__)
                try: await self.write_event(Error(text='could not speak', code=type(e).__name__).event())
                except OSError: pass

    server = AsyncTcpServer('127.0.0.1', o.port)
    better.wake(); watch = asyncio.create_task(better.watch())
    LOG.info('%s on port %s', o.name, o.port)
    end, loop = asyncio.Event(), asyncio.get_running_loop()
    for s in (signal.SIGTERM, signal.SIGINT): loop.add_signal_handler(s, end.set)
    run = asyncio.create_task(server.run(partial(Handler)))
    await asyncio.wait([run, asyncio.create_task(end.wait())], return_when=asyncio.FIRST_COMPLETED)
    watch.cancel()
    if better.p: better.p.kill(); await better.p.wait()
    if run.done(): run.result()                         # the port is taken: say so


if __name__ == '__main__':
    o = parser().parse_args()
    if o.worker: worker(o)
    else:
        logging.basicConfig(level=logging.INFO, format='%(message)s')
        asyncio.run(serve(o))
