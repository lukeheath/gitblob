// GLSL Shader source strings for the morphing blob

// Ashima Arts simplex noise (MIT license) + FBM + displacement
export const vertexShader = /* glsl */ `
uniform float u_time;
uniform float u_noiseScale;
uniform float u_noiseAmplitude;
uniform float u_noiseSpeed;
uniform int u_octaves;
uniform float u_baseScale;
uniform vec3 u_mousePos;
uniform float u_mouseInfluence;
uniform float u_eventPulse;

// Click interaction
uniform vec3 u_clickPos;
uniform float u_clickStrength;

// Ripple system
uniform vec3 u_rippleOrigins[4];
uniform float u_rippleProgress[4];

varying float vDisplacement;
varying vec3 vNormal_w;
varying vec3 vWorldPos;

// --- Simplex noise (Ashima Arts) ---
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

    vec3 i = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);

    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);

    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;

    i = mod289(i);
    vec4 p = permute(permute(permute(
        i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0))
      + i.x + vec4(0.0, i1.x, i2.x, 1.0));

    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;

    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);

    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);

    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);

    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));

    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);

    vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;

    vec4 m = max(0.5 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
    m = m * m;
    return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

// --- FBM ---
float fbm(vec3 p, int octaves) {
    float value = 0.0;
    float amplitude = 0.5;
    float frequency = 1.0;
    for (int i = 0; i < 8; i++) {
        if (i >= octaves) break;
        value += amplitude * snoise(p * frequency);
        frequency *= 2.0;
        amplitude *= 0.5;
    }
    return value;
}

void main() {
    // Animated noise sample point
    vec3 noisePos = position * u_noiseScale + vec3(u_time * u_noiseSpeed * 0.3, u_time * u_noiseSpeed * 0.2, u_time * u_noiseSpeed * 0.4);

    // FBM displacement
    float displacement = fbm(noisePos, u_octaves) * u_noiseAmplitude;

    // Mouse influence: attract vertices toward mouse position
    float mouseDist = length(position - u_mousePos);
    float mouseEffect = u_mouseInfluence * smoothstep(2.0, 0.0, mouseDist);
    displacement += mouseEffect * 0.15;

    // Event pulse: uniform radial expansion
    displacement += u_eventPulse * 0.12;

    // Click pull: vertices near click point get pulled outward
    if (u_clickStrength > 0.01) {
        float clickDist = distance(normalize(position), normalize(u_clickPos));
        float clickEffect = u_clickStrength * exp(-clickDist * clickDist * 8.0);
        displacement += clickEffect * 0.4;
    }

    // Ripple effects
    for (int i = 0; i < 4; i++) {
        if (u_rippleProgress[i] >= 1.0) continue;
        float dist = distance(normalize(position), normalize(u_rippleOrigins[i]));
        float ripple = sin(dist * 20.0 - u_rippleProgress[i] * 25.0)
                     * exp(-dist * 4.0)
                     * (1.0 - u_rippleProgress[i]);
        displacement += ripple * 0.06;
    }

    // Scale and displace
    vec3 newPosition = position * u_baseScale + normal * displacement;

    vDisplacement = displacement;
    vNormal_w = normalize(normalMatrix * normal);
    vWorldPos = (modelMatrix * vec4(newPosition, 1.0)).xyz;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(newPosition, 1.0);
}
`;

export const fragmentShader = /* glsl */ `
uniform vec3 u_color1;
uniform vec3 u_color2;
uniform vec3 u_color3;
uniform float u_eventPulse;
uniform float u_time;
uniform vec3 u_clickPos;
uniform float u_clickStrength;

varying float vDisplacement;
varying vec3 vNormal_w;
varying vec3 vWorldPos;

void main() {
    // Mix three colors based on displacement height
    vec3 color = mix(u_color1, u_color2, smoothstep(-0.2, 0.25, vDisplacement));
    color = mix(color, u_color3, smoothstep(0.15, 0.5, vDisplacement));

    // Simple diffuse lighting
    vec3 lightDir = normalize(vec3(1.0, 1.0, 2.0));
    float diff = max(dot(vNormal_w, lightDir), 0.0) * 0.5 + 0.5;
    color *= diff;

    // Fresnel rim glow
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(viewDir, vNormal_w), 0.0), 3.0);
    color += fresnel * 0.35 * u_color3;

    // Subtle iridescent shimmer based on view angle and time
    float shimmer = sin(dot(vNormal_w, viewDir) * 8.0 + u_time * 0.5) * 0.03;
    color += shimmer;

    // Event pulse flash
    color += vec3(u_eventPulse * 0.25);

    // Click flash: bright glow near click point
    if (u_clickStrength > 0.01) {
        float clickDist = distance(normalize(vWorldPos), normalize(u_clickPos));
        float clickGlow = u_clickStrength * exp(-clickDist * clickDist * 6.0);
        color += vec3(clickGlow * 0.8, clickGlow * 0.6, clickGlow * 1.0);
    }

    gl_FragColor = vec4(color, 1.0);
}
`;

// Particle shaders
export const particleVertexShader = /* glsl */ `
attribute float a_life;
attribute float a_size;
attribute vec3 a_color;

varying float vLife;
varying vec3 vColor;

void main() {
    vLife = a_life;
    vColor = a_color;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    // Reduced distance falloff so particles stay visible when far away
    // Min size ensures they never shrink to background-star size
    float distScale = 300.0 / max(-mvPosition.z, 0.5);
    float rawSize = a_size * distScale * a_life;
    float minSize = a_size * 40.0 * a_life; // floor: always at least this big
    float birthPulse = 1.0 + smoothstep(0.9, 1.0, a_life) * 0.5;
    gl_PointSize = max(rawSize, minSize) * birthPulse;
    gl_Position = projectionMatrix * mvPosition;
}
`;

export const particleFragmentShader = /* glsl */ `
varying float vLife;
varying vec3 vColor;

void main() {
    // Circular particle with hot core and soft glow
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float alpha = smoothstep(0.5, 0.1, dist) * vLife;

    // Hot white core that fades to the event color at edges
    float core = smoothstep(0.3, 0.0, dist);
    vec3 color = mix(vColor, vec3(1.0), core * 0.6);
    // Brighten as they approach the blob (near death)
    color += vec3(0.3) * (1.0 - vLife);

    gl_FragColor = vec4(color, alpha);
}
`;
