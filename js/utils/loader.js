import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OctreeHelper } from 'three/addons/helpers/OctreeHelper.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';

export const visibilitySettings = {
    fogNear: 0,
    fogFar: 500,
    modelScale: 0.7,
    cameraFar: 1000,
    showGUI: true,
    showUI: true,
    viewMode: 'third'
};

function updateUIVisibility() {
    const uiWrapper = document.getElementById('ui-wrapper');
    if (!uiWrapper) return;

    const visible = !!visibilitySettings.showUI;
    uiWrapper.style.opacity = visible ? '1' : '0';
    uiWrapper.style.pointerEvents = visible ? 'auto' : 'none';
}

function toggleGuiVisibility(gui, show) {
    if (!gui || !gui.domElement) return;
    gui.domElement.style.display = show ? '' : 'none';
}

export function loadCollisionWorld(scene, worldOctree, modelPath, renderer, camera) {
    return new Promise((resolve, reject) => {
        const loadingManager = new THREE.LoadingManager();
        const loadingScreen = document.getElementById('loading-screen');
        const loadingProgress = document.querySelector('.loading-progress');

        loadingManager.onProgress = (url, loaded, total) => {
            const progress = Math.round((loaded / total) * 100);
            if (loadingProgress) {
                loadingProgress.textContent = `${progress}%`;
            }
        };

        loadingManager.onLoad = () => {
            if (loadingScreen) {
                loadingScreen.classList.add('fade-out');
                setTimeout(() => {
                    loadingScreen.style.display = 'none';
                }, 500);
            }
        };

        if (scene.fog) {
            scene.fog.near = visibilitySettings.fogNear;
            scene.fog.far = visibilitySettings.fogFar;
        }

        const gltfLoader = new GLTFLoader(loadingManager);
        gltfLoader.load(modelPath, (gltf) => {

            gltf.scene.scale.set(
                visibilitySettings.modelScale,
                visibilitySettings.modelScale,
                visibilitySettings.modelScale
            );

            scene.add(gltf.scene);

            worldOctree.fromGraphNode(gltf.scene);

            gltf.scene.traverse(child => {
                if (child.isMesh) {
                    child.castShadow = true;
                    child.receiveShadow = true;

                    if (child.material.map) {
                        child.material.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
                        child.material.map.needsUpdate = true;
                    }
                }
            });

            const helper = new OctreeHelper(worldOctree);
            helper.visible = false;
            scene.add(helper);

            try {
                const gui = new GUI({ width: 250 });

                const saveSettings = () => {
                    try {
                        localStorage.setItem('visibilitySettings', JSON.stringify(visibilitySettings));
                        console.log('Saved visibility settings to localStorage');
                    } catch (error) {
                        console.warn('Failed to save settings to localStorage:', error);
                    }
                };

                const debugFolder = gui.addFolder('Debug');
                debugFolder.add({ debug: false }, 'debug')
                    .name('Octree Helper')
                    .onChange(function (value) {
                        helper.visible = value;
                    });

                const visibilityFolder = gui.addFolder('Visibility Settings');

                visibilityFolder.add(visibilitySettings, 'fogNear', 0, 100)
                    .name('Fog Near')
                    .onChange(value => {
                        if (scene.fog) {
                            scene.fog.near = value;
                        }
                        saveSettings();
                    });

                visibilityFolder.add(visibilitySettings, 'fogFar', 10, 500)
                    .name('Fog Far')
                    .onChange(value => {
                        if (scene.fog) {
                            scene.fog.far = value;
                        }
                        saveSettings();
                    });

                visibilityFolder.add(visibilitySettings, 'modelScale', 0.1, 5)
                    .name('Model Scale')
                    .onChange(value => {
                        gltf.scene.scale.set(value, value, value);

                        worldOctree.fromGraphNode(gltf.scene);
                        saveSettings();
                    });

                visibilityFolder.add(visibilitySettings, 'cameraFar', 100, 5000)
                    .name('View Distance')
                    .onChange(value => {

                        if (camera) {
                            camera.far = value;
                            camera.updateProjectionMatrix();
                        }
                        saveSettings();
                    });

                visibilityFolder.add(visibilitySettings, 'showGUI')
                    .name('Show GUI')
                    .onChange(value => {
                        visibilitySettings.showUI = value;
                        updateUIVisibility();
                        toggleGuiVisibility(gui, value);
                        saveSettings();
                    });

                visibilityFolder.add(visibilitySettings, 'showUI')
                    .name('Show UI Elements')
                    .onChange(value => {
                        visibilitySettings.showGUI = value;
                        updateUIVisibility();
                        toggleGuiVisibility(gui, value);
                        saveSettings();
                    });

                const controlsFolder = gui.addFolder('Controls');
                controlsFolder.add(visibilitySettings, 'viewMode', { 'Third Person': 'third', 'First Person': 'first' })
                    .name('Camera View')
                    .onChange(value => {
                        window.dispatchEvent(new CustomEvent('player-view-change', { detail: value }));
                        saveSettings();
                    });
                controlsFolder.open();

                updateUIVisibility();
                toggleGuiVisibility(gui, visibilitySettings.showGUI);

                window.addEventListener('gui-visibility-toggle', (event) => {
                    const showGUI = !!event.detail?.showGUI;
                    visibilitySettings.showGUI = showGUI;
                    visibilitySettings.showUI = showGUI;
                    updateUIVisibility();
                    toggleGuiVisibility(gui, showGUI);
                    saveSettings();
                });

                visibilityFolder.open();

            } catch (error) {
                console.warn("Could not initialize lil-gui:", error);

            }

            resolve();

        }, undefined, (error) => {
            console.error('An error happened during GLTF loading:', error);
            reject(error);
        });
    });
}
