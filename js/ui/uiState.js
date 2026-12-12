// Status UI modal bersama (panel kustomisasi Fase H; menu jeda/utama/denah Fase I).
// Selama ada modal terbuka: gerak pemain, tombol V/E/R/L/G diabaikan, dan pointer lock dilepas.
let _modal = null;

export function currentModal() { return _modal; }

export function openModal(name) {
    _modal = name;
    window.dispatchEvent(new CustomEvent('ui-modal', { detail: { modal: name } }));
}

export function closeModal(name) {
    if (name && _modal !== name) return;
    _modal = null;
    window.dispatchEvent(new CustomEvent('ui-modal', { detail: { modal: null } }));
}

// Step 4 (F8): mode layar sentuh tidak memakai pointer lock (kamera digeser dengan swipe).
let _touch = false;
export function setTouchMode(v) { _touch = !!v; }
export function isTouchMode() { return _touch; }

// requestPointerLock bisa menolak (tanpa gesture / headless): jangan sampai jadi unhandled rejection.
export function lockPointer() {
    if (_touch) return;
    try {
        const p = document.body.requestPointerLock();
        if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) { /* abaikan */ }
}

export function unlockPointer() {
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* abaikan */ }
}
