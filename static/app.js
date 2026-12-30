//  State
let selectedPostID = null;
let activeFilter = 'all';
let _currentPosts = [];

//  Helpers

function escapeHTML(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function formatDate(dateStr) {
    const d = new Date(dateStr);
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${time} ${day}/${month}/${year}`;
}

function formatRelative(dateStr) {
    const diff = Date.now() - new Date(dateStr).getTime();
    const s = Math.floor(diff / 1000);
    if (s < 60) return 'just now';
    const m = Math.floor(s / 60);
    if (m < 60) return m + 'm ago';
    const h = Math.floor(m / 60);
    if (h < 24) return h + 'h ago';
    const d = Math.floor(h / 24);
    if (d < 7) return d + 'd ago';
    return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function iconLike() {
    return `<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 6.5l3.4-3.7c.4-.4 1-.4 1.4 0l.4.4c.6.7.6 1.7 0 2.3L7 6.7h5.4c.9 0 1.6.7 1.6 1.6L13 13c0 .5-.4 1-1 1H4a1 1 0 01-1-1V6.5z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
}
function iconDislike() {
    return `<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M13 9.5L9.6 13.2c-.4.4-1 .4-1.4 0l-.4-.4c-.6-.7-.6-1.7 0-2.3l1.2-1.2H3.6C2.7 9.3 2 8.6 2 7.7L3 3c0-.5.4-1 1-1h8a1 1 0 011 1v6.5z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
}
function iconComment() {
    return `<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M2 4a1 1 0 011-1h10a1 1 0 011 1v6a1 1 0 01-1 1H6l-3 2.5V11a1 1 0 01-1-1V4z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
}

//  Form message helpers

function showFormError(id, msg) {
    const el = document.getElementById(id);
    if (el) el.textContent = msg;
}

function clearFormMsg(id) {
    const el = document.getElementById(id);
    if (el) el.textContent = '';
}

//  Internal display helpers (no pushState)

function _showLoginBox() {
    clearFormMsg('login-err');
    clearFormMsg('reg-err');
    const tabs = document.querySelectorAll('.auth-tab');
    const indicator = document.querySelector('.auth-tab-indicator');
    if (!tabs.length || !indicator) return;
    tabs.forEach(t => t.setAttribute('aria-selected', 'false'));
    tabs[0].setAttribute('aria-selected', 'true');
    indicator.style.left = '0';
    indicator.style.width = '50%';
    document.querySelectorAll('.auth-panel').forEach(p => p.classList.remove('active'));
    document.querySelector('.auth-panel[data-panel="login"]').classList.add('active');
}

function _showRegisterBox() {
    clearFormMsg('login-err');
    clearFormMsg('reg-err');
    const tabs = document.querySelectorAll('.auth-tab');
    const indicator = document.querySelector('.auth-tab-indicator');
    if (!tabs.length || !indicator) return;
    tabs.forEach(t => t.setAttribute('aria-selected', 'false'));
    tabs[1].setAttribute('aria-selected', 'true');
    indicator.style.left = '50%';
    indicator.style.width = '50%';
    document.querySelectorAll('.auth-panel').forEach(p => p.classList.remove('active'));
    document.querySelector('.auth-panel[data-panel="register"]').classList.add('active');
}

//  Screen helpers

// Activate exactly one screen and deactivate every other (auth / forum / post / error).
function activateScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
}

function showAuth() {
    activateScreen('auth-screen');
    _showLoginBox();
    history.pushState({ page: 'login' }, '', '/login');
}

// Set up the logged-in session (header, websocket, user list) without choosing
// which screen to show  shared by the feed view and direct post deep-links.
function enterApp(user) {
    window.currentUser = user;
    const initial = (user.first_name || user.nickname || '?')[0].toUpperCase();
    document.getElementById('me-avatar').textContent = initial;
    document.getElementById('me-name').textContent = user.first_name || user.nickname;
    document.getElementById('me-handle').textContent = '@' + user.nickname;
    initWebSocket();
    loadUserList();
}

function showForum(user) {
    if (user) enterApp(user);
    activateScreen('forum-screen');
    history.pushState({ page: 'forum' }, '', '/home');
    displayPosts();
}

// Clicking the "Forum" wordmark returns to the feed (or login if signed out).
function goHome() {
    if (!window.currentUser) { showAuth(); return; }
    if (document.getElementById('forum-screen').classList.contains('active')) {
        window.scrollTo({ top: 0 });
        displayPosts();
    } else {
        showForum(window.currentUser);
    }
}

async function openPostByParam(param, pushHistory = true) {
    let posts;
    try {
        posts = await api.posts();
    } catch {
        showError(500);
        return;
    }
    const post = (posts || []).find(p =>
        String(p.post_number) === String(param) || String(p.id) === String(param));
    if (!post) {
        showError(404);
        return;
    }
    openPostDetails(post, false, pushHistory);
}

function showRegister() {
    _showRegisterBox();
    history.pushState({ page: 'register' }, '', '/register');
}

function showLogin() {
    _showLoginBox();
    history.pushState({ page: 'login' }, '', '/login');
}

//  HTTP error pages

const ERROR_PAGES = {
    400: { title: 'Bad request',           message: 'The server could not understand that request.' },
    401: { title: 'Unauthorized',          message: 'You need to sign in to view this page.' },
    403: { title: 'Forbidden',             message: "You don't have permission to access this page." },
    404: { title: 'Page not found',        message: "The page you're looking for doesn't exist." },
    405: { title: 'Method not allowed',    message: 'That action is not allowed here.' },
    500: { title: 'Internal server error', message: 'Something went wrong on our end. Please try again.' },
};

// Routes the SPA knows how to render. Anything else > 404.
function isKnownRoute(path) {
    if (['/', '/home', '/login', '/register'].includes(path)) return true;
    if (/^\/post\/[^/]+$/.test(path)) return true;
    return false;
}

function showError(code) {
    const info = ERROR_PAGES[code] || ERROR_PAGES[404];
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById('modal-veil')?.classList.remove('open');
    document.getElementById('error-code').textContent    = code;
    document.getElementById('error-title').textContent   = info.title;
    document.getElementById('error-message').textContent = info.message;
    document.getElementById('error-screen').classList.add('active');
}

//  Boot: restore session on page load

document.addEventListener('DOMContentLoaded', async () => {
    // Auth tab switching
    document.querySelectorAll('.auth-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            if (tab.dataset.tab === 'login') {
                _showLoginBox();
                history.pushState({ page: 'login' }, '', '/login');
            } else {
                _showRegisterBox();
                history.pushState({ page: 'register' }, '', '/register');
            }
        });
    });

    // Auth buttons
    document.getElementById('login-btn').addEventListener('click', login);
    document.getElementById('register-btn').addEventListener('click', register);

    // Enter-key submit
    ['l_id', 'l_pw'].forEach(id => {
        document.getElementById(id).addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
    });
    ['r_nick', 'r_first', 'r_last', 'r_email', 'r_age', 'r_pw'].forEach(id => {
        document.getElementById(id).addEventListener('keydown', e => { if (e.key === 'Enter') register(); });
    });

    // User-chip dropdowns  present on both the forum and post headers, so the
    // user can sign out from anywhere.
    function wireUserChip(chipId, menuId, logoutId, themeId) {
        const chip = document.getElementById(chipId);
        const menu = document.getElementById(menuId);
        if (!chip || !menu) return;
        chip.addEventListener('click', (e) => {
            e.stopPropagation();
            const open = menu.classList.toggle('open');
            chip.setAttribute('aria-expanded', open);
        });
        document.getElementById(logoutId)?.addEventListener('click', logout);
        document.getElementById(themeId)?.addEventListener('click', () => {
            const html = document.documentElement;
            html.dataset.mode = html.dataset.mode === 'dark' ? 'light' : 'dark';
            menu.classList.remove('open');
        });
    }
    wireUserChip('user-chip', 'user-menu', 'logout-btn', 'theme-toggle-btn');
    wireUserChip('ps-user-chip', 'ps-user-menu', 'ps-logout-btn', 'ps-theme-toggle-btn');

    // Click anywhere else closes any open user menu.
    document.addEventListener('click', () => {
        document.querySelectorAll('.user-menu.open').forEach(m => m.classList.remove('open'));
        document.querySelectorAll('.user-chip[aria-expanded="true"]').forEach(c => c.setAttribute('aria-expanded', 'false'));
    });

    // "Forum" wordmark > back to the feed.
    document.querySelectorAll('.app-header .brand').forEach(b => {
        b.addEventListener('click', goHome);
    });

    // Desktop sidebar collapse toggle
    (function () {
        const layout = document.querySelector('.forum-layout');
        const btn = document.getElementById('sidebar-toggle');
        const fab = document.getElementById('fab');
        const COLLAPSED_KEY = 'forum-sidebar-collapsed';

        function setSidebarCollapsed(collapsed) {
            layout.classList.toggle('sidebar-collapsed', collapsed);
            btn.setAttribute('aria-label', collapsed ? 'Expand chat sidebar' : 'Collapse chat sidebar');
            fab.style.right = collapsed ? '24px' : 'calc(320px + 24px)';
            localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0');
        }

        setSidebarCollapsed(localStorage.getItem(COLLAPSED_KEY) === '1');

        btn.addEventListener('click', () => {
            setSidebarCollapsed(!layout.classList.contains('sidebar-collapsed'));
        });
    })();

    // Chat
    document.getElementById('chat-back').addEventListener('click', closeChat);
    document.getElementById('chat-send').addEventListener('click', sendMessage);
    const chatTextarea = document.getElementById('chat-input');
    chatTextarea.addEventListener('keydown', chatInputKeydown);
    chatTextarea.addEventListener('input', () => {
        chatTextarea.style.height = 'auto';
        chatTextarea.style.height = Math.min(chatTextarea.scrollHeight, 100) + 'px';
        document.getElementById('chat-send').disabled =
            !chatTextarea.value.trim() || !chatState.currentUserID;
        sendTypingStart();
    });

    // FAB > open modal
    document.getElementById('fab').addEventListener('click', openCreatePostModal);

    // Modal wiring
    document.getElementById('modal-close').addEventListener('click', closeCreatePostModal);
    document.getElementById('post-cancel').addEventListener('click', closeCreatePostModal);
    document.getElementById('post-submit').addEventListener('click', submitPost);
    document.getElementById('modal-veil').addEventListener('click', (e) => {
        if (e.target === document.getElementById('modal-veil')) closeCreatePostModal();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && document.getElementById('modal-veil').classList.contains('open')) {
            closeCreatePostModal();
        }
    });

    document.querySelectorAll('[data-filter]').forEach(btn => {
        btn.addEventListener('click', () => setFilter(btn.dataset.filter));
    });

    // Error page > back home
    document.getElementById('error-home-btn').addEventListener('click', () => {
        if (window.currentUser) showForum(window.currentUser);
        else showAuth();
    });

    // Session restore
    let user = null;
    try { user = await api.me(); } catch { /* not logged in */ }
    if (user) window.currentUser = user;

    const path = window.location.pathname;

    // Unknown route > 404 page (regardless of auth state)
    if (!isKnownRoute(path)) {
        showError(404);
        return;
    }

    if (user) {
        const postMatch = path.match(/^\/post\/(.+)$/);
        if (postMatch) {
            // Deep-link straight to a post (set up the session, then open it).
            enterApp(user);
            await openPostByParam(decodeURIComponent(postMatch[1]), false);
        } else {
            showForum(user);
        }
    } else {
        activateScreen('auth-screen');
        if (path === '/register') {
            _showRegisterBox();
            history.replaceState({ page: 'register' }, '', '/register');
        } else {
            _showLoginBox();
            history.replaceState({ page: 'login' }, '', '/login');
        }
    }
});

//  Browser back / forward

window.addEventListener('popstate', (e) => {
    const page = e.state?.page;

    // Navigated to an unknown route > 404
    if (!isKnownRoute(window.location.pathname)) {
        showError(404);
        return;
    }

    // A /post/<id> entry > reopen that post (or 404 if it's gone).
    const postMatch = window.location.pathname.match(/^\/post\/(.+)$/);
    if (postMatch && window.currentUser) {
        openPostByParam(decodeURIComponent(postMatch[1]), false);
        return;
    }

    if (page === 'forum') {
        if (window.currentUser) {
            activateScreen('forum-screen');
            displayPosts();
        } else {
            activateScreen('auth-screen');
            _showLoginBox();
        }
    } else if (page === 'post') {
        activateScreen('forum-screen');
        displayPosts();
    } else if (page === 'register') {
        activateScreen('auth-screen');
        _showRegisterBox();
    } else {
        activateScreen('auth-screen');
        _showLoginBox();
    }
});

//  Auth actions

// Mirrors validateRegistration in handlers/auth_handler.go. Returns an error
// message string, or null when valid.
function validateRegister(d) {
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(d.nickname))      return 'Nickname must be 3–20 characters: letters, numbers, or underscores.';
    if (!/^[a-zA-Z][a-zA-Z '-]{0,20}$/.test(d.first_name)) return 'First name must be 1–20 letters.';
    if (!/^[a-zA-Z][a-zA-Z '-]{0,20}$/.test(d.last_name))  return 'Last name must be 1–20 letters.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email))    return 'Please enter a valid email address.';
    if (d.gender !== 'male' && d.gender !== 'female')  return 'Please select a gender.';
    if (!Number.isInteger(d.age) || d.age < 16 || d.age > 120) return 'Age must be between 16 and 120.';
    if (d.password.length < 8)                         return 'Password must be at least 8 characters.';
    if (d.password.length > 72)                        return 'Password must be at most 72 characters.';
    return null;
}

async function register() {
    clearFormMsg('reg-err');
    const data = {
        nickname:   document.getElementById('r_nick').value.trim().toLowerCase(),
        first_name: document.getElementById('r_first').value.trim(),
        last_name:  document.getElementById('r_last').value.trim(),
        email:      document.getElementById('r_email').value.trim().toLowerCase(),
        age:        parseInt(document.getElementById('r_age').value, 10),
        gender:     document.getElementById('r_gender').value,
        password:   document.getElementById('r_pw').value,
    };

    const error = validateRegister(data);
    if (error) { showFormError('reg-err', error); return; }

    try {
        await api.register(data);
        _showLoginBox();
        history.pushState({ page: 'login' }, '', '/login');
    } catch (e) {
        showFormError('reg-err', e.message);
    }
}

async function login() {
    clearFormMsg('login-err');
    try {
        await api.login(
            document.getElementById('l_id').value,
            document.getElementById('l_pw').value,
        );
        const user = await api.me();
        showForum(user);
    } catch (e) {
        showFormError('login-err', e.message);
    }
}

async function logout() {
    try { await api.logout(); } catch { /* ignore */ }
    window.currentUser = null;
    activeFilter = 'all';
    document.querySelectorAll('.user-menu.open').forEach(m => m.classList.remove('open'));
    if (chatState.ws) chatState.ws.close();
    showAuth();
}

//  Create post modal

function openCreatePostModal() {
    showPostError('');
    document.getElementById('modal-veil').classList.add('open');
    document.getElementById('p_title').focus();
}

function closeCreatePostModal() {
    showPostError('');
    document.getElementById('modal-veil').classList.remove('open');
    document.getElementById('p_title').value = '';
    document.getElementById('p_body').value = '';
    document.querySelectorAll('#cat-grid input:checked').forEach(cb => cb.checked = false);
    document.getElementById('p_image').value = '';
}

function showPostError(msg) {
    const err = document.getElementById('post-err');
    const hint = document.getElementById('post-hint');
    if (err) err.textContent = msg;
    if (hint) hint.hidden = !!msg;
}

async function submitPost() {
    const title = document.getElementById('p_title').value.trim();
    const content = document.getElementById('p_body').value.trim();
    const category = Array.from(document.querySelectorAll('#cat-grid input:checked'))
        .map(cb => cb.value).join(',');

    if (!title) { showPostError('Please add a title.'); document.getElementById('p_title').focus(); return; }
    if (!content) { showPostError('Please write some content.'); document.getElementById('p_body').focus(); return; }
    if (!category) { showPostError('Please select at least one category.'); return; }
    showPostError('');

    const imageInput = document.getElementById('p_image');
    const imageFile = imageInput.files[0];
    if (imageFile) {
        const ext = imageFile.name.split('.').pop().toLowerCase();
        if (!['jpg', 'jpeg', 'png', 'svg'].includes(ext)) {
            showToast({ kind: 'system', who: 'Error', text: 'Invalid image type. Use jpg, png, or svg.' });
            return;
        }
    }

    const formData = new FormData();
    formData.append('title', title);
    formData.append('content', content);
    formData.append('category', category);
    if (imageFile) formData.append('image', imageFile);

    const btn = document.getElementById('post-submit');
    btn.disabled = true;
    btn.textContent = 'Publishing…';
    try {
        await api.createPost(formData);
        closeCreatePostModal();
        displayPosts();
        showToast({ kind: 'post', who: 'Published', text: 'Your post is live on the feed.' });
    } catch (e) {
        showToast({ kind: 'system', who: 'Error', text: e.message });
    } finally {
        btn.disabled = false;
        btn.textContent = 'Publish';
    }
}

//  Filters

function setFilter(name) {
    activeFilter = name;
    document.querySelectorAll('[data-filter]').forEach(el => {
        el.classList.toggle('active', el.dataset.filter === name);
    });
    displayPosts();
}

//  Rail counts

function updateRailCounts(posts) {
    const counts = { all: posts.length, general: 0, tech: 0, news: 0, gaming: 0, mine: 0, liked: 0 };
    posts.forEach(p => {
        (p.category || '').split(',').filter(Boolean).forEach(c => { if (c in counts) counts[c]++; });
        if (window.currentUser && p.user_id === window.currentUser.id) counts.mine++;
        if (p.user_reaction === 1) counts.liked++;
    });
    document.querySelectorAll('.rail-item [data-count]').forEach(el => {
        const key = el.dataset.count;
        if (key in counts) el.textContent = counts[key];
    });
}

//  Post card renderer

function renderPostCard(post) {
    const cats = (post.category || '').split(',').filter(Boolean);
    const catTags = cats.map(c => `<span class="cat-tag">${escapeHTML(c)}</span>`).join('');
    const initial = (post.nickname || '?')[0].toUpperCase();
    const excerpt = (post.content || '').replace(/\n+/g, ' ').slice(0, 220);
    const img = post.image_path
        ? `<img class="post-card-image" src="${escapeHTML(post.image_path)}" alt="" loading="lazy">`
        : '';
    return `
        <article class="post-card" data-id="${post.id}">
            <header class="post-card-head">
                <span class="avatar">${escapeHTML(initial)}</span>
                <div class="meta">
                    <span class="author">${escapeHTML(post.nickname || '')}</span>
                    <span class="when">${formatRelative(post.created_at)}</span>
                </div>
                <div class="cats">${catTags}</div>
            </header>
            <h3 class="post-card-title">${escapeHTML(post.title)}</h3>
            <p class="post-card-excerpt">${escapeHTML(excerpt)}</p>
            ${img}
            <footer class="post-card-foot">
                <button class="reaction-btn like${post.user_reaction === 1 ? ' active' : ''}" data-r="like">
                    <span class="ico">${iconLike()}</span><span class="count">${post.like_count || 0}</span>
                </button>
                <button class="reaction-btn dislike${post.user_reaction === -1 ? ' active' : ''}" data-r="dislike">
                    <span class="ico">${iconDislike()}</span><span class="count">${post.dislike_count || 0}</span>
                </button>
                <button class="reaction-btn comments" type="button">
                    <span class="ico">${iconComment()}</span><span class="count">${post.comment_count || 0}</span>
                </button>
            </footer>
        </article>`;
}

//  Posts feed

async function displayPosts() {
    const params = new URLSearchParams();
    if (activeFilter === 'mine') params.set('mine', '1');
    else if (activeFilter === 'liked') params.set('liked', '1');
    else if (activeFilter !== 'all') params.set('category', activeFilter);

    let posts;
    try {
        posts = await api.posts(params.toString());
    } catch (e) {
        showToast({ kind: 'system', who: 'Error', text: 'Failed to load posts: ' + e.message });
        return;
    }

    _currentPosts = posts || [];
    const postsList = document.getElementById('posts-list');
    const feedCount = document.getElementById('feed-count');
    if (feedCount) feedCount.textContent = _currentPosts.length + ' post' + (_currentPosts.length === 1 ? '' : 's');

    if (!_currentPosts.length) {
        const msg = activeFilter === 'mine' ? "You haven't created any posts yet." :
            activeFilter === 'liked' ? "You haven't liked any posts yet." :
                'No posts yet.';
        postsList.innerHTML = `<div class="empty-state"><div class="glyph">0</div><h3>${msg}</h3></div>`;
        updateRailCounts([]);
        return;
    }

    postsList.innerHTML = _currentPosts.map(renderPostCard).join('');
    updateRailCounts(_currentPosts);

    postsList.querySelectorAll('.post-card').forEach(card => {
        const pid = card.dataset.id;
        const post = _currentPosts.find(p => String(p.id) === pid);
        card.addEventListener('click', (e) => {
            if (e.target.closest('.reaction-btn.comments')) {
                if (post) openPostDetails(post, true);
                return;
            }
            if (e.target.closest('.reaction-btn')) return;
            if (post) openPostDetails(post);
        });
        card.querySelectorAll('.reaction-btn[data-r]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const r = btn.dataset.r;
                submitPostReaction(post.id, r === 'like' ? 1 : -1, () => {
                    displayPosts().then(() => {
                        const updated = document.querySelector(`.post-card[data-id="${post.id}"] .reaction-btn[data-r="${r}"]`);
                        if (updated) { updated.classList.add('pop'); setTimeout(() => updated.classList.remove('pop'), 320); }
                    });
                });
            });
        });
    });
}

//  Post detail

function openPostDetails(post, scrollToComments = false, pushHistory = true) {
    selectedPostID = post.id;

    // Populate post-screen header
    if (window.currentUser) {
        const ini = (window.currentUser.first_name || window.currentUser.nickname || '?')[0].toUpperCase();
        const psAvatar = document.getElementById('ps-me-avatar');
        const psName = document.getElementById('ps-me-name');
        const psHandle = document.getElementById('ps-me-handle');
        if (psAvatar) psAvatar.textContent = ini;
        if (psName) psName.textContent = window.currentUser.first_name || window.currentUser.nickname;
        if (psHandle) psHandle.textContent = '@' + window.currentUser.nickname;
    }

    const cats = (post.category || '').split(',').filter(Boolean);
    const catTags = cats.map(c => `<span class="cat-tag">${escapeHTML(c)}</span>`).join('');
    const initial = (post.nickname || '?')[0].toUpperCase();
    const bodyHtml = (post.content || '').split(/\n\n+/).map(p =>
        `<p>${escapeHTML(p).replace(/\n/g, '<br>')}</p>`).join('') || `<p>${escapeHTML(post.content || '')}</p>`;
    const meInitial = window.currentUser
        ? (window.currentUser.first_name || window.currentUser.nickname || '?')[0].toUpperCase()
        : '?';

    document.getElementById('post-detail-content').innerHTML = `
        <a class="back-link" id="back-to-feed">
            <span class="arrow">←</span> Back to feed
        </a>
        <article class="post-article">
            <div class="cats">${catTags}</div>
            <h1>${escapeHTML(post.title)}</h1>
            <div class="author-row">
                <div class="avatar">${escapeHTML(initial)}</div>
                <div>
                    <div class="author-name">${escapeHTML(post.nickname || '')}</div>
                    <div class="author-stamp">${formatDate(post.created_at)}</div>
                </div>
            </div>
            <div class="body">${bodyHtml}</div>
            ${post.image_path ? `<img class="post-img" src="${escapeHTML(post.image_path)}" alt="">` : ''}
            <div class="reactions">
                <button class="reaction-btn like${post.user_reaction === 1 ? ' active' : ''}" data-r="like">
                    <span class="ico">${iconLike()}</span><span class="count">${post.like_count || 0}</span>
                </button>
                <button class="reaction-btn dislike${post.user_reaction === -1 ? ' active' : ''}" data-r="dislike">
                    <span class="ico">${iconDislike()}</span><span class="count">${post.dislike_count || 0}</span>
                </button>
            </div>
        </article>

        <section class="comments-block">
            <div class="head">
                <h3><em>Comments</em></h3>
                <span class="count" id="comment-count"></span>
            </div>
            <div class="comment-composer">
                <div class="avatar">${escapeHTML(meInitial)}</div>
                <div class="field">
                    <textarea id="new-comment" placeholder="Add to the conversation…"></textarea>
                    <div class="actions">
                        <button class="btn-primary" id="post-comment-btn" style="width:auto; padding:9px 18px;">Post comment</button>
                    </div>
                </div>
            </div>
            <div class="comments-list" id="selected-comments-list"></div>
        </section>`;

    // Back link
    document.getElementById('back-to-feed').addEventListener('click', backToForum);

    // Article reactions
    document.querySelectorAll('#post-detail-content .post-article .reaction-btn[data-r]').forEach(btn => {
        btn.addEventListener('click', () => {
            btn.classList.add('pop');
            setTimeout(() => btn.classList.remove('pop'), 320);
            submitPostReaction(post.id, btn.dataset.r === 'like' ? 1 : -1, refreshSelectedPost);
        });
    });

    // Comment submit
    document.getElementById('post-comment-btn').addEventListener('click', () => {
        submitComment(
            selectedPostID,
            document.getElementById('new-comment'),
            document.getElementById('selected-comments-list'),
        );
    });

    // Load comments
    displayComments(selectedPostID, document.getElementById('selected-comments-list'));

    activateScreen('post-screen');
    const postUrl = `/post/${post.post_number || post.id}`;
    const postState = { page: 'post', postID: post.id };
    if (pushHistory) history.pushState(postState, '', postUrl);
    else            history.replaceState(postState, '', postUrl);

    if (scrollToComments) {
        setTimeout(() => document.querySelector('.comments-block')?.scrollIntoView({ behavior: 'smooth' }), 120);
    } else {
        window.scrollTo({ top: 0 });
    }
}

function backToForum() {
    activateScreen('forum-screen');
    history.pushState({ page: 'forum' }, '', '/home');
    displayPosts();
}

//  Comments

function renderComment(comment) {
    const initial = (comment.nickname || '?')[0].toUpperCase();
    return `
        <div class="comment">
            <div class="avatar">${escapeHTML(initial)}</div>
            <div class="body">
                <div class="row">
                    <span class="author">${escapeHTML(comment.nickname || '')}</span>
                    <span class="when">${formatRelative(comment.created_at)}</span>
                </div>
                <div class="text">${escapeHTML(comment.content || '')}</div>
                <div class="reactions">
                    <button class="reaction-btn like${comment.user_reaction === 1 ? ' active' : ''}" data-comment-id="${comment.id}" data-r="like">
                        <span class="ico">${iconLike()}</span><span class="count">${comment.like_count || 0}</span>
                    </button>
                    <button class="reaction-btn dislike${comment.user_reaction === -1 ? ' active' : ''}" data-comment-id="${comment.id}" data-r="dislike">
                        <span class="ico">${iconDislike()}</span><span class="count">${comment.dislike_count || 0}</span>
                    </button>
                </div>
            </div>
        </div>`;
}

async function displayComments(postID, container) {
    container.innerHTML = '<p style="padding:16px 0;color:var(--ink-3);font-size:13px;">Loading…</p>';
    let commentsData;
    try {
        commentsData = await api.comments(postID);
    } catch {
        container.innerHTML = '<p style="padding:16px 0;color:var(--red);font-size:13px;">Failed to load comments.</p>';
        return;
    }

    const countEl = document.getElementById('comment-count');
    if (countEl) {
        const n = commentsData ? commentsData.length : 0;
        countEl.textContent = n + ' comment' + (n === 1 ? '' : 's');
    }

    if (!commentsData || !commentsData.length) {
        container.innerHTML = `<div class="empty-state" style="padding:30px 0;"><p>No comments yet. Start the thread.</p></div>`;
        return;
    }

    container.innerHTML = [...commentsData].reverse().map(renderComment).join('');

    // Wire comment reactions
    container.querySelectorAll('.reaction-btn[data-comment-id]').forEach(btn => {
        btn.addEventListener('click', () => {
            const value = btn.dataset.r === 'like' ? 1 : -1;
            btn.classList.add('pop');
            setTimeout(() => btn.classList.remove('pop'), 320);
            // Update this comment's buttons in place (keeps scroll position),
            // then persist. No full list re-render.
            applyReactionUI(btn.closest('.reactions'), value);
            submitCommentReaction(btn.dataset.commentId, value, postID, container);
        });
    });
}

// Toggle a comment's like/dislike buttons in place, mirroring the server's
// toggle logic (click the active one again to remove it, or switch sides).
function applyReactionUI(reactionsEl, value) {
    const likeBtn    = reactionsEl.querySelector('.reaction-btn[data-r="like"]');
    const dislikeBtn = reactionsEl.querySelector('.reaction-btn[data-r="dislike"]');
    const likeCountEl    = likeBtn.querySelector('.count');
    const dislikeCountEl = dislikeBtn.querySelector('.count');

    let likes    = parseInt(likeCountEl.textContent, 10) || 0;
    let dislikes = parseInt(dislikeCountEl.textContent, 10) || 0;
    const current = likeBtn.classList.contains('active') ? 1
                  : dislikeBtn.classList.contains('active') ? -1 : 0;

    if (current === 1) likes--;
    else if (current === -1) dislikes--;

    const next = current === value ? 0 : value; // clicking the active side clears it
    if (next === 1) likes++;
    else if (next === -1) dislikes++;

    likeBtn.classList.toggle('active', next === 1);
    dislikeBtn.classList.toggle('active', next === -1);
    likeCountEl.textContent    = Math.max(0, likes);
    dislikeCountEl.textContent = Math.max(0, dislikes);
}

async function submitComment(postID, inputEl, container) {
    const content = inputEl.value.trim();
    if (!content) return;
    try {
        await api.addComment(postID, content);
        inputEl.value = '';
        displayComments(postID, container);
    } catch (e) {
        showToast({ kind: 'system', who: 'Error', text: 'Failed to post comment: ' + e.message });
    }
}

//  Reactions

async function submitPostReaction(postID, value, refreshFn) {
    try {
        await api.reactPost(postID, value);
        refreshFn();
    } catch (e) {
        showToast({ kind: 'system', who: 'Error', text: 'Failed to react: ' + e.message });
    }
}

async function submitCommentReaction(commentID, value, postID, container) {
    try {
        await api.reactComment(commentID, value);
        // UI already updated optimistically — nothing more to do.
    } catch (e) {
        showToast({ kind: 'system', who: 'Error', text: 'Failed to react: ' + e.message });
        // On failure, re-sync with the server's true state.
        displayComments(postID, container);
    }
}

async function refreshSelectedPost() {
    if (!selectedPostID) return;
    try {
        const posts = await api.posts();
        const post = posts.find(p => p.id === selectedPostID);
        if (!post) return;
        const likeBtn = document.querySelector('#post-detail-content .post-article .reaction-btn.like');
        const dislikeBtn = document.querySelector('#post-detail-content .post-article .reaction-btn.dislike');
        if (likeBtn) {
            likeBtn.querySelector('.count').textContent = post.like_count || 0;
            likeBtn.classList.toggle('active', post.user_reaction === 1);
        }
        if (dislikeBtn) {
            dislikeBtn.querySelector('.count').textContent = post.dislike_count || 0;
            dislikeBtn.classList.toggle('active', post.user_reaction === -1);
        }
    } catch { /* ignore */ }
}

//  Toasts

function showToast({ kind = 'system', who, text }) {
    const wrap = document.getElementById('toasts');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    const av = (who || '?')[0].toUpperCase();
    const c = kind === 'post' ? 'var(--brown)' : kind === 'system' ? 'var(--green)' : 'var(--blue)';
    el.innerHTML = `
        <div class="avatar" style="background:${c};">${escapeHTML(av)}</div>
        <div class="body">
            <div class="row">
                <span class="who">${escapeHTML(who || '')}</span>
                <span class="stamp">${kind}</span>
            </div>
            <div class="text">${escapeHTML(text || '')}</div>
        </div>`;
    wrap.appendChild(el);
    const dismiss = () => {
        el.classList.add('dismissing');
        setTimeout(() => el.remove(), 280);
    };
    el.addEventListener('click', dismiss);
    setTimeout(dismiss, 5000);
}
