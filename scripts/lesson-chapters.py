"""Local analysis. Requires ffmpeg, numpy and pywhispercpp with HUB_WHISPER_MODEL."""
import json
import math
import os
import subprocess
import sys
import tempfile

import numpy as np


def media(path, *args):
    return subprocess.run(['ffmpeg', '-v', 'error', '-threads', '2', '-protocol_whitelist', 'file',
                           '-f', 'mov', '-i', path, '-t', '3600', *args, 'pipe:1'],
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True).stdout


def analyze(path):
    # Compare successive thumbnail frames. Ignore compression noise and cursor movements.
    raw = media(path, '-an', '-vf', 'fps=2,scale=96:54', '-pix_fmt', 'gray', '-f', 'rawvideo')
    frames = np.frombuffer(raw, np.uint8).reshape(-1, 96 * 54)
    if not len(frames):
        return []
    duration = len(frames) / 2
    gap = max(2, min(45, math.ceil(duration / 10)))
    cuts = {}
    for i in range(1, len(frames)):
        delta = np.abs(frames[i].astype(np.int16) - frames[i - 1])
        score = float(delta.mean())
        if score >= 0.14:
            second = (i + 1) // 2
            cuts[second] = max(score, cuts.get(second, 0))

    speech = []
    try:
        pcm = media(path, '-vn', '-ac', '1', '-ar', '16000', '-f', 's16le')
    except subprocess.CalledProcessError as error:
        if b'does not contain any stream' not in error.stderr:
            raise
        pcm = b''
    if pcm:
        samples = np.frombuffer(pcm, '<i2')
        # Locate speech onsets independently of transcript timestamps.
        blocks = samples[:len(samples) // 1600 * 1600].reshape(-1, 1600)
        levels = np.mean(np.abs(blocks), axis=1)
        active = np.flatnonzero(levels > 120)
        pauses = [int(i) / 10 for i in active[1:][np.diff(active) >= 9]]
        for onset in pauses:
            cuts[int(onset)] = 40
        model_path = os.environ.get('HUB_WHISPER_MODEL')
        if len(active) and model_path and os.path.isfile(model_path):
            from pywhispercpp.model import Model
            model = Model(model_path, n_threads=3, print_progress=False,
                          print_realtime=False, print_timestamps=False)
            # Keep short, separated phrases aligned even if Whisper merges them.
            offsets = [0]
            for onset in pauses:
                if onset - offsets[-1] >= (3 if duration < 60 else 24):
                    offsets.append(onset - .2)
            for left, right in zip(offsets, offsets[1:] + [len(samples) / 16000]):
                clip = samples[int(left * 16000):int(right * 16000)]
                segments = model.transcribe(clip.astype(np.float32) / 32768, language='ru',
                                            no_context=True, extract_probability=True, split_on_word=True, max_len=75)
                for segment in segments:
                    start = int(left + segment.t0 / 100 + (.2 if left else 0))
                    text = ' '.join(segment.text.split())
                    if segment.probability >= 0.88 and text and not text.startswith(('(', '[')):
                        if speech and start - speech[-1][0] >= gap:
                            cuts[start] = cuts.get(start, 0) + 10
                        speech.append((start, text))
    starts = [0]
    for second in sorted(cuts, key=cuts.get, reverse=True):
        if second < duration - 0.5 and all(abs(second - s) >= gap for s in starts):
            starts.append(second)
        if len(starts) >= 40:
            break
    starts.sort()
    result = []
    for i, start in enumerate(starts):
        end = starts[i + 1] if i + 1 < len(starts) else duration
        label = next((line for t, line in speech if start <= t < end), None)
        result.append(dict(seconds=start, title=(label or f'Сцена {i+1}')[:90]))
    return result if len(result) > 1 else []


with tempfile.NamedTemporaryFile(suffix='.mp4') as video:
    video.write(sys.stdin.buffer.read())
    video.flush()
    print(json.dumps(analyze(video.name), ensure_ascii=False))
