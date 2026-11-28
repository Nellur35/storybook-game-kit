"""Generate the sample's short sound effects without recordings or dependencies."""

from math import exp, pi, sin
from pathlib import Path
from random import Random
from struct import pack
import wave

RATE = 22050
ROOT = Path(__file__).resolve().parents[1] / "assets" / "sounds"
noise = Random(37)


def tone(frequency, t):
    return sin(2 * pi * frequency * t)


def bell(t):
    return exp(-t * 7) * (.32 * tone(784, t) + .14 * tone(1568, t) + .06 * tone(1991, t))


def drum(t):
    return exp(-t * 17) * (.37 * tone(92, t) + .11 * tone(158, t) + .055 * noise.uniform(-1, 1))


def wind(t):
    return .13 * sin(pi * t / .55) ** 3 * (.7 * tone(130, t) + noise.uniform(-.4, .4))


def cheer(t):
    track = ((523, 0), (659, .088), (784, .176))
    return sum(.17 * tone(frequency, t - offset) * exp(-13 * (t - offset))
               for frequency, offset in track if t >= offset)


if __name__ == "__main__":
    ROOT.mkdir(parents=True, exist_ok=True)
    for effect, duration in ((bell, .68), (drum, .31), (wind, .55), (cheer, .61)):
        samples = [
            int(32767 * max(-1, min(1, effect(i / RATE) * min(1, i / 90, (duration * RATE - i) / 90))))
            for i in range(round(duration * RATE))
        ]
        with wave.open(str(ROOT / f"{effect.__name__}.wav"), "wb") as file:
            file.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            file.writeframes(pack(f"<{len(samples)}h", *samples))
