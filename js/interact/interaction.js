import * as THREE from 'three';
import { collectInteractables } from '../world/assembleKos.js';
import { labelFor, DOOR_LABELS } from './labels.js';
import { toggleSwitch } from '../world/props.js';

const REACH = 2.0;
const DOOR_TIME = 0.4;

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

export function initInteraction(scene, camera, world, collision) {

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
        popupTimer = setTimeout(() => popup.classList.remove('visible'), 3500);
    }

    const raycaster = new THREE.Raycaster();
    const center = new THREE.Vector2(0, 0);
    let current = null;

    function raycast() {
        raycaster.setFromCamera(center, camera);
        raycaster.far = REACH + 1;
        const targets = collectInteractables(world);
        const hits = raycaster.intersectObjects(targets, true);
        for (const h of hits) {
            if (h.distance > REACH) break;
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
        if (it.userData.isSwitch) {
            return `E — Saklar lampu kamar ${it.userData.roomNumber}`;
        }
        if (it.userData.isFurniture) {
            return `E — ${labelFor(it.userData.assetName)}`;
        }
        return '';
    }

    function activate(it) {
        if (it.userData.isDoor) {
            const d = world.doors.find((x) => x.node === it);
            if (d) toggleDoor(d);
        } else if (it.userData.isSwitch) {
            toggleSwitch(it.userData.switchRef);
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

        if (d.target === 1) collision.rebuildDoors();
    }

    window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyE' && !e.repeat && current) activate(current);
    });

    function update(dt) {

        for (const d of world.doors) {
            if (!d.moving) continue;
            const step = dt / DOOR_TIME;
            if (d.t < d.target) d.t = Math.min(d.target, d.t + step);
            else if (d.t > d.target) d.t = Math.max(d.target, d.t - step);
            d.node.rotation.y = d.closedRotY + d.openAngle * easeInOut(d.t);
            if (d.t === d.target) {
                d.moving = false;
                if (d.target === 0) collision.rebuildDoors();
            }
        }

        current = raycast();
        if (current) {
            hint.textContent = hintText(current);
            hint.classList.add('visible');
        } else {
            hint.classList.remove('visible');
        }
    }

    return { update };
}
