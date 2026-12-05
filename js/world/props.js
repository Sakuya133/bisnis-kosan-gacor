import * as THREE from 'three';

function numberPlateTexture(num) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 192;
    const g = c.getContext('2d');
    g.fillStyle = '#1d1d1f'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#c8a24a'; g.fillRect(6, 6, c.width - 12, c.height - 12);
    g.fillStyle = '#1d1d1f';
    g.font = 'bold 120px Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(num, c.width / 2, c.height / 2 + 6);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

export function addProps(world) {
    addDoorPlates(world);
    addCeilingLamps(world);
    addWallSwitches(world);
}

function addDoorPlates(world) {
    world.root.traverse((o) => {
        if (o.name !== 'door_room_plate') return;
        const num = o.userData.roomNumber || '00';
        const tex = numberPlateTexture(num);
        const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.1 });
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.105), mat);

        plane.rotation.y = Math.PI / 2;
        plane.position.set(0.02, 0, 0);
        plane.name = `plate_number_${num}`;
        o.add(plane);
    });
}

function addCeilingLamps(world) {
    const diskGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.05, 20);
    const bulbGeo = new THREE.SphereGeometry(0.07, 16, 12);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0xECECEC, roughness: 0.7 });

    for (const L of world.lights) {
        const fixture = new THREE.Group();
        fixture.position.copy(L.worldPos);

        fixture.position.y -= 0.05;

        const disk = new THREE.Mesh(diskGeo, baseMat);
        fixture.add(disk);

        const bulbMat = new THREE.MeshStandardMaterial({
            color: 0xfff4d6, emissive: 0xffe9b0, emissiveIntensity: L.on ? 1.4 : 0.0, roughness: 1,
        });
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.y = -0.05;
        fixture.add(bulb);

        fixture.name = `lamp_${L.name}`;
        world.root.add(fixture);
        L.bulbMesh = bulb;
        L.bulbMat = bulbMat;
    }
}

function addWallSwitches(world) {
    const geo = new THREE.BoxGeometry(0.08, 0.12, 0.02);
    const mat = new THREE.MeshStandardMaterial({ color: 0xF0F0F0, roughness: 0.6 });

    world.switches = [];
    for (const rg of world.roomGroups) {
        const num = rg.def.number;

        const roomLights = world.lights.filter((l) => l.roomNumber === num && (l.kind === 'room' || l.kind === 'bath'));
        if (roomLights.length === 0) continue;

        const sw = new THREE.Mesh(geo, mat.clone());

        sw.position.set(1.47, 1.1, 1.3);
        sw.rotation.y = -Math.PI / 2;
        sw.name = `switch_${num}`;
        sw.userData.isSwitch = true;
        sw.userData.roomNumber = num;
        rg.group.add(sw);

        const entry = { mesh: sw, roomNumber: num, lights: roomLights, on: true };
        sw.userData.switchRef = entry;
        world.switches.push(entry);
    }
}

export function toggleSwitch(entry) {
    entry.on = !entry.on;
    for (const L of entry.lights) {
        L.on = entry.on;
        if (L.pointLight) L.pointLight.visible = entry.on;
        if (L.bulbMat) L.bulbMat.emissiveIntensity = entry.on ? 1.4 : 0.0;
    }

    entry.mesh.material.color.set(entry.on ? 0xF0F0F0 : 0x9aa0a6);
}
