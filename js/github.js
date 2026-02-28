const API_BASE = 'https://api.github.com';

let rateLimitRemaining = null;
let rateLimitReset = null;
let currentEtag = null;
let lastSeenEventId = null;
let pollInterval = null;
let token = null;

export function setToken(t) {
    token = t;
}

export function getRateLimit() {
    return { remaining: rateLimitRemaining, reset: rateLimitReset };
}

function headers() {
    const h = { 'Accept': 'application/vnd.github.v3+json' };
    if (token) h['Authorization'] = `token ${token}`;
    return h;
}

function trackRateLimit(response) {
    const rem = response.headers.get('X-RateLimit-Remaining');
    const reset = response.headers.get('X-RateLimit-Reset');
    if (rem != null) rateLimitRemaining = parseInt(rem);
    if (reset != null) rateLimitReset = parseInt(reset) * 1000; // ms
}

async function apiFetch(path, extraHeaders = {}) {
    const res = await fetch(`${API_BASE}${path}`, {
        headers: { ...headers(), ...extraHeaders }
    });
    trackRateLimit(res);
    return res;
}

// Parse various input formats to { owner, repo }
export function parseRepoInput(input) {
    let s = input.trim();
    // Remove protocol
    s = s.replace(/^https?:\/\//, '');
    // Remove github.com/
    s = s.replace(/^github\.com\//, '');
    // Remove trailing slashes and paths beyond owner/repo
    const parts = s.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    return { owner: parts[0], repo: parts[1] };
}

// Fetch core repo data
export async function fetchRepoData(owner, repo) {
    const [repoRes, langsRes, contribRes] = await Promise.all([
        apiFetch(`/repos/${owner}/${repo}`),
        apiFetch(`/repos/${owner}/${repo}/languages`),
        apiFetch(`/repos/${owner}/${repo}/contributors?per_page=1`),
    ]);

    if (!repoRes.ok) {
        throw new Error(`Repo not found: ${repoRes.status}`);
    }

    const repoData = await repoRes.json();
    const languages = langsRes.ok ? await langsRes.json() : {};

    // Get contributor count from Link header
    let contributorCount = 1;
    if (contribRes.ok) {
        const linkHeader = contribRes.headers.get('Link');
        if (linkHeader) {
            const match = linkHeader.match(/page=(\d+)>;\s*rel="last"/);
            if (match) contributorCount = parseInt(match[1]);
        } else {
            const contribData = await contribRes.json();
            contributorCount = Array.isArray(contribData) ? contribData.length : 1;
        }
    }

    return {
        name: repoData.full_name,
        description: repoData.description,
        stars: repoData.stargazers_count,
        forks: repoData.forks_count,
        openIssues: repoData.open_issues_count,
        watchers: repoData.watchers_count,
        size: repoData.size,
        language: repoData.language,
        createdAt: repoData.created_at,
        pushedAt: repoData.pushed_at,
        languages,
        contributors: contributorCount,
    };
}

// Start polling for events
export function startEventPolling(owner, repo, onNewEvents) {
    stopEventPolling();
    currentEtag = null;
    lastSeenEventId = null;

    async function poll() {
        try {
            const extraHeaders = {};
            if (currentEtag) extraHeaders['If-None-Match'] = currentEtag;

            const res = await apiFetch(`/repos/${owner}/${repo}/events?per_page=30`, extraHeaders);

            if (res.status === 304) return; // no new events
            if (!res.ok) return;

            const newEtag = res.headers.get('ETag');
            if (newEtag) currentEtag = newEtag;

            // Respect X-Poll-Interval
            const pollInt = res.headers.get('X-Poll-Interval');
            if (pollInt) {
                const newInterval = parseInt(pollInt) * 1000;
                if (newInterval !== pollIntervalMs) {
                    pollIntervalMs = newInterval;
                    stopEventPolling();
                    pollInterval = setInterval(poll, pollIntervalMs);
                }
            }

            const events = await res.json();
            if (!Array.isArray(events) || events.length === 0) return;

            if (lastSeenEventId === null) {
                // First poll - just store the latest ID, show last few events
                lastSeenEventId = events[0].id;
                // Show up to 5 initial events
                onNewEvents(events.slice(0, 5).reverse());
                return;
            }

            // Filter to only new events
            const newEvents = [];
            for (const event of events) {
                if (event.id === lastSeenEventId) break;
                newEvents.push(event);
            }

            if (newEvents.length > 0) {
                lastSeenEventId = newEvents[0].id;
                onNewEvents(newEvents.reverse()); // chronological order
            }
        } catch (err) {
            console.warn('Event poll error:', err);
        }
    }

    let pollIntervalMs = 20000;
    poll(); // initial poll
    pollInterval = setInterval(poll, pollIntervalMs);
}

export function stopEventPolling() {
    if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
    }
}
