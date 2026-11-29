"""Generate the local audition audio and exact phoneme timestamps together."""
import argparse
import ctypes as c
from ctypes.util import find_library
import json
import math
from pathlib import Path
import struct
import wave


SAMPLES = (
    ("bold", "Maybe. Very bold. Try blue."),
    ("think", "Think first, then show me."),
    ("greeting", "Hey there. Good to see you."),
    ("welcome", "Welcome in. Have a look around."),
    ("question", "What would you like to try?"),
    ("whisper", "Shh. I know a little secret."),
    ("thankyou", "Thanks for stopping by today."),
    ("doubt", "Really? Are you sure about that?"),
    ("choice", "Do you prefer silver or gold?"),
    ("price", "That would be five copper coins."),
    ("farewell", "See you soon. Take care out there."),
    ("surprise", "Whoa! Where did you find that?"),
)


class EventId(c.Union):
    _fields_ = [("number", c.c_int), ("name", c.c_char_p), ("phoneme", c.c_char * 8)]


class Event(c.Structure):
    _fields_ = [
        ("kind", c.c_int), ("identifier", c.c_uint), ("text_position", c.c_int),
        ("length", c.c_int), ("audio_position", c.c_int), ("sample", c.c_int),
        ("user_data", c.c_void_p), ("id", EventId),
    ]


Callback = c.CFUNCTYPE(c.c_int, c.POINTER(c.c_short), c.c_int, c.POINTER(Event))


def generate_service_bell(output):
    settings_path = Path(__file__).resolve().parents[1] / "src" / "speech" / "serviceBell.json"
    settings = json.loads(settings_path.read_text())
    with wave.open(str(output / (settings["sample"] + ".wav")), "rb") as reply:
        params = reply.getparams()
        rate = reply.getframerate()
        voice = reply.readframes(reply.getnframes())
    chime = bytearray()
    for i in range(round(rate * settings["lead"])):
        t = i / rate
        envelope = min(1, t / 0.002) * min(1, (settings["lead"] - t) / 0.032)
        tone = sum(level * math.sin(math.tau * pitch * t) * math.exp(-decay * t)
                   for level, pitch, decay in ((0.24, 1480, 12), (0.15, 2360, 18), (0.052, 3211, 41)))
        chime.extend(struct.pack("<h", round(32767 * envelope * tone)))
    with wave.open(str(output / "service-bell.wav"), "wb") as wav:
        wav.setparams(params)
        wav.writeframes(chime + voice)


def generate(library, data, output):
    engine = c.CDLL(library)
    engine.espeak_Initialize.argtypes = (c.c_int, c.c_int, c.c_char_p, c.c_int)
    engine.espeak_SetSynthCallback.argtypes = (Callback,)
    engine.espeak_SetVoiceByName.argtypes = (c.c_char_p,)
    engine.espeak_Synth.argtypes = (
        c.c_char_p, c.c_size_t, c.c_uint, c.c_int, c.c_uint, c.c_uint, c.c_void_p, c.c_void_p,
    )
    rate = engine.espeak_Initialize(2, 0, data, 0x8003)
    if rate <= 0 or engine.espeak_SetVoiceByName(b"en-us+m3") != 0:
        raise RuntimeError("Could not initialize the eSpeak NG voice")
    engine.espeak_SetParameter(1, 152, 0)  # words per minute
    engine.espeak_SetParameter(3, 44, 0)  # pitch

    output.mkdir(parents=True, exist_ok=True)
    output_assets = []
    for name, text in SAMPLES:
        audio = bytearray()
        marks = []

        @Callback
        def collect(samples, count, events):
            if samples and count > 0:
                audio.extend(c.string_at(samples, count * c.sizeof(c.c_short)))
            i = 0
            while events[i].kind:
                event = events[i]
                if event.kind == 7:
                    marks.append((event.audio_position, event.id.phoneme.decode("utf-8")))
                i += 1
            return 0

        engine.espeak_SetSynthCallback(collect)
        message = text.encode("utf-8")
        if engine.espeak_Synth(message, len(message) + 1, 0, 1, 0, 1, None, None) != 0:
            raise RuntimeError(f"Speech synthesis failed for {name}")
        if not audio or not marks:
            raise RuntimeError(f"Speech synthesis returned no audio or timing marks for {name}")

        # Give the avatar a short intake beat before the first consonant.
        lead = 0.105
        lead_samples = round(rate * lead)
        with wave.open(str(output / (name + ".wav")), "wb") as wav:
            wav.setparams((1, 2, rate, 0, "NONE", "not compressed"))
            wav.writeframes(b"\0" * (lead_samples * 2) + audio)
        duration = (lead_samples + len(audio) // 2) / rate
        output_assets.append({
            "id": name,
            "text": text,
            "audio": "/speech/" + name + ".wav",
            "duration": round(duration, 4),
            "phonemes": [[round(lead_samples / rate + ms / 1000, 4), ipa] for ms, ipa in marks],
        })

    (output / "samples.json").write_text(json.dumps(output_assets, indent=2, ensure_ascii=False) + "\n")
    generate_service_bell(output)
    engine.espeak_Terminate()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--library", default=find_library("espeak-ng"))
    parser.add_argument("--data", type=Path, help="Directory containing espeak-ng-data")
    parser.add_argument(
        "--output", type=Path, default=Path(__file__).resolve().parents[1] / "public" / "speech",
    )
    args = parser.parse_args()
    if not args.library:
        parser.error("Provide the path to libespeak-ng with --library")
    generate(args.library, str(args.data).encode() if args.data else None, args.output)
