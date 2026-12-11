import * as THREE from 'three';
import { labelFor, DOOR_LABELS } from './labels.js';
import { toggleSwitch } from '../world/props.js';
import { CONFIG } from '../config.js';
import { requestShadowUpdate } from '../render/shadows.js';
import { currentModal } from '../ui/uiState.js';

const I = CONFIG.INTERACT;
// col_proc_floor2_wall_s: dinding selatan kamar 05 (pengisi lantai 2, Fase E) — ikut jadi penghalang & dinding kamar
const BLOCKER_RE = /^(col_(room|bath|r01)_wall|col_proc_floor2_wall|corr_wall_|corr_end_)/;
const isBed = (it) => !!(it && it.userData.isFurniture && /^bed_/.test(it.userData.assetName || ''));

function easeInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function findInteractable(obj) {
    let n = obj;
    while (n) {
        if (n.userData && (n.userData.isDoor || n.userData.isFurniture || n.userData.isSwitch)) return n;
        n = n.parent;
    }
    return null;
}

// Raycast interaksi ke PROXY ringan, bukan ke mesh perabot (ratusan ribu segitiga):
//   perabot → kotak collider buatan (col_gen_*), pintu → daun pintu + collidernya, saklar → mesh saklar.
// Dinding (collider) ikut diuji sebagai PENGHALANG supaya tidak bisa berinteraksi menembus dinding.
// Sinar dimulai dari titik pada garis pandang kamera yang terdekat ke kepala pemain, jadi jangkauan
// REACH berlaku sama di first maupun third person.
export function initInteraction(scene, camera, world, collision, getHead) {
    const crosshair = document.createElement('div');
    crosshair.id = 'crosshair';
    const hint = document.createElement('div');
    hint.id = 'interact-hint';
    const popup = document.createElement('div');
    popup.id = 'interact-popup';
    document.body.append(crosshair, hint, popup);

    let popupTimer = null;
    function showPopup(html) {
        popup.innerHTML = html;
        popup.classList.add('visible');
        clearTimeout(popupTimer);
        popupTimer = setTimeout(() => popup.classList.remove('visible'), I.POPUP_MS);
    }

    let targets = [];
    let dirty = true;
    function rebuildTargets() {
        targets = [];
        world.root.updateMatrixWorld(true);
        world.root.traverse((o) => {
            if (!o.isMesh) return;
            const isProxy = (o.userData.interactProxy && !o.userData.isDoorCollider)
                || o.userData.isDoor || o.userData.isSwitch
                || (o.name && o.name.startsWith('col_door'));
            if (isProxy || (o.name && BLOCKER_RE.test(o.name))) targets.push(o);
        });
        dirty = false;
    }
    collision.onRebuild(() => { dirty = true; });

    const raycaster = new THREE.Raycaster();
    const dir = new THREE.Vector3();
    const head = new THREE.Vector3();
    const origin = new THREE.Vector3();
    let current = null;
    // Fase H: kustomisasi kamar (pickWall: collider dinding yang terkena → target dinding kamar; open: buka panel)
    let custom = null;
    function setCustomHooks(h) { custom = h; }

    function raycast() {
        if (dirty) rebuildTargets();
        camera.getWorldDirection(dir);
        if (getHead) getHead(head); else head.copy(camera.position);
        const along = Math.max(0, head.clone().sub(camera.position).dot(dir));
        origin.copy(camera.position).addScaledVector(dir, along);
        raycaster.set(origin, dir);
        raycaster.near = 0;
        raycaster.far = I.REACH;
        const hits = raycaster.intersectObjects(targets, false);
        for (const h of hits) {
            if (h.object.name && BLOCKER_RE.test(h.object.name)) {       // dinding duluan
                return custom && custom.pickWall ? custom.pickWall(h.point, head) : null;
            }
            const it = findInteractable(h.object);
            if (it) return it;
        }
        return null;
    }

    function hintText(it) {
        if (it.userData.isDoor) {
            const d = world.doors.find((x) => x.node === it);
            const verb = d && d.target === 1 ? 'Tutup' : 'Buka';
            const label = DOOR_LABELS[it.name.replace('door_', '')] || 'pintu';
            return `E — ${verb} ${label}`;
        }
        if (it.userData.isSwitch) return `E — Saklar lampu kamar ${it.userData.roomNumber}`;
        if (it.userData.isRoomWall) return `E — Cat / wallpaper dinding kamar ${it.userData.roomNumber}`;
        if (isBed(it) && custom) return `E — Ganti seprai · ${labelFor(it.userData.assetName)}`;
        if (it.userData.isFurniture) return `E — ${labelFor(it.userData.assetName)}`;
        return '';
    }

    function activate(it) {
        if (it.userData.isDoor) {
            const d = world.doors.find((x) => x.node === it);
            if (d) toggleDoor(d);
        } else if (it.userData.isSwitch) {
            toggleSwitch(it.userData.switchRef);
        } else if (it.userData.isRoomWall) {
            if (custom && custom.open) custom.open(it.userData.roomNumber, 'wall');
        } else if (isBed(it) && custom && custom.open) {
            custom.open(it.userData.roomNumber, 'sheet');
        } else if (it.userData.isFurniture) {
            const dims = it.userData.dims;
            const dimStr = dims ? `${dims.w}×${dims.d}×${dims.h} cm` : '—';
            showPopup(
                `<div class="popup-title">${labelFor(it.userData.assetName)}</div>` +
                `<div class="popup-row">Kamar ${it.userData.roomNumber}</div>` +
                `<div class="popup-row">Ukuran (W×D×H): ${dimStr}</div>`
            );
        }
    }

    function toggleDoor(d) {
        d.target = d.target === 1 ? 0 : 1;
        d.moving = true;
        // pintu langsung bisa dilewati begitu mulai membuka
        if (d.target === 1) collision.rebuildDoors();
    }

    window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyE' && !e.repeat && current && !currentModal()) activate(current);
    });

    function updateDoors(dt) {
        for (const d of world.doors) {
            if (!d.moving) continue;
            requestShadowUpdate();          // daun pintu meng-cast bayangan matahari (peta bayangan tidak auto-update)
            const step = dt / I.DOOR_TIME;
            if (d.t < d.target) d.t = Math.min(d.target, d.t + step);
            else if (d.t > d.target) d.t = Math.max(d.target, d.t - step);
            d.node.rotation.y = d.closedRotY + d.openAngle * easeInOut(d.t);
            if (d.t === d.target) {
                d.moving = false;
                if (d.target === 0) collision.rebuildDoors();
            }
        }
    }

    function update(dt) {
        updateDoors(dt);
        current = currentModal() ? null : raycast();
        if (current) {
            hint.textContent = hintText(current);
            hint.classList.add('visible');
        } else {
            hint.classList.remove('visible');
        }
    }

    // Untuk uji: set pintu langsung ke terbuka/tertutup penuh.
    function setDoorOpen(d, open) {
        d.target = open ? 1 : 0;
        d.t = d.target;
        d.moving = false;
        d.node.rotation.y = d.closedRotY + d.openAngle * easeInOut(d.t);
        collision.rebuildDoors();
        requestShadowUpdate();
    }

    return { update, updateDoors, raycast, activate, toggleDoor, setDoorOpen, setCustomHooks, hintText, get current() { return current; } };
}
