// Step 4 (F0): satu-satunya tempat pipeline render layar. main.js memanggil postfx.render() tiap frame.
// Tanpa efek aktif = renderer.render(scene, camera) langsung (tanpa biaya composer). Efek (F1: AO) dipasang di sini.
//
// Draw call: renderer.info di-reset otomatis di awal SETIAP renderer.render(). EffectComposer memanggil render
// beberapa kali (pass scene + pass layar penuh), jadi tanpa penanganan khusus info hanya berisi pass terakhir
// (1 draw call). Selama composer berjalan autoReset dimatikan dan info di-reset sekali di awal frame, sehingga
// angka yang terbaca = seluruh frame. Di luar composer autoReset tetap seperti biasa (uji lama tidak berubah).
export function createPostFX({ renderer, scene, camera }) {
    let composer = null;
    const effects = [];          // efek terpasang: { name, enabled(), onFrame?(), onDirect?() }

    function anyEffect() { return composer && effects.some((e) => e.enabled()); }

    function render(dt = 0) {
        if (!anyEffect()) {
            for (const e of effects) if (e.onDirect) e.onDirect();
            renderer.render(scene, camera);
            return;
        }
        for (const e of effects) if (e.onFrame) e.onFrame();
        renderer.info.reset();
        renderer.info.autoReset = false;
        try { composer.render(dt); } finally { renderer.info.autoReset = true; }
    }

    return {
        render,
        // dipakai F1: composer + daftar efek yang menentukan kapan composer dipakai
        attach(c, effect) { composer = c; effects.push(effect); },
        get composer() { return composer; },
        get active() { return !!anyEffect(); },
        effects,
    };
}
