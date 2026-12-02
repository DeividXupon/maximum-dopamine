const packAudio = (() => {
  const Engine = window.AudioContext || window.webkitAudioContext;
  const clips = {
    tear: { volume: 0.24 },
    sparkle: { volume: 0.34 },
    pop: { volume: 0.42 },
    scratch: { volume: 0.19, revealDuration: 0.45 },
    victory: { volume: 0.36 },
    music: { volume: 0.05 },
  };
  const gestures = { tear: {}, scratch: {} };
  const pending = new Map();
  const idleDelay = 105;
  const attack = 0.012;
  let context;
  let musicVoice;
  let musicOffset = 0;
  let tearDownload = Engine ? download("tear") : null;

  function sourceFor(clip, volume, loop = false, offset = 0) {
    const source = context.createBufferSource();
    const gain = context.createGain();
    const time = context.currentTime;
    source.buffer = clip.buffer;
    source.loop = loop;
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    source.connect(gain);
    gain.connect(context.destination);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    if (!loop && clip.revealDuration) {
      const end = time + clip.revealDuration;
      gain.gain.setValueAtTime(volume, end - 0.045);
      gain.gain.linearRampToValueAtTime(0, end);
      source.start(time, 0, clip.revealDuration);
    } else {
      source.start(time, offset);
    }
    return { source, gain, volume, startedAt: time };
  }

  function syncMusic() {
    const clip = clips.music;
    if (document.hidden) {
      if (musicVoice) {
        musicOffset = (musicOffset + context.currentTime - musicVoice.startedAt) % clip.buffer.duration;
        musicVoice.source.stop();
        musicVoice = undefined;
      }
    } else if (!musicVoice && context?.state === "running" && clip.buffer) {
      musicVoice = sourceFor(clip, clip.volume, true, musicOffset);
    }
  }

  function flush() {
    const now = performance.now();
    for (const [name, { volume, expires }] of pending) {
      if (document.hidden || expires < now) {
        pending.delete(name);
      } else if (context.state === "running" && clips[name].buffer) {
        pending.delete(name);
        sourceFor(clips[name], volume);
      }
    }
    syncMusic();
  }

  async function download(name) {
    try {
      const response = await fetch(`assets/audio/${name}.mp3?v=custom-sfx`);
      return response.ok ? await response.arrayBuffer() : null;
    } catch {
      return null;
    }
  }

  async function load(name, clip) {
    try {
      const bytes = await (name === "tear" ? tearDownload : download(name));
      if (name === "tear") tearDownload = null;
      if (!bytes) return;
      clip.buffer = await context.decodeAudioData(bytes);
      flush();
    } catch {
      // A missing or unsupported clip leaves the interaction silent.
    }
  }

  function unlock(event) {
    if (!Engine || !event.isTrusted || context?.state === "running") return;
    try {
      if (!context) {
        context = new Engine();
        context.addEventListener("statechange", flush);
        for (const [name, clip] of Object.entries(clips)) void load(name, clip);
      }
      context.resume().then(flush, () => {});
    } catch {
      // Browser audio restrictions must not interrupt play.
    }
  }

  function play(name, volume = clips[name].volume) {
    if (!context || document.hidden) return;
    pending.set(name, { volume, expires: performance.now() + 250 });
    flush();
  }

  function stop(name) {
    const gesture = gestures[name];
    clearTimeout(gesture.timer);
    gesture.timer = undefined;
    if (!gesture.voice) return;
    const { source, gain, volume, startedAt } = gesture.voice;
    gesture.voice = null;
    const time = context.currentTime;
    gain.gain.cancelScheduledValues(time);
    gain.gain.setValueAtTime(volume * Math.min(1, (time - startedAt) / attack), time);
    gain.gain.linearRampToValueAtTime(0, time + 0.035);
    source.stop(time + 0.035);
  }

  function move(name) {
    if (context?.state !== "running" || document.hidden || !clips[name].buffer) return;
    const gesture = gestures[name];
    gesture.lastMove = performance.now();
    if (!gesture.voice) gesture.voice = sourceFor(clips[name], clips[name].volume, true);
    if (gesture.timer !== undefined) return;
    function checkIdle() {
      const remaining = idleDelay - (performance.now() - gesture.lastMove);
      if (remaining > 0) gesture.timer = setTimeout(checkIdle, remaining);
      else stop(name);
    }
    gesture.timer = setTimeout(checkIdle, idleDelay);
  }

  for (const type of ["pointerdown", "pointerup", "touchend", "keydown", "click"]) {
    document.addEventListener(type, unlock, { capture: true, passive: true });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      pending.clear();
      stop("tear");
      stop("scratch");
    } else if (context && context.state !== "running") {
      context.resume().then(flush, () => {});
    }
    syncMusic();
  });

  return { move, stop, play };
})();
