const chatState = {
    ws:            null,
    currentUserID: null,
    messages:      [],   // all loaded messages, oldest-first
    offset:        0,
    loading:       false,
    exhausted:     false,
    unread:        {},   // { [userID]: count }
};

let cachedUsers = [];

//  Connection state

function setConnectionState(state) {
    const dot   = document.getElementById('conn-dot');
    const text  = document.getElementById('conn-text');
    const psDot = document.getElementById('ps-conn-dot');
    const cls   = state === 'live' ? '' : (' ' + state);
    if (dot)   dot.className   = 'conn-dot' + cls;
    if (psDot) psDot.className = 'conn-dot' + cls;
    if (text)  text.textContent = state === 'live' ? 'Live' : state === 'degraded' ? 'Reconnecting…' : 'Offline';
}

//  WebSocket

function initWebSocket() {
    // Avoid opening a second socket if one is already live/connecting.
    if (chatState.ws && (chatState.ws.readyState === WebSocket.OPEN || chatState.ws.readyState === WebSocket.CONNECTING)) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    chatState.ws = ws;

    ws.onopen = () => setConnectionState('live');

    ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        switch (msg.type) {
            case 'message':      handleIncomingMessage(msg); break;
            case 'typing':       handleTypingEvent(msg); break;
            case 'post':         handleNewPostBroadcast(msg); break;
            case 'user_online':  setUserOnline(msg.user_id, true);  break;
            case 'user_offline': setUserOnline(msg.user_id, false); break;
            case 'session_replaced': handleSessionReplaced(); break;
        }
    };

    ws.onclose = () => {
        setConnectionState('offline');
        if (window.currentUser) {
            setConnectionState('degraded');
            setTimeout(initWebSocket, 3000);
        }
    };
    ws.onerror = () => ws.close();
}

// Signing in from another location invalidates the current session. We need to clear the state and show the login screen.

function handleSessionReplaced() {
    window.currentUser = null;
    if (chatState.ws) {
        chatState.ws.onclose = null;
        chatState.ws.close();
    }
    chatState.ws = null;
    document.querySelectorAll('.user-menu.open').forEach(m => m.classList.remove('open'));
    showAuth();
    showToast({
        kind: 'system',
        who:  'Signed out',
        text: 'Your account was signed in from another location.',
    });
}

//  User list 

async function loadUserList() {
    try {
        const users = await api.users();
        cachedUsers = users || [];
        filterUserList();
    } catch (e) {
        console.error('Failed to load users:', e);
    }
}

const debouncedLoadUserList = debounce(loadUserList, 300);

function filterUserList() {
    const q = (document.getElementById('user-search')?.value || '').trim().toLowerCase();
    const list = q ? cachedUsers.filter(u => u.nickname.toLowerCase().includes(q)) : cachedUsers;
    renderUserList(list);
}

function renderUserList(users) {
    const ul = document.getElementById('user-list');
    ul.innerHTML = '';

    if (!users.length) {
        ul.innerHTML = '<li style="padding:16px 10px; font-size:13px; color:var(--ink-3);">No other users yet.</li>';
        return;
    }

    const online  = users.filter(u => u.online);
    const offline = users.filter(u => !u.online);

    if (online.length) {
        ul.insertAdjacentHTML('beforeend',
            `<div class="section-label"><span class="dot"></span>Online<span class="count">${online.length}</span></div>`);
        online.forEach(u => ul.appendChild(buildUserRow(u)));
    }
    if (offline.length) {
        ul.insertAdjacentHTML('beforeend',
            `<div class="section-label"><span class="dot offline"></span>Offline<span class="count">${offline.length}</span></div>`);
        offline.forEach(u => ul.appendChild(buildUserRow(u)));
    }
}

function buildUserRow(user) {
    const li = document.createElement('li');
    li.className = 'user-row ' + (user.online ? 'online' : 'offline');
    li.dataset.userId = user.id;
    const initial = (user.nickname || '?')[0].toUpperCase();
    const unread = chatState.unread[user.id] || 0;

    let lastLine = '';
    if (user.last_message) {
        const isMe = window.currentUser && user.last_sender_id === window.currentUser.id;
        const preview = (isMe ? 'You: ' : '') + user.last_message;
        lastLine = `<span class="last">${escapeHtml(preview)}</span>`;
    } else {
        lastLine = `<span class="last" style="font-style:italic;color:var(--ink-4);">No messages yet</span>`;
    }

    const timeLine = user.last_message_at
        ? `<span class="time">${formatRelativeShort(user.last_message_at)}</span>`
        : '';
    const unreadBadge = unread > 0 ? `<span class="unread">${unread > 99 ? '99+' : unread}</span>` : '';
    const metaHtml = (timeLine || unreadBadge)
        ? `<div class="meta">${timeLine}${unreadBadge}</div>`
        : '';

    li.innerHTML =
        `<div class="avatar">${escapeHtml(initial)}</div>` +
        `<div class="info"><span class="name">${escapeHtml(user.nickname)}</span>${lastLine}</div>` +
        metaHtml;
    li.addEventListener('click', () => openChat(user.id, user.nickname));
    return li;
}

function setUserOnline(userID, isOnline) {
    debouncedLoadUserList();
}

//  Open / close chat 

async function openChat(userID, nickname) {
    chatState.currentUserID = userID;
    chatState.messages      = [];
    chatState.offset        = 0;
    chatState.loading       = false;
    chatState.exhausted     = false;

    delete chatState.unread[userID];
    const li = document.querySelector(`#user-list [data-user-id="${userID}"]`);
    if (li) li.querySelector('.unread')?.closest('.meta')?.remove();

    const user = cachedUsers.find(u => u.id === userID);
    document.getElementById('chat-avatar').textContent = (nickname || '?')[0].toUpperCase();
    document.getElementById('chat-name').textContent   = nickname;
    document.getElementById('chat-status').textContent =
        user?.online ? 'Online' : 'Offline';
    document.getElementById('chat-head').classList.toggle('online', user?.online || false);

    document.getElementById('chat-panel').classList.add('open');
    document.getElementById('chat-messages').innerHTML = '';

    await fetchAndPrepend();
    const body = document.getElementById('chat-messages');
    body.scrollTop = body.scrollHeight;

    body.onscroll = throttle(() => {
        if (body.scrollTop < 50 && !chatState.loading && !chatState.exhausted) fetchAndPrepend();
    }, 300);
}

function closeChat() {
    _sendTypingStop();
    document.getElementById('chat-panel').classList.remove('open');
    chatState.currentUserID = null;
}

//  Message loading 

async function fetchAndPrepend() {
    if (chatState.loading || chatState.exhausted || !chatState.currentUserID) return;
    chatState.loading = true;

    try {
        const messages = await api.history(chatState.currentUserID, chatState.offset);
        if (!messages || messages.length === 0) { chatState.exhausted = true; return; }

        chatState.offset += messages.length;
        // API returns newest-first; reverse so we have oldest-first
        chatState.messages = [...messages].reverse().concat(chatState.messages);
        if (messages.length < 10) chatState.exhausted = true;
    } catch (e) {
        console.error('Failed to load history:', e);
    } finally {
        chatState.loading = false;
    }

    const body = document.getElementById('chat-messages');
    const prevHeight = body.scrollHeight;
    renderMessages();
    // Keep scroll position when prepending older messages
    if (chatState.offset > chatState.messages.length) {
        body.scrollTop = body.scrollHeight - prevHeight;
    }
}

//  Render all messages

// Sender label shown above the first message of each consecutive run.
function senderLabel(msg, isMe) {
    const name = isMe ? 'You' : (msg.sender_nickname || 'User');
    return `<div class="sender">${escapeHtml(name)}</div>`;
}

// Message stamp: full date + time, e.g. "19/06/2026, 2:57 AM".
function formatStamp(dateStr) {
    const d    = new Date(dateStr);
    const date = d.toLocaleDateString('en-GB'); // dd/mm/yyyy
    const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return `${date}, ${time}`;
}

function renderMessages() {
    const body = document.getElementById('chat-messages');
    if (!body) return;

    const msgs = chatState.messages;
    let html = '';

    if (!chatState.exhausted && msgs.length > 0) {
        html += `<div class="day-divider" id="load-more-row">
                    <span class="text" style="cursor:pointer;text-decoration:underline;text-underline-offset:3px;">
                        Load earlier
                    </span>
                 </div>`;
    }

    let lastDay = null;

    for (let i = 0; i < msgs.length; i++) {
        const m    = msgs[i];
        const prev = msgs[i - 1];
        const next = msgs[i + 1];

        const mTs    = new Date(m.created_at).getTime();
        const prevTs = prev ? new Date(prev.created_at).getTime() : 0;
        const nextTs = next ? new Date(next.created_at).getTime() : Infinity;

        const day = new Date(m.created_at).toDateString();
        if (day !== lastDay) {
            html += `<div class="day-divider"><span class="text">${formatDay(m.created_at)}</span></div>`;
            lastDay = day;
        }

        const isFirst = !prev || prev.sender_id !== m.sender_id || (mTs - prevTs) > 5 * 60_000;
        const isLast  = !next || next.sender_id !== m.sender_id || (nextTs - mTs) > 5 * 60_000;
        const isMe    = window.currentUser && m.sender_id === window.currentUser.id;

        html += `<div class="msg ${isMe ? 'me' : 'them'}${isFirst ? ' first' : ''}${isLast ? ' last' : ''}">
                    ${isFirst ? senderLabel(m, isMe) : ''}
                    <div class="bubble">${escapeHtml(m.content)}</div>
                    ${isLast ? `<div class="stamp">${formatStamp(m.created_at)}</div>` : ''}
                 </div>`;
    }

    body.innerHTML = html;

    document.getElementById('load-more-row')?.addEventListener('click', fetchAndPrepend);
}

//  Append a single incoming/sent message 

function appendMessage(msg) {
    chatState.messages.push(msg);
    const body = document.getElementById('chat-messages');
    if (!body) return;

    const msgs = chatState.messages;
    const i    = msgs.length - 1;
    const prev = msgs[i - 1];

    const mTs    = new Date(msg.created_at).getTime();
    const prevTs = prev ? new Date(prev.created_at).getTime() : 0;

    // If prev was the last in its run, remove its 'last' class + stamp so the
    // run visually continues into the new message.
    if (prev && prev.sender_id === msg.sender_id && (mTs - prevTs) <= 5 * 60_000) {
        const prevEl = body.querySelector('.msg:last-child');
        if (prevEl?.classList.contains('last')) {
            prevEl.classList.remove('last');
            prevEl.querySelector('.stamp')?.remove();
        }
    }

    const isFirst = !prev || prev.sender_id !== msg.sender_id || (mTs - prevTs) > 5 * 60_000;
    const isMe    = window.currentUser && msg.sender_id === window.currentUser.id;

    const el = document.createElement('div');
    el.className = `msg ${isMe ? 'me' : 'them'} arriving${isFirst ? ' first' : ''} last`;
    el.innerHTML = `${isFirst ? senderLabel(msg, isMe) : ''}
                    <div class="bubble">${escapeHtml(msg.content)}</div>
                    <div class="stamp">${formatStamp(msg.created_at)}</div>`;
    const bubble = body.querySelector('#typing-bubble');
    if (bubble) body.insertBefore(el, bubble);
    else        body.appendChild(el);
    body.scrollTop = body.scrollHeight;
}

//  Incoming WebSocket message

function handleIncomingMessage(msg) {
    const isFromOther = msg.from_id === chatState.currentUserID;
    const isFromSelf  = window.currentUser && msg.from_id === window.currentUser.id;

    if (chatState.currentUserID && (isFromOther || isFromSelf)) {
        if (isFromOther) {
            clearTimeout(_typingTimers[msg.from_id]);
            hideTypingBubble();
            setUserTypingIndicator(msg.from_id, false);
        }
        appendMessage({
            sender_id:       msg.from_id,
            sender_nickname: msg.from_nickname,
            content:         msg.content,
            created_at:      msg.created_at,
        });
    } else if (!isFromSelf) {
        chatState.unread[msg.from_id] = (chatState.unread[msg.from_id] || 0) + 1;
    }

    debouncedLoadUserList();
}

//  Typing - send

let _typingActive    = false;
let _typingStopTimer = null;

function sendTypingStart() {
    if (!chatState.ws || chatState.ws.readyState !== WebSocket.OPEN || !chatState.currentUserID) return;
    if (!_typingActive) {
        _typingActive = true;
        chatState.ws.send(JSON.stringify({ type: 'typing', receiver_id: chatState.currentUserID, on: true }));
    }
    clearTimeout(_typingStopTimer);
    _typingStopTimer = setTimeout(_sendTypingStop, 2000);
}

function _sendTypingStop() {
    _typingActive = false;
    if (!chatState.ws || chatState.ws.readyState !== WebSocket.OPEN || !chatState.currentUserID) return;
    chatState.ws.send(JSON.stringify({ type: 'typing', receiver_id: chatState.currentUserID, on: false }));
}

//  Typing - receive

const _typingTimers = {};

function handleTypingEvent(msg) {
    const userID = msg.from_id;
    if (!userID) return;

    if (msg.on) {
        if (chatState.currentUserID === userID) showTypingBubble();
        setUserTypingIndicator(userID, true);
        clearTimeout(_typingTimers[userID]);
        _typingTimers[userID] = setTimeout(() => {
            if (chatState.currentUserID === userID) hideTypingBubble();
            setUserTypingIndicator(userID, false);
        }, 3000);
    } else {
        clearTimeout(_typingTimers[userID]);
        if (chatState.currentUserID === userID) hideTypingBubble();
        setUserTypingIndicator(userID, false);
    }
}

function showTypingBubble() {
    const body = document.getElementById('chat-messages');
    if (!body || body.querySelector('#typing-bubble')) return;
    const name = cachedUsers.find(u => u.id === chatState.currentUserID)?.nickname
        || document.getElementById('chat-name').textContent || 'User';
    const el = document.createElement('div');
    el.className = 'typing';
    el.id = 'typing-bubble';
    el.innerHTML =
        `<span class="typing-name">${escapeHtml(name)} is typing</span>` +
        '<span class="dots"><span class="dot"></span><span class="dot"></span><span class="dot"></span></span>';
    body.appendChild(el);
    body.scrollTop = body.scrollHeight;
}

function hideTypingBubble() {
    document.getElementById('typing-bubble')?.remove();
}

function setUserTypingIndicator(userID, isTyping) {
    const li = document.querySelector(`#user-list [data-user-id="${userID}"]`);
    if (!li) return;
    const info = li.querySelector('.info');
    if (!info) return;
    const lastEl   = info.querySelector('.last');
    const existing = info.querySelector('.typing-indicator');
    if (isTyping && !existing) {
        if (lastEl) lastEl.hidden = true;
        const el = document.createElement('span');
        el.className = 'typing-indicator';
        el.textContent = 'Typing...';
        info.appendChild(el);
    } else if (!isTyping && existing) {
        existing.remove();
        if (lastEl) lastEl.hidden = false;
    }
}

//  New post broadcast

function handleNewPostBroadcast(msg) {
    showToast({ kind: 'post', who: msg.post_nickname || 'Someone', text: msg.post_title || 'New post published' });
    if (document.getElementById('forum-screen')?.classList.contains('active')) {
        displayPosts();
    }
}

//  Send

function sendMessage() {
    const input   = document.getElementById('chat-input');
    const content = input.value.trim();
    if (!content || !chatState.currentUserID) return;

    if (!chatState.ws || chatState.ws.readyState !== WebSocket.OPEN) {
        alert('Connection lost - please wait a moment and try again.');
        return;
    }

    chatState.ws.send(JSON.stringify({
        type:        'message',
        receiver_id: chatState.currentUserID,
        content,
    }));

    input.value = '';
    input.style.height = 'auto';
    document.getElementById('chat-send').disabled = true;
}

function chatInputKeydown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
}

//  Helpers 

function formatRelativeShort(dateStr) {
    const diff = Date.now() - new Date(dateStr).getTime();
    const s = Math.floor(diff / 1000);
    if (s < 60)  return 'just now';
    const m = Math.floor(s / 60);
    if (m < 60)  return m + 'm';
    const h = Math.floor(m / 60);
    if (h < 24)  return h + 'h';
    const d = Math.floor(h / 24);
    if (d < 7)   return d + 'd';
    return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatDay(dateStr) {
    const d   = new Date(dateStr);
    const now = new Date();
    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    if (d.toDateString() === now.toDateString())  return 'Today';
    if (d.toDateString() === yest.toDateString()) return 'Yesterday';
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function throttle(fn, delay) {
    let last = 0;
    return function (...args) {
        const now = Date.now();
        if (now - last >= delay) { last = now; fn.apply(this, args); }
    };
}

function debounce(fn, delay) {
    let timer;
    return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}

function escapeHtml(str) {
    const el = document.createElement('div');
    el.textContent = str;
    return el.innerHTML;
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('user-search')?.addEventListener('input', filterUserList);
});
