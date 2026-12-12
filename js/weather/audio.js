// Step 4 (F7): suara cuaca prosedural (WebAudio), tanpa berkas audio.
//   - Hujan: noise putih 2 s berulang → highpass 400 Hz → lowpass (luar 7 kHz / dalam kamar 900 Hz, teredam dinding)
//     → gain (kepadatan hujan × volume).
//   - Guntur: noise coklat (Brown) 5 s → lowpass ±200 Hz → amplop gain; DIJADWALKAN jarak / 343 s setelah kilat.
// AudioContext baru dibuat setelah gesture pertama pengguna (kebijakan autoplay browser): sebelum itu semua panggilan
// aman tetapi diam.

export function thunderDelay(distanceM, speed = 343) { return Math.max(0, distanceM) / speed; }

export function createWeatherAudio({ A }) {
    let ctx = null, n = null;
    const st = { created: false, thunders: 0, lastThunder: null };

    function noiseBuffer(c, seconds, brown) {
        const len = Math.floor(c.sampleRate * seconds);
        const buf = c.createBuffer(1, len, c.sampleRate);
        const d = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
            const w = Math.random() * 2 - 1;
            if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
        }
        return buf;
    }
    function build() {
        const master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
        const src = ctx.createBufferSource(); src.buffer = noiseBuffer(ctx, 2, false); src.loop = true;
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 400;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = A.OUTDOOR_CUTOFF;
        const rain = ctx.createGain(); rain.gain.value = 0;
        src.connect(hp); hp.connect(lp); lp.connect(rain); rain.connect(master);
        src.start();
        n = { master, src, hp, lp, rain, brown: noiseBuffer(ctx, 5, true) };
    }
    function ensure() {
        if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ctx = new AC(); build(); st.created = true; } catch (e) { ctx = null; return null; }
        for (const ev of GESTURES) window.removeEventListener(ev, onGesture, true);
        return ctx;
    }
    const GESTURES = ['pointerdown', 'keydown', 'touchstart'];
    const onGesture = () => ensure();
    for (const ev of GESTURES) window.addEventListener(ev, onGesture, true);

    function update({ rain, indoor, volume }) {
        if (!ctx) return;
        const t = ctx.currentTime;
        n.master.gain.setTargetAtTime(volume, t, 0.15);
        n.rain.gain.setTargetAtTime(rain * A.RAIN_GAIN, t, 0.4);
        n.lp.frequency.setTargetAtTime(indoor ? A.INDOOR_CUTOFF : A.OUTDOOR_CUTOFF, t, 0.3);
    }
    function thunder(distanceM, { indoor = false, strength = 1 } = {}) {
        const delay = thunderDelay(distanceM, A.SPEED_OF_SOUND);
        st.thunders++;
        st.lastThunder = { delay, at: null, distance: distanceM };
        if (!ctx) return st.lastThunder;
        const start = ctx.currentTime + delay;
        const src = ctx.createBufferSource(); src.buffer = n.brown;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
        lp.frequency.value = (indoor ? 120 : 260) * (1.4 - Math.min(1, distanceM / 1000) * 0.6);
        const g = ctx.createGain();
        const peak = A.THUNDER_GAIN * strength * (1.2 - Math.min(1, distanceM / 1200) * 0.7);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(peak, start + 0.12);
        g.gain.exponentialRampToValueAtTime(peak * 0.35, start + 0.9);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 4.2);
        src.connect(lp); lp.connect(g); g.connect(n.master);
        src.start(start); src.stop(start + 4.5);
        st.lastThunder.at = start;
        return st.lastThunder;
    }
    return {
        ensure, update, thunder,
        get ctx() { return ctx; },
        get state() { return st; },
        get nodes() { return n; },
    };
}
