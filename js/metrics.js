import * as THREE from 'three';

// GitHub Linguist language colors (top ~35)
const LANGUAGE_COLORS = {
    'JavaScript': '#f1e05a',
    'TypeScript': '#3178c6',
    'Python': '#3572A5',
    'Java': '#b07219',
    'Go': '#00ADD8',
    'Rust': '#dea584',
    'C++': '#f34b7d',
    'C': '#555555',
    'C#': '#178600',
    'Ruby': '#701516',
    'PHP': '#4F5D95',
    'Swift': '#F05138',
    'Kotlin': '#A97BFF',
    'Dart': '#00B4AB',
    'Scala': '#c22d40',
    'Shell': '#89e051',
    'Lua': '#000080',
    'Perl': '#0298c3',
    'Haskell': '#5e5086',
    'Elixir': '#6e4a7e',
    'Clojure': '#db5855',
    'R': '#198CE7',
    'MATLAB': '#e16737',
    'Julia': '#a270ba',
    'Vim Script': '#199f4b',
    'Objective-C': '#438eff',
    'HTML': '#e34c26',
    'CSS': '#563d7c',
    'SCSS': '#c6538c',
    'Vue': '#41b883',
    'Svelte': '#ff3e00',
    'Zig': '#ec915c',
    'Nim': '#ffc200',
    'OCaml': '#3be133',
    'Erlang': '#B83998',
};

function langColor(language) {
    return new THREE.Color(LANGUAGE_COLORS[language] || '#6366f1');
}

function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
}

// Compute visual metrics from repo data
export function computeMetrics(repoData) {
    const {
        stars, forks, openIssues, watchers, contributors,
        languages, createdAt, pushedAt
    } = repoData;

    // --- Size ---
    const baseScale = clamp(0.6 + Math.log10(stars + 1) * 0.1, 0.6, 1.2);

    // --- Shape complexity ---
    const octaves = clamp(2 + Math.floor(Math.log10(forks + 1)), 2, 4);
    const languageCount = Object.keys(languages).length;
    const noiseScale = clamp(0.8 + languageCount * 0.1, 0.8, 2.0);
    const noiseAmplitude = clamp(0.15 + Math.log10(openIssues + 1) * 0.06, 0.15, 0.4);

    // --- Motion speed ---
    const ageMs = Date.now() - new Date(createdAt).getTime();
    const ageDays = ageMs / (1000 * 60 * 60 * 24);
    // Young repos are fast, old repos are calm
    let noiseSpeed;
    if (ageDays < 365) {
        noiseSpeed = 1.0 + (1 - ageDays / 365) * 0.5; // 1.0 - 1.5
    } else if (ageDays > 1825) {
        noiseSpeed = 0.3 + (1 - Math.min((ageDays - 1825) / 1825, 1)) * 0.2; // 0.3 - 0.5
    } else {
        // 1-5 years: interpolate from 1.0 down to 0.5
        const t = (ageDays - 365) / (1825 - 365);
        noiseSpeed = 1.0 - t * 0.5;
    }

    // Boost if recently pushed
    const pushRecencyMs = Date.now() - new Date(pushedAt).getTime();
    const pushRecencyHours = pushRecencyMs / (1000 * 60 * 60);
    if (pushRecencyHours < 24) noiseSpeed *= 1.5;
    else if (pushRecencyHours < 168) noiseSpeed *= 1.2;

    // --- Colors (from top 3 languages) ---
    const langEntries = Object.entries(languages).sort((a, b) => b[1] - a[1]);
    const totalBytes = langEntries.reduce((sum, [, v]) => sum + v, 0);

    let color1, color2, color3;
    if (langEntries.length >= 3) {
        color1 = langColor(langEntries[0][0]);
        color2 = langColor(langEntries[1][0]);
        color3 = langColor(langEntries[2][0]);
    } else if (langEntries.length === 2) {
        color1 = langColor(langEntries[0][0]);
        color2 = langColor(langEntries[1][0]);
        color3 = color1.clone().lerp(new THREE.Color('#ffffff'), 0.3);
    } else if (langEntries.length === 1) {
        color1 = langColor(langEntries[0][0]);
        color2 = color1.clone().lerp(new THREE.Color('#ffffff'), 0.2);
        color3 = color1.clone().lerp(new THREE.Color('#ffffff'), 0.4);
    } else {
        // No languages detected
        color1 = new THREE.Color(0x6366f1);
        color2 = new THREE.Color(0x8b5cf6);
        color3 = new THREE.Color(0xa78bfa);
    }

    // --- Bloom ---
    const bloomStrength = clamp(0.5 + Math.log10(watchers + 1) * 0.06, 0.5, 0.9);

    // --- Auto-rotate speed ---
    const autoRotateSpeed = clamp(0.3 + contributors * 0.02, 0.3, 2.0);

    // --- Language proportions for stats display ---
    const topLanguages = langEntries.slice(0, 5).map(([name, bytes]) => ({
        name,
        percent: Math.round((bytes / totalBytes) * 100),
        color: LANGUAGE_COLORS[name] || '#6366f1',
    }));

    return {
        baseScale,
        octaves,
        noiseScale,
        noiseAmplitude,
        noiseSpeed: clamp(noiseSpeed, 0.2, 2.0),
        color1,
        color2,
        color3,
        bloomStrength,
        autoRotateSpeed,
        topLanguages,
    };
}
