/* ============================================================
   BigQuery Release Notes — Frontend Logic
   ============================================================ */

/** @type {Array<Object>} All fetched entries */
let allEntries = [];
/** @type {string} Current type filter */
let activeType = 'ALL';
/** @type {Object|null} Entry currently staged for tweeting */
let tweetEntry = null;

/* ── DOM refs ── */
const refreshBtn     = document.getElementById('refresh-btn');
const refreshIcon    = document.getElementById('refresh-icon');
const spinnerIcon    = document.getElementById('spinner-icon');
const refreshText    = document.getElementById('refresh-text');
const statusDot      = document.querySelector('.status-dot');
const statusText     = document.getElementById('status-text');
const statusWrap     = document.getElementById('status-indicator');

const stateEmpty     = document.getElementById('state-empty');
const stateLoading   = document.getElementById('state-loading');
const stateError     = document.getElementById('state-error');
const stateNoResults = document.getElementById('state-no-results');
const notesGrid      = document.getElementById('notes-grid');
const statsBar       = document.getElementById('stats-bar');
const filterBar      = document.getElementById('filter-bar');
const errorMessage   = document.getElementById('error-message');

const statCount      = document.getElementById('stat-count');
const statFetched    = document.getElementById('stat-fetched');
const searchInput    = document.getElementById('search-input');

/* ── Helpers ── */
function showOnly(...els) {
  [stateEmpty, stateLoading, stateError, stateNoResults, notesGrid, statsBar, filterBar]
    .forEach(el => el.classList.add('hidden'));
  els.forEach(el => el && el.classList.remove('hidden'));
}

function setStatus(mode, text) {
  statusWrap.className = `status-indicator status-${mode}`;
  statusText.textContent = text;
}

function setRefreshing(loading) {
  refreshBtn.disabled = loading;
  refreshIcon.classList.toggle('hidden', loading);
  spinnerIcon.classList.toggle('hidden', !loading);
  refreshText.textContent = loading ? 'Refreshing…' : 'Refresh';
}

/* ── Fetch ── */
async function fetchReleaseNotes() {
  setRefreshing(true);
  setStatus('loading', 'Fetching…');
  showOnly(stateLoading);

  try {
    const res = await fetch('/api/release-notes');
    const data = await res.json();

    if (!data.success) throw new Error(data.error || 'Unknown error');

    allEntries = data.entries;
    statCount.textContent = data.count;
    statFetched.textContent = data.fetched_at;

    setStatus('success', `${data.count} entries`);
    showOnly(notesGrid, statsBar, filterBar);
    activeType = 'ALL';
    document.querySelectorAll('.chip').forEach(c => {
      c.classList.toggle('chip-active', c.dataset.type === 'ALL');
    });
    searchInput.value = '';
    renderEntries(allEntries);
  } catch (err) {
    console.error(err);
    errorMessage.textContent = err.message || 'Unable to reach the server.';
    setStatus('error', 'Error');
    showOnly(stateError, ...(allEntries.length ? [notesGrid, statsBar, filterBar] : []));
  } finally {
    setRefreshing(false);
  }
}

/* ── Render ── */
function renderEntries(entries) {
  notesGrid.innerHTML = '';

  if (!entries.length) {
    showOnly(stateNoResults, statsBar, filterBar);
    return;
  }

  showOnly(notesGrid, statsBar, filterBar);

  entries.forEach((entry, idx) => {
    const card = buildCard(entry, idx);
    notesGrid.appendChild(card);
  });
}

const TYPE_LABELS = {
  NEW: 'New', FEATURE: 'Feature', FIX: 'Fix',
  UPDATE: 'Update', DEPRECATED: 'Deprecated', BREAKING: 'Breaking',
};

const TYPE_ACCENT = {
  NEW: '#4ade80', FEATURE: '#6da3ff', FIX: '#fbbf24',
  UPDATE: '#22d3ee', DEPRECATED: '#fb923c', BREAKING: '#f87171',
};

function buildCard(entry, idx) {
  const card = document.createElement('article');
  card.className = 'note-card';
  card.style.setProperty('--card-accent', TYPE_ACCENT[entry.type] || 'var(--blue)');

  const typeLabel = TYPE_LABELS[entry.type] || entry.type;

  const truncate = (str, max) => str && str.length > max ? str.slice(0, max) + '…' : (str || '');

  card.innerHTML = `
    <div class="card-top">
      <div class="card-badges">
        <span class="badge badge-${entry.type}">${typeLabel}</span>
      </div>
      <span class="card-date">${entry.date || ''}</span>
    </div>
    <h2 class="card-title" title="${escHtml(entry.title)}">${escHtml(entry.title)}</h2>
    <p class="card-excerpt">${escHtml(truncate(entry.content_plain, 220))}</p>
    <div class="card-footer">
      ${entry.link
        ? `<a class="card-link" href="${escHtml(entry.link)}" target="_blank" rel="noopener">
            View on docs
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="7" y1="17" x2="17" y2="7"></line>
              <polyline points="7 7 17 7 17 17"></polyline>
            </svg>
           </a>`
        : '<span></span>'
      }
      <div class="card-actions">
        <button class="btn-share" onclick="openTweetModal(${idx})" aria-label="Share on X (Twitter)">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.746l7.73-8.835L1.254 2.25H8.08l4.253 5.622 5.911-5.622zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z"/>
          </svg>
          Share
        </button>
      </div>
    </div>
  `;
  return card;
}

/* ── Filter / Search ── */
function setTypeFilter(chipEl) {
  activeType = chipEl.dataset.type;
  document.querySelectorAll('.chip').forEach(c => {
    c.classList.toggle('chip-active', c === chipEl);
  });
  applyFilters();
}

function applyFilters() {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = allEntries.filter(e => {
    const typeMatch = activeType === 'ALL' || e.type === activeType;
    const textMatch = !query ||
      (e.title || '').toLowerCase().includes(query) ||
      (e.content_plain || '').toLowerCase().includes(query);
    return typeMatch && textMatch;
  });
  renderEntries(filtered);
}

/* ── Tweet Modal ── */
function openTweetModal(idx) {
  // idx refers to position in currently filtered list — search the allEntries array
  // Since card index maps to rendered order, re-derive current filtered list
  const query = searchInput.value.trim().toLowerCase();
  const filtered = allEntries.filter(e => {
    const typeMatch = activeType === 'ALL' || e.type === activeType;
    const textMatch = !query ||
      (e.title || '').toLowerCase().includes(query) ||
      (e.content_plain || '').toLowerCase().includes(query);
    return typeMatch && textMatch;
  });

  tweetEntry = filtered[idx];
  if (!tweetEntry) return;

  // Build preview
  const preview = document.getElementById('modal-entry-preview');
  preview.innerHTML = `
    <div class="modal-preview-badge">
      <span class="badge badge-${tweetEntry.type}">${TYPE_LABELS[tweetEntry.type] || tweetEntry.type}</span>
      <span class="modal-preview-date">${tweetEntry.date || ''}</span>
    </div>
    <div class="modal-preview-title">${escHtml(tweetEntry.title)}</div>
  `;

  // Draft default tweet
  const defaultTweet = buildDefaultTweet(tweetEntry);
  const textarea = document.getElementById('tweet-textarea');
  textarea.value = defaultTweet;
  updateCharCount();

  document.getElementById('tweet-modal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  setTimeout(() => textarea.focus(), 80);
}

function buildDefaultTweet(entry) {
  const hashtags = '#BigQuery #GoogleCloud';
  const base = `📢 ${entry.title}`;
  const link = entry.link ? `\n\n🔗 ${entry.link}` : '';
  const tags = `\n\n${hashtags}`;

  let tweet = base + link + tags;
  // Trim title if too long
  if (tweet.length > 280) {
    const overhead = link.length + tags.length + 6; // "📢 " + "…"
    const maxTitle = 280 - overhead;
    const shortTitle = entry.title.slice(0, maxTitle) + '…';
    tweet = `📢 ${shortTitle}${link}${tags}`;
  }
  return tweet.slice(0, 280);
}

function closeTweetModal(event) {
  if (event && event.target !== document.getElementById('tweet-modal')) return;
  document.getElementById('tweet-modal').classList.add('hidden');
  document.body.style.overflow = '';
  tweetEntry = null;
}

function openTweetIntent() {
  const text = document.getElementById('tweet-textarea').value;
  const encoded = encodeURIComponent(text);
  window.open(`https://twitter.com/intent/tweet?text=${encoded}`, '_blank', 'noopener,noreferrer,width=600,height=500');
}

function updateCharCount() {
  const textarea = document.getElementById('tweet-textarea');
  const bar = document.getElementById('char-bar');
  const countEl = document.getElementById('char-count');
  const len = textarea.value.length;
  const pct = (len / 280) * 100;

  bar.style.width = Math.min(pct, 100) + '%';

  if (pct >= 100) {
    bar.style.background = 'var(--red)';
    countEl.className = 'char-count danger';
  } else if (pct >= 85) {
    bar.style.background = 'var(--yellow)';
    countEl.className = 'char-count warn';
  } else {
    bar.style.background = 'var(--blue)';
    countEl.className = 'char-count';
  }
  countEl.textContent = `${len} / 280`;
}

/* ── Utils ── */
function escHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* ── Keyboard shortcuts ── */
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    const modal = document.getElementById('tweet-modal');
    if (!modal.classList.contains('hidden')) closeTweetModal();
  }
  // Ctrl/Cmd + R → refresh
  if ((e.ctrlKey || e.metaKey) && e.key === 'r' && !refreshBtn.disabled) {
    e.preventDefault();
    fetchReleaseNotes();
  }
});

/* ── Auto-load on DOMContentLoaded ── */
document.addEventListener('DOMContentLoaded', () => {
  fetchReleaseNotes();
});
