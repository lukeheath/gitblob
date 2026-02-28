import { getEventConfig } from './particles.js';

const MAX_FEED_ITEMS = 10;

let feedEl, statsEl, rateLimitEl, loadingEl, errorEl, inputEl;

export function initUI(onSubmit) {
    inputEl = document.getElementById('repo-input');
    const form = document.getElementById('repo-form');
    feedEl = document.getElementById('event-feed');
    statsEl = document.getElementById('repo-stats');
    rateLimitEl = document.getElementById('rate-limit');
    loadingEl = document.getElementById('loading');
    errorEl = document.getElementById('error-msg');

    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const value = inputEl.value.trim();
        if (value) onSubmit(value);
    });
}

export function showLoading(show) {
    loadingEl.style.display = show ? 'block' : 'none';
    errorEl.style.display = 'none';
}

export function showError(msg) {
    errorEl.textContent = msg;
    errorEl.style.display = 'block';
    loadingEl.style.display = 'none';
}

export function updateStats(repoData, metrics) {
    const { stars, forks, openIssues, contributors } = repoData;

    function formatNum(n) {
        if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
        if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
        return n.toString();
    }

    let html = `
        <div class="stat-row">
            <span class="stat-item">&#9733; ${formatNum(stars)}</span>
            <span class="stat-item">&#9909; ${formatNum(forks)}</span>
            <span class="stat-item">&#9888; ${formatNum(openIssues)}</span>
            <span class="stat-item">&#9775; ${contributors}</span>
        </div>
    `;

    if (metrics.topLanguages.length > 0) {
        html += '<div class="lang-bar">';
        for (const lang of metrics.topLanguages) {
            html += `<span class="lang-item" style="color:${lang.color}">${lang.name} ${lang.percent}%</span>`;
        }
        html += '</div>';
    }

    statsEl.innerHTML = html;
    statsEl.style.display = 'block';
}

// Format a GitHub event for the feed
function eventLabel(event) {
    const actor = event.actor?.login || 'someone';
    const type = event.type;

    switch (type) {
        case 'PushEvent': {
            const count = event.payload?.commits?.length || 0;
            return `<b>${actor}</b> pushed ${count} commit${count !== 1 ? 's' : ''}`;
        }
        case 'WatchEvent':
            return `<b>${actor}</b> starred the repo`;
        case 'ForkEvent':
            return `<b>${actor}</b> forked the repo`;
        case 'IssuesEvent': {
            const action = event.payload?.action || 'updated';
            const num = event.payload?.issue?.number;
            return `<b>${actor}</b> ${action} issue ${num ? '#' + num : ''}`;
        }
        case 'PullRequestEvent': {
            const action = event.payload?.action || 'updated';
            const num = event.payload?.pull_request?.number;
            return `<b>${actor}</b> ${action} PR ${num ? '#' + num : ''}`;
        }
        case 'CreateEvent': {
            const refType = event.payload?.ref_type || 'ref';
            const ref = event.payload?.ref || '';
            return `<b>${actor}</b> created ${refType} ${ref}`;
        }
        case 'DeleteEvent': {
            const refType = event.payload?.ref_type || 'ref';
            return `<b>${actor}</b> deleted ${refType}`;
        }
        case 'IssueCommentEvent': {
            const num = event.payload?.issue?.number;
            return `<b>${actor}</b> commented on #${num || '?'}`;
        }
        case 'ReleaseEvent':
            return `<b>${actor}</b> published a release`;
        case 'PullRequestReviewEvent': {
            const num = event.payload?.pull_request?.number;
            return `<b>${actor}</b> reviewed PR #${num || '?'}`;
        }
        default:
            return `<b>${actor}</b> triggered ${type.replace('Event', '')}`;
    }
}

function timeAgo(dateStr) {
    const diff = Date.now() - new Date(dateStr).getTime();
    const secs = Math.floor(diff / 1000);
    if (secs < 60) return `${secs}s ago`;
    const mins = Math.floor(secs / 60);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
}

export function addEvents(events) {
    for (const event of events) {
        const config = getEventConfig(event.type);
        const item = document.createElement('div');
        item.className = 'feed-item';
        item.innerHTML = `
            <span class="feed-dot" style="background:${config.color}"></span>
            <span class="feed-text">${eventLabel(event)}</span>
            <span class="feed-time">${timeAgo(event.created_at)}</span>
        `;
        feedEl.appendChild(item);

        // Trigger fade-in
        requestAnimationFrame(() => item.classList.add('visible'));
    }

    // Trim old items
    while (feedEl.children.length > MAX_FEED_ITEMS) {
        feedEl.removeChild(feedEl.firstChild);
    }

    // Scroll to bottom
    feedEl.scrollTop = feedEl.scrollHeight;
}

export function clearFeed() {
    feedEl.innerHTML = '';
    statsEl.style.display = 'none';
}

export function updateRateLimit(remaining, reset) {
    if (remaining == null) {
        rateLimitEl.textContent = '';
        return;
    }
    let text = `API: ${remaining} req left`;
    if (remaining <= 5 && reset) {
        const resetDate = new Date(reset);
        const mins = Math.max(0, Math.ceil((resetDate - Date.now()) / 60000));
        text += ` (resets in ${mins}m)`;
    }
    rateLimitEl.textContent = text;
}

export function setInputValue(value) {
    if (inputEl) inputEl.value = value;
}
