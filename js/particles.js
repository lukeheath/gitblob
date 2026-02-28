import * as THREE from 'three';
import { particleVertexShader, particleFragmentShader } from './shaders.js';

const MAX_PARTICLES = 300;

// Movement patterns
const MOTION = {
    SPIRAL: 'spiral',       // classic spiral inward
    STREAK: 'streak',       // fast straight line inward (like a meteor)
    ORBIT: 'orbit',         // orbits before merging
    BURST_IN: 'burst_in',   // starts fast, decelerates near surface
    FLOAT: 'float',         // gentle drift inward with wobble
};

// Event type -> { color, count, size, speed, motion, life }
const EVENT_CONFIG = {
    'PushEvent':          { color: '#4CAF50', count: [3, 8], size: [0.5, 0.9],  speed: 0.7,  motion: MOTION.STREAK, life: [2.5, 4.0] },
    'WatchEvent':         { color: '#FFD700', count: [1, 2], size: [0.7, 1.2],  speed: 0.3,  motion: MOTION.FLOAT, life: [4.0, 5.5] },
    'ForkEvent':          { color: '#2196F3', count: [5, 7], size: [0.4, 0.7],  speed: 0.5,  motion: MOTION.SPIRAL, life: [3.0, 4.5] },
    'IssuesEvent':        { color: '#FF5722', count: [2, 3], size: [0.6, 1.0],  speed: 0.45, motion: MOTION.BURST_IN, life: [3.0, 4.5] },
    'PullRequestEvent':   { color: '#9C27B0', count: [4, 6], size: [0.5, 0.9],  speed: 0.35, motion: MOTION.ORBIT, life: [4.0, 5.5] },
    'CreateEvent':        { color: '#00BCD4', count: [3, 4], size: [0.5, 0.8],  speed: 0.6,  motion: MOTION.BURST_IN, life: [2.5, 4.0] },
    'DeleteEvent':        { color: '#607D8B', count: [1, 2], size: [0.4, 0.6],  speed: 0.75, motion: MOTION.STREAK, life: [1.5, 2.5] },
    'IssueCommentEvent':  { color: '#FFC107', count: [1, 1], size: [0.4, 0.7],  speed: 0.5,  motion: MOTION.FLOAT, life: [2.5, 4.0] },
    'ReleaseEvent':       { color: '#E91E63', count: [6, 10], size: [0.7, 1.2], speed: 0.4,  motion: MOTION.SPIRAL, life: [4.5, 6.0] },
    'PullRequestReviewEvent': { color: '#7C4DFF', count: [2, 3], size: [0.5, 0.8], speed: 0.35, motion: MOTION.ORBIT, life: [3.0, 4.5] },
};

const DEFAULT_CONFIG = { color: '#FFFFFF', count: [1, 1], size: [0.5, 0.7], speed: 0.5, motion: MOTION.SPIRAL, life: [3.0, 4.5] };

// Per-particle motion type stored separately (not a GPU attribute)
const motionTypes = new Array(MAX_PARTICLES).fill(MOTION.SPIRAL);
const orbitPhases = new Float32Array(MAX_PARTICLES);
const wobblePhases = new Float32Array(MAX_PARTICLES);

export function createParticleSystem() {
    const geometry = new THREE.BufferGeometry();

    const positions = new Float32Array(MAX_PARTICLES * 3);
    const velocities = new Float32Array(MAX_PARTICLES * 3);
    const lives = new Float32Array(MAX_PARTICLES);
    const maxLives = new Float32Array(MAX_PARTICLES);
    const sizes = new Float32Array(MAX_PARTICLES);
    const colors = new Float32Array(MAX_PARTICLES * 3);

    lives.fill(0);

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('a_life', new THREE.BufferAttribute(lives, 1));
    geometry.setAttribute('a_size', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('a_color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.ShaderMaterial({
        vertexShader: particleVertexShader,
        fragmentShader: particleFragmentShader,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });

    const points = new THREE.Points(geometry, material);

    return {
        points,
        geometry,
        positions,
        velocities,
        lives,
        maxLives,
        sizes,
        colors,
    };
}

// Spawn particles for a GitHub event
export function spawnParticles(system, eventType, commitCount) {
    const config = EVENT_CONFIG[eventType] || DEFAULT_CONFIG;
    let count = config.count[0];

    if (eventType === 'PushEvent' && commitCount) {
        count = Math.min(config.count[1], Math.max(config.count[0], commitCount));
    } else {
        count = Math.floor(Math.random() * (config.count[1] - config.count[0] + 1)) + config.count[0];
    }

    const color = new THREE.Color(config.color);

    // Cluster spawn: particles arrive from the same general direction
    const clusterTheta = Math.random() * Math.PI * 2;
    const clusterPhi = Math.acos(2 * Math.random() - 1);
    const clusterSpread = 0.4;

    for (let n = 0; n < count; n++) {
        let idx = -1;
        for (let i = 0; i < MAX_PARTICLES; i++) {
            if (system.lives[i] <= 0) { idx = i; break; }
        }
        if (idx === -1) break;

        const radius = 3.5 + Math.random() * 2.0;
        const theta = clusterTheta + (Math.random() - 0.5) * clusterSpread;
        const phi = clusterPhi + (Math.random() - 0.5) * clusterSpread;

        const x = radius * Math.sin(phi) * Math.cos(theta);
        const y = radius * Math.sin(phi) * Math.sin(theta);
        const z = radius * Math.cos(phi);

        system.positions[idx * 3] = x;
        system.positions[idx * 3 + 1] = y;
        system.positions[idx * 3 + 2] = z;

        motionTypes[idx] = config.motion;
        orbitPhases[idx] = Math.random() * Math.PI * 2;
        wobblePhases[idx] = Math.random() * Math.PI * 2;

        const toCenter = new THREE.Vector3(-x, -y, -z).normalize();
        const tangent = new THREE.Vector3().crossVectors(toCenter, new THREE.Vector3(0, 1, 0)).normalize();
        if (tangent.lengthSq() < 0.01) tangent.crossVectors(toCenter, new THREE.Vector3(1, 0, 0)).normalize();

        const speed = config.speed * (0.8 + Math.random() * 0.4);

        switch (config.motion) {
            case MOTION.STREAK:
                system.velocities[idx * 3] = toCenter.x * speed * 1.8;
                system.velocities[idx * 3 + 1] = toCenter.y * speed * 1.8;
                system.velocities[idx * 3 + 2] = toCenter.z * speed * 1.8;
                break;
            case MOTION.ORBIT:
                system.velocities[idx * 3] = (toCenter.x * 0.2 + tangent.x * 0.9) * speed;
                system.velocities[idx * 3 + 1] = (toCenter.y * 0.2 + tangent.y * 0.9) * speed;
                system.velocities[idx * 3 + 2] = (toCenter.z * 0.2 + tangent.z * 0.9) * speed;
                break;
            case MOTION.BURST_IN:
                system.velocities[idx * 3] = toCenter.x * speed * 2.5;
                system.velocities[idx * 3 + 1] = toCenter.y * speed * 2.5;
                system.velocities[idx * 3 + 2] = toCenter.z * speed * 2.5;
                break;
            case MOTION.FLOAT:
                system.velocities[idx * 3] = toCenter.x * speed * 0.4;
                system.velocities[idx * 3 + 1] = toCenter.y * speed * 0.4;
                system.velocities[idx * 3 + 2] = toCenter.z * speed * 0.4;
                break;
            default: // SPIRAL
                const spiralAmount = 0.4 + Math.random() * 0.3;
                system.velocities[idx * 3] = (toCenter.x + tangent.x * spiralAmount) * speed;
                system.velocities[idx * 3 + 1] = (toCenter.y + tangent.y * spiralAmount) * speed;
                system.velocities[idx * 3 + 2] = (toCenter.z + tangent.z * spiralAmount) * speed;
                break;
        }

        system.lives[idx] = 1.0;
        system.maxLives[idx] = config.life[0] + Math.random() * (config.life[1] - config.life[0]);
        system.sizes[idx] = config.size[0] + Math.random() * (config.size[1] - config.size[0]);

        system.colors[idx * 3] = Math.min(1, color.r + (Math.random() - 0.5) * 0.15);
        system.colors[idx * 3 + 1] = Math.min(1, color.g + (Math.random() - 0.5) * 0.15);
        system.colors[idx * 3 + 2] = Math.min(1, color.b + (Math.random() - 0.5) * 0.15);
    }

    system.geometry.attributes.position.needsUpdate = true;
    system.geometry.attributes.a_life.needsUpdate = true;
    system.geometry.attributes.a_size.needsUpdate = true;
    system.geometry.attributes.a_color.needsUpdate = true;
}

// Returns array of absorption positions (particles that just died this frame)
export function updateParticles(system, deltaTime) {
    const absorbed = [];

    for (let i = 0; i < MAX_PARTICLES; i++) {
        if (system.lives[i] <= 0) continue;

        system.lives[i] -= deltaTime / system.maxLives[i];

        const ix = i * 3;
        const px = system.positions[ix];
        const py = system.positions[ix + 1];
        const pz = system.positions[ix + 2];
        const dist = Math.sqrt(px * px + py * py + pz * pz);

        const motion = motionTypes[i];
        const lifeRatio = system.lives[i];

        switch (motion) {
            case MOTION.STREAK: {
                const attraction = 0.3 + (1.0 - lifeRatio) * 0.8;
                if (dist > 0.01) {
                    system.velocities[ix] += (-px / dist) * attraction * deltaTime;
                    system.velocities[ix + 1] += (-py / dist) * attraction * deltaTime;
                    system.velocities[ix + 2] += (-pz / dist) * attraction * deltaTime;
                }
                break;
            }
            case MOTION.ORBIT: {
                orbitPhases[i] += deltaTime * 2.0;
                const radialPull = 0.3 + (1.0 - lifeRatio) * 2.0;
                if (dist > 0.01) {
                    const nx = -px / dist, ny = -py / dist, nz = -pz / dist;
                    const tx = -ny, ty = nx;
                    const tangentForce = 0.5 * lifeRatio;
                    system.velocities[ix] += (nx * radialPull + tx * tangentForce) * deltaTime;
                    system.velocities[ix + 1] += (ny * radialPull + ty * tangentForce) * deltaTime;
                    system.velocities[ix + 2] += nz * radialPull * deltaTime;
                }
                system.velocities[ix] *= 0.995;
                system.velocities[ix + 1] *= 0.995;
                system.velocities[ix + 2] *= 0.995;
                break;
            }
            case MOTION.BURST_IN: {
                system.velocities[ix] *= 0.97;
                system.velocities[ix + 1] *= 0.97;
                system.velocities[ix + 2] *= 0.97;
                const lateAttraction = (1.0 - lifeRatio) * 1.5;
                if (dist > 0.01) {
                    system.velocities[ix] += (-px / dist) * lateAttraction * deltaTime;
                    system.velocities[ix + 1] += (-py / dist) * lateAttraction * deltaTime;
                    system.velocities[ix + 2] += (-pz / dist) * lateAttraction * deltaTime;
                }
                break;
            }
            case MOTION.FLOAT: {
                wobblePhases[i] += deltaTime * 3.0;
                const wobble = Math.sin(wobblePhases[i]) * 0.3;
                const drift = 0.4 + (1.0 - lifeRatio) * 1.0;
                if (dist > 0.01) {
                    const nx = -px / dist, ny = -py / dist, nz = -pz / dist;
                    system.velocities[ix] += (nx * drift + ny * wobble) * deltaTime;
                    system.velocities[ix + 1] += (ny * drift - nx * wobble) * deltaTime;
                    system.velocities[ix + 2] += nz * drift * deltaTime;
                }
                system.velocities[ix] *= 0.99;
                system.velocities[ix + 1] *= 0.99;
                system.velocities[ix + 2] *= 0.99;
                break;
            }
            default: { // SPIRAL
                const attraction = 0.5 + (1.0 - lifeRatio) * 1.5;
                if (dist > 0.01) {
                    const nx = -px / dist, ny = -py / dist, nz = -pz / dist;
                    const tx = -ny, ty = nx;
                    const spiralDecay = lifeRatio * 0.4;
                    system.velocities[ix] += (nx * attraction + tx * spiralDecay) * deltaTime;
                    system.velocities[ix + 1] += (ny * attraction + ty * spiralDecay) * deltaTime;
                    system.velocities[ix + 2] += nz * attraction * deltaTime;
                }
                break;
            }
        }

        system.positions[ix] += system.velocities[ix] * deltaTime;
        system.positions[ix + 1] += system.velocities[ix + 1] * deltaTime;
        system.positions[ix + 2] += system.velocities[ix + 2] * deltaTime;

        if (system.lives[i] <= 0 || dist < 0.9) {
            system.lives[i] = 0;
            absorbed.push(new THREE.Vector3(px, py, pz));
            system.positions[ix] = 0;
            system.positions[ix + 1] = 0;
            system.positions[ix + 2] = 0;
        }
    }

    system.geometry.attributes.position.needsUpdate = true;
    system.geometry.attributes.a_life.needsUpdate = true;

    return absorbed;
}

export function getEventConfig(eventType) {
    return EVENT_CONFIG[eventType] || DEFAULT_CONFIG;
}
