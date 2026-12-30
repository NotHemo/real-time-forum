// Central fetch wrapper — all HTTP calls go through here.
async function apiFetch(path, options = {}) {
    const isFormData = options.body instanceof FormData;
    const res = await fetch(path, {
        ...(!isFormData && { headers: { 'Content-Type': 'application/json' } }),
        ...options,
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
        const text = await res.text();
        if (!res.ok) throw new Error(text.trim() || 'Request failed');
        return text;
    }

    const body = await res.json();
    if (!res.ok) throw new Error(body.error || body.message || 'Request failed');
    return (body != null && body.data !== undefined) ? body.data : body;
}

const api = {
    // Auth
    me:           ()                     => apiFetch('/api/me'),
    register:     (data)                 => apiFetch('/register', { method: 'POST', body: JSON.stringify(data) }),
    login:        (identifier, password) => apiFetch('/login',    { method: 'POST', body: JSON.stringify({ identifier, password }) }),
    logout:       ()                     => apiFetch('/logout',   { method: 'POST' }),

    // Messaging
    users:        ()                     => apiFetch('/api/users'),
    history:      (userID, offset = 0)   => apiFetch(`/api/messages/${userID}?offset=${offset}`),

    // Posts & comments
    posts:        (params = '')          => apiFetch(`/api/posts${params ? '?' + params : ''}`),
    createPost:   (formData)             => apiFetch('/api/posts/create',    { method: 'POST', body: formData }),
    comments:     (postID)               => apiFetch(`/api/posts/${postID}/comments`),
    reactPost:    (postID, value)        => apiFetch('/api/posts/react',     { method: 'POST', body: JSON.stringify({ post_id: postID, value }) }),
    addComment:   (postID, content)      => apiFetch('/api/comments/create', { method: 'POST', body: JSON.stringify({ post_id: postID, content }) }),
    reactComment: (commentID, value)     => apiFetch('/api/comments/react',  { method: 'POST', body: JSON.stringify({ comment_id: commentID, value }) }),
};
