import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

import { createBlob, updateBlob, setTargetUniforms, triggerRipple, triggerPulse, triggerClick } from './blob.js';
import { setupControls, setAutoRotateSpeed } from './controls.js';
import { createParticleSystem, spawnParticles, updateParticles } from './particles.js';
import { parseRepoInput, fetchRepoData, startEventPolling, stopEventPolling, getRateLimit } from './github.js';
import { computeMetrics } from './metrics.js';
import { initUI, showLoading, showError, updateStats, addEvents, clearFeed, updateRateLimit, setInputValue } from './ui.js';

// --- Scene setup ---
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 0, 4.0);

const renderer = new THREE.WebGLRenderer({
    canvas: document.getElementById('canvas'),
    antialias: true,
    alpha: false,
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x060610);

// --- Post-processing ---
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.6, // strength
    0.5, // radius
    0.6  // threshold - higher = only bright spots bloom
);
composer.addPass(bloomPass);

let baseBloomStrength = 0.8;

// --- Blob ---
const { mesh: blobMesh, uniforms: blobUniforms } = createBlob();
scene.add(blobMesh);

// --- Particles ---
const particleSystem = createParticleSystem();
scene.add(particleSystem.points);

// --- Controls ---
const controls = setupControls(camera, renderer, blobUniforms);

// --- Space background ---
function createSpaceBackground() {
    const group = new THREE.Group();

    // Layer 1: Dense small dim stars (far background)
    const farCount = 1500;
    const farPos = new Float32Array(farCount * 3);
    const farSizes = new Float32Array(farCount);
    for (let i = 0; i < farCount; i++) {
        farPos[i * 3] = (Math.random() - 0.5) * 60;
        farPos[i * 3 + 1] = (Math.random() - 0.5) * 60;
        farPos[i * 3 + 2] = (Math.random() - 0.5) * 60;
        farSizes[i] = Math.random() * 0.03 + 0.01;
    }
    const farGeo = new THREE.BufferGeometry();
    farGeo.setAttribute('position', new THREE.BufferAttribute(farPos, 3));
    farGeo.setAttribute('size', new THREE.BufferAttribute(farSizes, 1));
    group.add(new THREE.Points(farGeo, new THREE.PointsMaterial({
        size: 0.025, color: 0x667799, transparent: true, opacity: 0.5, sizeAttenuation: true,
    })));

    // Layer 2: Medium brighter stars
    const midCount = 400;
    const midPos = new Float32Array(midCount * 3);
    for (let i = 0; i < midCount; i++) {
        midPos[i * 3] = (Math.random() - 0.5) * 50;
        midPos[i * 3 + 1] = (Math.random() - 0.5) * 50;
        midPos[i * 3 + 2] = (Math.random() - 0.5) * 50;
    }
    const midGeo = new THREE.BufferGeometry();
    midGeo.setAttribute('position', new THREE.BufferAttribute(midPos, 3));
    group.add(new THREE.Points(midGeo, new THREE.PointsMaterial({
        size: 0.05, color: 0x8899bb, transparent: true, opacity: 0.7, sizeAttenuation: true,
    })));

    // Layer 3: Sparse bright stars with warm/cool tints
    const brightCount = 80;
    const brightPos = new Float32Array(brightCount * 3);
    const brightColors = new Float32Array(brightCount * 3);
    for (let i = 0; i < brightCount; i++) {
        brightPos[i * 3] = (Math.random() - 0.5) * 45;
        brightPos[i * 3 + 1] = (Math.random() - 0.5) * 45;
        brightPos[i * 3 + 2] = (Math.random() - 0.5) * 45;
        // Random warm or cool tint
        const tint = Math.random();
        if (tint < 0.3) {
            brightColors[i * 3] = 0.9; brightColors[i * 3 + 1] = 0.8; brightColors[i * 3 + 2] = 0.6; // warm
        } else if (tint < 0.6) {
            brightColors[i * 3] = 0.6; brightColors[i * 3 + 1] = 0.7; brightColors[i * 3 + 2] = 1.0; // cool blue
        } else {
            brightColors[i * 3] = 0.9; brightColors[i * 3 + 1] = 0.9; brightColors[i * 3 + 2] = 1.0; // white
        }
    }
    const brightGeo = new THREE.BufferGeometry();
    brightGeo.setAttribute('position', new THREE.BufferAttribute(brightPos, 3));
    brightGeo.setAttribute('color', new THREE.BufferAttribute(brightColors, 3));
    group.add(new THREE.Points(brightGeo, new THREE.PointsMaterial({
        size: 0.09, vertexColors: true, transparent: true, opacity: 0.9, sizeAttenuation: true,
    })));

    // Layer 4: Nebula - a large translucent sphere with a gradient shader
    const nebulaGeo = new THREE.SphereGeometry(25, 32, 32);
    const nebulaMat = new THREE.ShaderMaterial({
        transparent: true,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
            u_time: { value: 0 },
        },
        vertexShader: `
            varying vec3 vPos;
            void main() {
                vPos = position;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform float u_time;
            varying vec3 vPos;
            void main() {
                vec3 dir = normalize(vPos);
                // Nebula color bands
                float band1 = smoothstep(0.0, 0.4, abs(dir.y + sin(dir.x * 2.0 + u_time * 0.02) * 0.3));
                float band2 = smoothstep(0.0, 0.5, abs(dir.z + cos(dir.y * 1.5 + u_time * 0.015) * 0.4));

                vec3 color1 = vec3(0.08, 0.02, 0.15); // deep purple
                vec3 color2 = vec3(0.02, 0.05, 0.12); // dark blue
                vec3 color3 = vec3(0.12, 0.03, 0.08); // dark magenta

                vec3 color = mix(color1, color2, band1);
                color = mix(color, color3, (1.0 - band2) * 0.5);

                float alpha = 0.35 - band1 * 0.15;
                gl_FragColor = vec4(color, alpha);
            }
        `,
    });
    const nebulaMesh = new THREE.Mesh(nebulaGeo, nebulaMat);
    group.add(nebulaMesh);

    return { group, nebulaMat };
}
const space = createSpaceBackground();
scene.add(space.group);

// --- Handle window resize ---
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    bloomPass.resolution.set(window.innerWidth, window.innerHeight);
});

// --- Click interaction ---
const clickRaycaster = new THREE.Raycaster();
const clickNDC = new THREE.Vector2();

renderer.domElement.addEventListener('pointerdown', (e) => {
    // Ignore if clicking on UI elements
    if (e.target !== renderer.domElement) return;

    clickNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
    clickNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;

    clickRaycaster.setFromCamera(clickNDC, camera);
    const hits = clickRaycaster.intersectObject(blobMesh);

    if (hits.length > 0) {
        const point = hits[0].point;
        triggerClick(blobUniforms, point);
        triggerRipple(blobUniforms, point);
        triggerPulse(blobUniforms, 0.12);
    }
});

// --- Animation loop ---
const clock = new THREE.Clock();
let isPaused = false;

function animate() {
    requestAnimationFrame(animate);

    const deltaTime = clock.getDelta();
    const elapsed = clock.getElapsedTime();

    // Update blob
    updateBlob(blobUniforms, deltaTime, elapsed);

    // Update particles
    const absorbed = updateParticles(particleSystem, deltaTime);
    for (const pos of absorbed) {
        triggerRipple(blobUniforms, pos);
        triggerPulse(blobUniforms, 0.08);
    }

    // Bloom pulse: gently oscillate around base
    bloomPass.strength = baseBloomStrength + Math.sin(elapsed * 0.5) * 0.03 + blobUniforms.u_eventPulse.value * 0.3;

    // Update nebula time
    space.nebulaMat.uniforms.u_time.value = elapsed;

    // Update controls
    controls.update();

    // Render
    composer.render();
}

// --- Load a repo ---
async function loadRepo(input) {
    const parsed = parseRepoInput(input);
    if (!parsed) {
        showError('Invalid format. Use owner/repo or a GitHub URL.');
        return;
    }

    const { owner, repo } = parsed;
    showLoading(true);
    clearFeed();
    stopEventPolling();

    // Hide idle prompt
    const idlePrompt = document.getElementById('idle-prompt');
    if (idlePrompt) idlePrompt.classList.add('hidden');

    try {
        const repoData = await fetchRepoData(owner, repo);
        const metrics = computeMetrics(repoData);

        // Update blob target uniforms for smooth transition
        setTargetUniforms({
            baseScale: metrics.baseScale,
            octaves: metrics.octaves,
            noiseScale: metrics.noiseScale,
            noiseAmplitude: metrics.noiseAmplitude,
            noiseSpeed: metrics.noiseSpeed,
            color1: metrics.color1,
            color2: metrics.color2,
            color3: metrics.color3,
        });

        // Update bloom
        baseBloomStrength = metrics.bloomStrength;

        // Update orbit speed
        setAutoRotateSpeed(controls, metrics.autoRotateSpeed);

        // Update UI
        showLoading(false);
        updateStats(repoData, metrics);
        setInputValue(repoData.name);

        // Update rate limit display
        const rl = getRateLimit();
        updateRateLimit(rl.remaining, rl.reset);

        // Start polling for events
        startEventPolling(owner, repo, (events) => {
            addEvents(events);
            for (const event of events) {
                const commitCount = event.payload?.commits?.length;
                spawnParticles(particleSystem, event.type, commitCount);
            }
            // Update rate limit after each poll
            const rl = getRateLimit();
            updateRateLimit(rl.remaining, rl.reset);
        });

    } catch (err) {
        showLoading(false);
        showError(err.message || 'Failed to load repository.');
    }
}

// --- Keyboard shortcuts ---
window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return; // don't capture while typing

    if (e.key === 'f' || e.key === 'F') {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
        } else {
            document.exitFullscreen().catch(() => {});
        }
    }
});

// --- UI toggle (screensaver mode) ---
document.getElementById('ui-toggle').addEventListener('click', () => {
    document.body.classList.toggle('ui-hidden');
});

// --- Init ---
initUI(loadRepo);

// Check for hash in URL (e.g., #facebook/react)
const hash = window.location.hash.slice(1);
if (hash) {
    setInputValue(hash);
    loadRepo(hash);
}

animate();
