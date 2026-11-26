// All of Tidewind's sound, synthesized with WebAudio (no sound files): two engine voices (the Skerry's piston
// growl and the MiG's turbine, a whine over a filtered roar with a low afterburner rumble), wind that rises with
// airspeed, a stall horn, and short cues for gates, touchdowns, drops and crashes. The audio context starts on
// the first key press or click, as browsers require.

export function createCockpitSound() {
  let ctx = null;
  let nodes = null;

  function noiseBuffer(context, seconds) {
    const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < data.length; i += 1) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      data[i] = (seed / 0x7fffffff) * 2 - 1;
    }
    return buffer;
  }

  function build() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    ctx = new Context();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 500;
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineFilter.connect(engineGain).connect(master);
    const growl = ctx.createOscillator();
    growl.type = 'sawtooth';
    const beat = ctx.createOscillator();
    beat.type = 'square';
    const beatGain = ctx.createGain();
    beatGain.gain.value = 0.35;
    growl.connect(engineFilter);
    beat.connect(beatGain).connect(engineFilter);
    growl.start();
    beat.start();
    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuffer(ctx, 2);
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(master);
    wind.start();
    // The turbine: a whine that climbs with the spool, broadband roar through a low-pass, and reheat rumble.
    const whine = ctx.createOscillator();
    whine.type = 'triangle';
    const whineGain = ctx.createGain();
    whineGain.gain.value = 0;
    whine.connect(whineGain).connect(master);
    whine.start();
    const roar = ctx.createBufferSource();
    roar.buffer = noiseBuffer(ctx, 3);
    roar.loop = true;
    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'lowpass';
    roarFilter.frequency.value = 600;
    const roarGain = ctx.createGain();
    roarGain.gain.value = 0;
    roar.connect(roarFilter).connect(roarGain).connect(master);
    roar.start();
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 180;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0;
    roar.connect(rumbleFilter).connect(rumbleGain).connect(master);
    const horn = ctx.createOscillator();
    horn.type = 'square';
    horn.frequency.value = 415;
    const hornGain = ctx.createGain();
    hornGain.gain.value = 0;
    horn.connect(hornGain).connect(master);
    horn.start();
    nodes = { master, engineFilter, engineGain, growl, beat, windFilter, windGain, hornGain, whine, whineGain, roarFilter, roarGain, rumbleGain, noise: noiseBuffer(ctx, 1) };
  }

  /** A short enveloped tone or noise burst. */
  function blip({ frequency = 880, type = 'sine', duration = 0.15, level = 0.2, delay = 0, noise = false, cutoff = 2000 }) {
    if (!ctx || !nodes) return;
    const t = ctx.currentTime + delay;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    let source;
    if (noise) {
      source = ctx.createBufferSource();
      source.buffer = nodes.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      source.connect(filter).connect(gain);
    } else {
      source = ctx.createOscillator();
      source.type = type;
      source.frequency.value = frequency;
      source.connect(gain);
    }
    gain.connect(nodes.master);
    source.start(t);
    source.stop(t + duration + 0.05);
  }

  return {
    /** Starts or resumes audio; call from a user gesture. */
    unlock() {
      if (!ctx) build();
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    /** Follows the aircraft: voice ('prop' or 'jet'), rpm 0..1, reheat 0..1, airspeed m/s, stall 0..1, audibility. */
    update({ voice = 'prop', rpm, reheat = 0, airspeed, stall, running, audible, volume }) {
      if (!ctx || !nodes) return;
      const t = ctx.currentTime;
      const n = nodes;
      n.master.gain.setTargetAtTime(audible ? volume * 0.9 : 0, t, 0.08);
      n.growl.frequency.setTargetAtTime(34 + rpm * 92, t, 0.1);
      n.beat.frequency.setTargetAtTime(17 + rpm * 46, t, 0.1);
      n.engineFilter.frequency.setTargetAtTime(240 + rpm * 1500, t, 0.1);
      const jet = voice === 'jet';
      n.engineGain.gain.setTargetAtTime(running && !jet ? 0.05 + rpm * 0.16 : 0, t, 0.15);
      n.whine.frequency.setTargetAtTime(520 + rpm * 2300, t, 0.25);
      n.whineGain.gain.setTargetAtTime(running && jet ? 0.008 + rpm * rpm * 0.03 : 0, t, 0.25);
      n.roarFilter.frequency.setTargetAtTime(260 + rpm * 1500 + reheat * 900, t, 0.25);
      n.roarGain.gain.setTargetAtTime(running && jet ? 0.03 + rpm * rpm * 0.2 + reheat * 0.12 : 0, t, 0.3);
      n.rumbleGain.gain.setTargetAtTime(running && jet ? reheat * 0.5 : 0, t, 0.35);
      const rush = Math.min(1, airspeed / (jet ? 180 : 75));
      n.windGain.gain.setTargetAtTime(rush * rush * 0.22, t, 0.2);
      n.windFilter.frequency.setTargetAtTime(400 + rush * 1400, t, 0.2);
      const hornOn = stall > 0.55 && Math.floor(t * 4) % 2 === 0;
      n.hornGain.gain.setTargetAtTime(hornOn ? 0.05 : 0, t, 0.02);
    },
    cue(name) {
      if (name === 'gate') {
        blip({ frequency: 880, duration: 0.12, level: 0.16 });
        blip({ frequency: 1320, duration: 0.18, level: 0.14, delay: 0.09 });
      } else if (name === 'touchdown') {
        blip({ noise: true, cutoff: 900, duration: 0.25, level: 0.3 });
      } else if (name === 'crash') {
        blip({ noise: true, cutoff: 600, duration: 1.4, level: 0.6 });
        blip({ frequency: 55, type: 'sine', duration: 0.9, level: 0.5 });
      } else if (name === 'drop') {
        blip({ frequency: 330, type: 'triangle', duration: 0.2, level: 0.18 });
      } else if (name === 'warn') {
        blip({ frequency: 520, type: 'square', duration: 0.12, level: 0.08 });
      }
    },
  };
}
