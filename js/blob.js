import * as THREE from 'three';
import { vertexShader, fragmentShader } from './shaders.js';

// Default colors (indigo/violet theme for idle state)
const DEFAULT_COLOR1 = new THREE.Color(0x6366f1);
const DEFAULT_COLOR2 = new THREE.Color(0x8b5cf6);
const DEFAULT_COLOR3 = new THREE.Color(0xa78bfa);

export function createBlob() {
    const geometry = new THREE.IcosahedronGeometry(1.0, 5);

    const uniforms = {
        u_time: { value: 0.0 },
        u_noiseScale: { value: 1.2 },
        u_noiseAmplitude: { value: 0.3 },
        u_noiseSpeed: { value: 0.6 },
        u_octaves: { value: 3 },
        u_baseScale: { value: 1.0 },
        u_color1: { value: DEFAULT_COLOR1.clone() },
        u_color2: { value: DEFAULT_COLOR2.clone() },
        u_color3: { value: DEFAULT_COLOR3.clone() },
        u_mousePos: { value: new THREE.Vector3(0, 0, 0) },
        u_mouseInfluence: { value: 0.15 },
        u_eventPulse: { value: 0.0 },
        u_clickPos: { value: new THREE.Vector3(0, 0, 0) },
        u_clickStrength: { value: 0.0 },
        u_rippleOrigins: { value: [
            new THREE.Vector3(), new THREE.Vector3(),
            new THREE.Vector3(), new THREE.Vector3()
        ]},
        u_rippleProgress: { value: [1.0, 1.0, 1.0, 1.0] },
    };

    const material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms,
    });

    const mesh = new THREE.Mesh(geometry, material);
    return { mesh, uniforms };
}

// Target values for smooth lerping
let targetUniforms = null;

export function setTargetUniforms(targets) {
    targetUniforms = targets;
}

export function updateBlob(uniforms, deltaTime, elapsed) {
    uniforms.u_time.value = elapsed;

    // Decay event pulse
    uniforms.u_eventPulse.value *= 0.95;

    // Decay click strength
    uniforms.u_clickStrength.value *= 0.93;

    // Advance ripples
    const progress = uniforms.u_rippleProgress.value;
    for (let i = 0; i < 4; i++) {
        if (progress[i] < 1.0) {
            progress[i] += deltaTime * 0.8;
            if (progress[i] > 1.0) progress[i] = 1.0;
        }
    }

    // Smooth lerp toward target uniforms
    if (targetUniforms) {
        const lerpSpeed = deltaTime * 1.5;
        if (targetUniforms.noiseScale != null) {
            uniforms.u_noiseScale.value += (targetUniforms.noiseScale - uniforms.u_noiseScale.value) * lerpSpeed;
        }
        if (targetUniforms.noiseAmplitude != null) {
            uniforms.u_noiseAmplitude.value += (targetUniforms.noiseAmplitude - uniforms.u_noiseAmplitude.value) * lerpSpeed;
        }
        if (targetUniforms.noiseSpeed != null) {
            uniforms.u_noiseSpeed.value += (targetUniforms.noiseSpeed - uniforms.u_noiseSpeed.value) * lerpSpeed;
        }
        if (targetUniforms.baseScale != null) {
            uniforms.u_baseScale.value += (targetUniforms.baseScale - uniforms.u_baseScale.value) * lerpSpeed;
        }
        if (targetUniforms.octaves != null) {
            // Snap octaves since it's an int
            uniforms.u_octaves.value = targetUniforms.octaves;
        }
        if (targetUniforms.color1) {
            uniforms.u_color1.value.lerp(targetUniforms.color1, lerpSpeed);
        }
        if (targetUniforms.color2) {
            uniforms.u_color2.value.lerp(targetUniforms.color2, lerpSpeed);
        }
        if (targetUniforms.color3) {
            uniforms.u_color3.value.lerp(targetUniforms.color3, lerpSpeed);
        }
    }
}

// Trigger a ripple at a specific point on the blob surface
let nextRippleIndex = 0;
export function triggerRipple(uniforms, origin) {
    uniforms.u_rippleOrigins.value[nextRippleIndex].copy(origin);
    uniforms.u_rippleProgress.value[nextRippleIndex] = 0.0;
    nextRippleIndex = (nextRippleIndex + 1) % 4;
}

// Trigger click deformation at a point
export function triggerClick(uniforms, point) {
    uniforms.u_clickPos.value.copy(point);
    uniforms.u_clickStrength.value = 1.0;
}

// Trigger event pulse
export function triggerPulse(uniforms, intensity = 0.15) {
    uniforms.u_eventPulse.value = Math.min(uniforms.u_eventPulse.value + intensity, 1.0);
}
