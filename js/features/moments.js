/* 朋友圈：聊天页「对话 / 动态」双页签，支持双方发布、点赞、评论，梦角自动发动态并自动互动 */
(function () {
    'use strict';

    const KEY = 'momentsData';
    const S = {
        data: null,
        view: 'chat',
        postTimer: null,
        reactionTimer: null,
        composerImage: null,
        loading: false,
    };

    /* ---------------- 工具 ---------------- */
    const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const rnd = () => Math.random().toString(36).slice(2, 6);
    const partnerName = () => (typeof settings !== 'undefined' && settings.partnerName) || '梦角';
    const myName = () => (typeof settings !== 'undefined' && settings.myName) || '我';
    const avatarOf = (author) => {
        const sel = author === 'me'
            ? '#my-avatar img,[id*="my-avatar"] img'
            : '#partner-avatar img,[id*="partner-avatar"] img,.partner-avatar img';
        const img = document.querySelector(sel);
        return img ? img.src : null;
    };
    const nameOf = (author) => (author === 'me' ? myName() : partnerName());

    function fmtTime(ts) {
        const diff = Date.now() - ts;
        if (diff < 60 * 1000) return '刚刚';
        if (diff < 60 * 60 * 1000) return Math.floor(diff / 60000) + ' 分钟前';
        const d = new Date(ts);
        const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        if (diff < 24 * 60 * 60 * 1000) return '今天 ' + hm;
        if (diff < 48 * 60 * 60 * 1000) return '昨天 ' + hm;
        return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
    }

    /* ---------------- 数据 ---------------- */
    async function ensureData() {
        if (S.data) return S.data;
        let saved = null;
        try { saved = await localforage.getItem(getStorageKey(KEY)); } catch (e) {}
        const d = (saved && typeof saved === 'object') ? saved : {};
        d.posts = Array.isArray(d.posts) ? d.posts : [];
        d.pendingReactions = Array.isArray(d.pendingReactions) ? d.pendingReactions : [];
        d.nextPostAt = d.nextPostAt || 0;
        d.unread = !!d.unread;
        d.posts.forEach(p => {
            p.likes = Array.isArray(p.likes) ? p.likes : [];
            p.comments = Array.isArray(p.comments) ? p.comments : [];
        });
        S.data = d;
        updateDot();
        return d;
    }

    function save() {
        if (!S.data) return Promise.resolve();
        return localforage.setItem(getStorageKey(KEY), S.data);
    }

    /* ---------------- 内容生成 ---------------- */
    function cardPool() {
        return (typeof customReplies !== 'undefined' && Array.isArray(customReplies) ? customReplies : [])
            .filter(s => typeof s === 'string' && s.trim());
    }

    function shuffle(arr) {
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }

    function buildPostText() {
        const pool = cardPool();
        if (!pool.length) return null;
        const n = Math.min(pool.length, 2 + Math.floor(Math.random() * 4)); // 2~5 张字卡
        return shuffle(pool).slice(0, n).map(s => s + (Math.random() < 0.18 ? '！' : '。')).join('');
    }

    function oneCard() {
        const pool = cardPool();
        if (!pool.length) return null;
        return pool[Math.floor(Math.random() * pool.length)] + (Math.random() < 0.2 ? '~' : '。');
    }

    function pickMeme() {
        const pool = [];
        if (typeof stickerLibrary !== 'undefined' && Array.isArray(stickerLibrary)) pool.push(...stickerLibrary);
        if (typeof myStickerLibrary !== 'undefined' && Array.isArray(myStickerLibrary)) pool.push(...myStickerLibrary);
        const imgs = pool.filter(s => typeof s === 'string' && s.trim());
        return imgs.length ? imgs[Math.floor(Math.random() * imgs.length)] : null;
    }

    /* ---------------- 样式 ---------------- */
    function injectCSS() {
        if (document.getElementById('moments-style')) return;
        const el = document.createElement('style');
        el.id = 'moments-style';
        el.textContent = `
#moments-header-btn{position:relative;}
#moments-header-btn.active{color:var(--accent-color);background:var(--message-received-bg);}
#moments-btn-dot{
    position:absolute;top:2px;right:2px;width:7px;height:7px;border-radius:50%;
    background:#ff4d4f;display:none;box-shadow:0 0 0 2px var(--header-bg);
}
#moments-btn-dot.show{display:block;}

#moments-view{
    display:none;flex:1;overflow-y:auto;overflow-x:hidden;
    padding:16px 12px calc(28px + env(safe-area-inset-bottom,0px));
    background:var(--primary-bg);scrollbar-width:none;
    -webkit-overflow-scrolling:touch;
}
#moments-view::-webkit-scrollbar{display:none;}
body.moments-mode #moments-view{display:block;}
body.moments-mode .main-chat-area{display:none;}
body.moments-mode .input-area-wrapper{display:none !important;}
body.moments-mode .header{display:none !important;}
body.moments-mode #moments-view{
    padding-top:calc(14px + env(safe-area-inset-top, 0px));
}
.mv-inner{max-width:640px;margin:0 auto;}
.mv-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;padding:0 2px;gap:8px;}
.mv-top-left{display:flex;align-items:center;gap:6px;min-width:0;}
.mv-back{
    width:28px;height:28px;border-radius:50%;border:none;cursor:pointer;
    background:rgba(var(--accent-color-rgb),.1);color:var(--text-secondary);
    display:flex;align-items:center;justify-content:center;font-size:12px;flex-shrink:0;
}
.mv-back:hover{color:var(--accent-color);}
.mv-title{font-size:15px;font-weight:700;color:var(--text-primary);letter-spacing:1px;}
.mv-title small{font-size:10.5px;font-weight:400;color:var(--text-secondary);opacity:.65;margin-left:6px;letter-spacing:0;}
.mv-compose-btn{
    display:flex;align-items:center;gap:5px;border:none;cursor:pointer;
    background:var(--accent-color);color:#fff;font-size:12px;font-weight:600;
    padding:7px 13px;border-radius:16px;box-shadow:0 4px 14px rgba(var(--accent-color-rgb),.3);
}
.mv-card{
    background:var(--secondary-bg);border:1px solid var(--border-color);
    border-radius:16px;padding:14px;margin-bottom:12px;
    box-shadow:0 4px 16px rgba(0,0,0,.04);
    animation:mvIn .3s ease;
}
@keyframes mvIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.mv-head-row{display:flex;align-items:center;gap:10px;margin-bottom:9px;}
.mv-avatar{
    width:38px;height:38px;border-radius:50%;overflow:hidden;flex-shrink:0;
    background:var(--accent-color);color:#fff;
    display:flex;align-items:center;justify-content:center;font-size:15px;
}
.mv-avatar img{width:100%;height:100%;object-fit:cover;}
.mv-name{font-size:13.5px;font-weight:700;color:var(--text-primary);line-height:1.3;}
.mv-time{font-size:10.5px;color:var(--text-secondary);opacity:.7;margin-top:1px;}
.mv-text{font-size:14px;line-height:1.78;color:var(--text-primary);white-space:pre-wrap;word-break:break-word;}
.mv-img{
    display:block;max-width:100%;max-height:290px;border-radius:12px;
    margin-top:10px;object-fit:cover;
}
.mv-likes{
    display:flex;align-items:center;gap:5px;margin-top:10px;
    font-size:11.5px;color:var(--text-secondary);
}
.mv-likes i{color:var(--accent-color);font-size:11px;}
.mv-actions{display:flex;gap:20px;align-items:center;margin-top:8px;padding-top:8px;border-top:1px dashed var(--border-color);}
.mv-act{
    display:flex;align-items:center;gap:5px;background:none;border:none;cursor:pointer;
    font-size:12px;color:var(--text-secondary);padding:2px 0;transition:color .2s;
}
.mv-act:hover{color:var(--accent-color);}
.mv-act.liked{color:var(--accent-color);}
.mv-comments{
    margin-top:9px;background:rgba(var(--accent-color-rgb),.06);
    border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:5px;
}
.mv-comment{font-size:12.5px;line-height:1.65;color:var(--text-primary);word-break:break-word;}
.mv-comment b{color:var(--accent-color);font-weight:600;margin-right:3px;}
.mv-cinput{display:flex;gap:8px;margin-top:9px;}
.mv-cinput input{
    flex:1;min-width:0;border:1px solid var(--border-color);background:var(--primary-bg);
    border-radius:10px;padding:7px 10px;font-size:12.5px;color:var(--text-primary);outline:none;
    font-family:var(--font-family);
}
.mv-cinput input:focus{border-color:var(--accent-color);}
.mv-cinput button{
    border:none;border-radius:10px;padding:0 14px;background:var(--accent-color);
    color:#fff;font-size:12.5px;cursor:pointer;flex-shrink:0;
}
.mv-empty{text-align:center;font-size:12.5px;color:var(--text-secondary);padding:70px 0;opacity:.7;line-height:2;}

#moments-composer{
    position:fixed;inset:0;z-index:99985;display:none;
    align-items:center;justify-content:center;
    background:rgba(0,0,0,.5);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
    padding:20px;
}
#moments-composer.visible{display:flex;}
.mcom-card{
    width:min(420px,94vw);max-height:84vh;overflow-y:auto;
    background:var(--secondary-bg);border-radius:20px;padding:18px;
    display:flex;flex-direction:column;gap:12px;
    box-shadow:0 24px 60px rgba(0,0,0,.35);animation:mvIn .3s ease;
}
.mcom-head{display:flex;align-items:center;justify-content:space-between;}
.mcom-head b{font-size:14px;color:var(--text-primary);}
.mcom-close{border:none;background:none;color:var(--text-secondary);font-size:20px;cursor:pointer;line-height:1;padding:0 4px;}
#mcom-text{
    width:100%;min-height:120px;resize:none;outline:none;
    border:1px solid var(--border-color);border-radius:12px;padding:10px 12px;
    background:var(--primary-bg);color:var(--text-primary);
    font-size:14px;line-height:1.7;font-family:var(--font-family);box-sizing:border-box;
}
#mcom-text:focus{border-color:var(--accent-color);}
#mcom-preview img{max-width:100%;max-height:200px;border-radius:12px;display:block;}
.mcom-actions{display:flex;align-items:center;justify-content:space-between;gap:10px;}
.mcom-add{
    display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--text-secondary);
    cursor:pointer;border:1px dashed var(--border-color);border-radius:10px;padding:7px 12px;
}
.mcom-add:hover{color:var(--accent-color);border-color:var(--accent-color);}
#mcom-publish{
    border:none;border-radius:12px;padding:9px 22px;background:var(--accent-color);
    color:#fff;font-size:13px;font-weight:600;cursor:pointer;
}
#mcom-publish:disabled{opacity:.5;cursor:not-allowed;}
`;
        document.head.appendChild(el);
    }

    /* ---------------- DOM ---------------- */
    function injectDOM() {
        if (document.getElementById('moments-header-btn')) return;

        /* 头部入口：占用原「夜间模式」按钮的位置 */
        const themeBtn = document.getElementById('theme-toggle');
        const btn = document.createElement('button');
        btn.id = 'moments-header-btn';
        btn.className = 'action-btn';
        btn.title = '朋友圈';
        btn.innerHTML = '<i class="fas fa-images"></i><span id="moments-btn-dot"></span>';
        if (themeBtn && themeBtn.parentNode) {
            themeBtn.parentNode.insertBefore(btn, themeBtn);
            themeBtn.style.display = 'none';
        } else {
            const actions = document.querySelector('.header-actions');
            if (actions) actions.appendChild(btn);
        }

        const view = document.createElement('div');
        view.id = 'moments-view';
        view.innerHTML = `
            <div class="mv-inner">
                <div class="mv-top">
                    <div class="mv-top-left">
                        <button class="mv-back" id="mv-back"><i class="fas fa-chevron-left"></i></button>
                        <div class="mv-title">朋友圈<small>我们的日常</small></div>
                    </div>
                    <button class="mv-compose-btn" id="mv-compose-btn"><i class="fas fa-pen"></i> 发动态</button>
                </div>
                <div id="mv-list"></div>
            </div>
        `;
        const chatArea = document.querySelector('.main-chat-area');
        if (chatArea && chatArea.parentNode) chatArea.parentNode.insertBefore(view, chatArea.nextSibling);

        const composer = document.createElement('div');
        composer.id = 'moments-composer';
        composer.innerHTML = `
            <div class="mcom-card">
                <div class="mcom-head"><b>发一条动态</b><button class="mcom-close" id="mcom-close">&times;</button></div>
                <textarea id="mcom-text" placeholder="此刻想说什么…"></textarea>
                <div id="mcom-preview"></div>
                <div class="mcom-actions">
                    <label class="mcom-add"><i class="fas fa-image"></i> 配图<input type="file" id="mcom-file" accept="image/*" hidden></label>
                    <button id="mcom-publish">发布</button>
                </div>
            </div>
        `;
        document.body.appendChild(composer);
    }

    function updateDot() {
        const dot = document.getElementById('moments-btn-dot');
        if (!dot) return;
        dot.classList.toggle('show', !!(S.data && S.data.unread));
    }

    function showTabDot() {
        if (!S.data) return;
        S.data.unread = true;
        save();
        updateDot();
    }

    /* ---------------- 渲染 ---------------- */
    function renderList() {
        const box = document.getElementById('mv-list');
        if (!box || !S.data) return;
        const posts = S.data.posts;
        if (!posts.length) {
            box.innerHTML = '<div class="mv-empty">还没有动态<br>发一条，或者等 Ta 更新～</div>';
            return;
        }
        box.innerHTML = posts.map(p => {
            const liked = p.likes.indexOf('me') > -1;
            const names = p.likes.map(x => nameOf(x));
            const av = avatarOf(p.author);
            const comments = p.comments.map(c =>
                `<div class="mv-comment"><b>${esc(nameOf(c.author))}</b>${esc(c.text)}</div>`
            ).join('');
            return `
            <div class="mv-card" data-id="${p.id}">
                <div class="mv-head-row">
                    <div class="mv-avatar">${av ? `<img src="${av}" alt="">` : '<i class="fas fa-user"></i>'}</div>
                    <div>
                        <div class="mv-name">${esc(nameOf(p.author))}</div>
                        <div class="mv-time">${fmtTime(p.time)}</div>
                    </div>
                </div>
                ${p.text ? `<div class="mv-text">${esc(p.text)}</div>` : ''}
                ${p.image ? `<img class="mv-img" src="${p.image}" alt="动态图片">` : ''}
                ${names.length ? `<div class="mv-likes"><i class="fas fa-heart"></i>${esc(names.join('、'))} 觉得很赞</div>` : ''}
                ${comments ? `<div class="mv-comments">${comments}</div>` : ''}
                <div class="mv-actions">
                    <button class="mv-act${liked ? ' liked' : ''}" data-act="like" data-id="${p.id}">
                        <i class="${liked ? 'fas' : 'far'} fa-heart"></i>${p.likes.length || ''}
                    </button>
                    <button class="mv-act" data-act="comment" data-id="${p.id}"><i class="far fa-comment"></i>${p.comments.length || '评论'}</button>
                </div>
                <div class="mv-cinput" id="mv-cinput-${p.id}" style="display:none;">
                    <input type="text" placeholder="说点什么…" data-input="${p.id}">
                    <button data-act="send" data-id="${p.id}">发送</button>
                </div>
            </div>`;
        }).join('');
    }

    /* ---------------- 互动 ---------------- */
    function toggleLike(postId) {
        const p = S.data.posts.find(x => x.id === postId);
        if (!p) return;
        const i = p.likes.indexOf('me');
        if (i > -1) p.likes.splice(i, 1);
        else p.likes.push('me');
        save();
        renderList();
    }

    function toggleCommentBox(postId) {
        const box = document.getElementById('mv-cinput-' + postId);
        if (!box) return;
        const show = box.style.display === 'none';
        box.style.display = show ? 'flex' : 'none';
        if (show) {
            const input = box.querySelector('input');
            if (input) input.focus();
        }
    }

    function sendComment(postId) {
        const box = document.getElementById('mv-cinput-' + postId);
        if (!box) return;
        const input = box.querySelector('input');
        const text = (input && input.value || '').trim();
        if (!text) return;
        const p = S.data.posts.find(x => x.id === postId);
        if (!p) return;
        p.comments.push({ id: 'c_' + Date.now() + rnd(), author: 'me', text, time: Date.now() });
        save();
        renderList();
        /* 梦角回评 */
        scheduleReaction(postId, 'reply', 20 + Math.random() * 50);
    }

    function scheduleReaction(postId, kind, delaySec) {
        if (!S.data) return;
        S.data.pendingReactions.push({
            postId, kind,
            at: Date.now() + delaySec * 1000
        });
        save();
    }

    async function processReactions() {
        const d = await ensureData();
        const now = Date.now();
        if (!d.pendingReactions.length) return;
        let changed = false;
        d.pendingReactions = d.pendingReactions.filter(r => {
            if (now < r.at) return true;
            const post = d.posts.find(p => p.id === r.postId);
            if (!post) return false;
            if (r.kind === 'like') {
                if (post.likes.indexOf('partner') === -1) {
                    post.likes.push('partner');
                    changed = true;
                }
            } else {
                const text = oneCard();
                if (text) {
                    post.comments.push({
                        id: 'c_' + Date.now() + rnd(),
                        author: 'partner',
                        text,
                        time: Date.now()
                    });
                    changed = true;
                }
            }
            return false;
        });
        if (changed) {
            await save();
            if (S.view === 'moments') renderList();
        }
    }

    /* ---------------- 发布 ---------------- */
    function compressImage(file) {
        return new Promise(resolve => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(file);
        }).then(dataUrl => {
            if (!dataUrl) return null;
            return new Promise(resolve => {
                const img = new Image();
                img.onload = () => {
                    const max = 1080;
                    let w = img.width, h = img.height;
                    if (w > max || h > max) {
                        const k = max / Math.max(w, h);
                        w = Math.round(w * k);
                        h = Math.round(h * k);
                    }
                    const canvas = document.createElement('canvas');
                    canvas.width = w; canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    if (!ctx) return resolve(dataUrl);
                    ctx.drawImage(img, 0, 0, w, h);
                    try { resolve(canvas.toDataURL('image/jpeg', 0.82)); }
                    catch (e) { resolve(dataUrl); }
                };
                img.onerror = () => resolve(dataUrl);
                img.src = dataUrl;
            });
        });
    }

    function openComposer() {
        S.composerImage = null;
        const box = document.getElementById('moments-composer');
        const text = document.getElementById('mcom-text');
        const preview = document.getElementById('mcom-preview');
        if (text) text.value = '';
        if (preview) preview.innerHTML = '';
        if (box) box.classList.add('visible');
        if (text) setTimeout(() => text.focus(), 80);
    }

    function closeComposer() {
        document.getElementById('moments-composer')?.classList.remove('visible');
    }

    async function publishPost() {
        const textEl = document.getElementById('mcom-text');
        const text = (textEl && textEl.value || '').trim();
        if (!text && !S.composerImage) {
            if (typeof showNotification === 'function') showNotification('写点什么或配张图吧', 'warning', 1800);
            return;
        }
        const d = await ensureData();
        const post = {
            id: 'p_' + Date.now() + rnd(),
            author: 'me',
            text,
            time: Date.now(),
            likes: [],
            comments: []
        };
        if (S.composerImage) post.image = S.composerImage;
        d.posts.unshift(post);
        await save();
        closeComposer();
        renderList();
        if (typeof showNotification === 'function') showNotification('动态已发布', 'success', 1600);
        /* 梦角稍后点赞，并大概率评论 */
        scheduleReaction(post.id, 'like', 40 + Math.random() * 120);
        if (Math.random() < 0.65) scheduleReaction(post.id, 'comment', 90 + Math.random() * 150);
    }

    /* ---------------- 梦角主动发动态 ---------------- */
    async function maybeCreatePartnerPost() {
        const d = await ensureData();
        const now = Date.now();
        if (!d.nextPostAt) {
            d.nextPostAt = now + (8 + Math.random() * 17) * 60 * 1000;
            save();
            return;
        }
        if (now < d.nextPostAt) return;
        const text = buildPostText();
        if (!text) {
            d.nextPostAt = now + 60 * 60 * 1000;
            save();
            return;
        }
        const post = {
            id: 'p_' + now + rnd(),
            author: 'partner',
            text,
            time: now,
            likes: [],
            comments: []
        };
        if (Math.random() < 0.45) {
            const meme = pickMeme();
            if (meme) post.image = meme;
        }
        d.posts.unshift(post);
        d.nextPostAt = now + (10 + Math.random() * 14) * 60 * 60 * 1000; // 每天 1~2 条
        await save();
        if (S.view === 'moments') renderList();
        else showTabDot();
        if (typeof showNotification === 'function') showNotification(partnerName() + ' 发布了新动态', 'info', 2600);
        if (document.hidden && typeof window._sendPartnerNotification === 'function') {
            window._sendPartnerNotification(partnerName(), '发了一条新动态，去看看吧', { tag: 'moments' });
        }
    }

    /* ---------------- 视图切换 ---------------- */
    function switchView(view) {
        S.view = view;
        document.getElementById('moments-header-btn')?.classList.toggle('active', view === 'moments');
        if (view === 'moments') {
            const chat = document.getElementById('chat-container');
            if (chat) S.chatScroll = chat.scrollTop;
        }
        document.body.classList.toggle('moments-mode', view === 'moments');
        if (view === 'moments') {
            renderList();
            if (S.data) { S.data.unread = false; save(); updateDot(); }
            if (typeof checkMoments === 'function') checkMoments();
        } else if (S.chatScroll != null) {
            requestAnimationFrame(() => {
                const chat = document.getElementById('chat-container');
                if (chat) chat.scrollTop = S.chatScroll;
            });
        }
    }

    async function checkMoments() {
        if (S.loading) return;
        S.loading = true;
        try {
            await processReactions();
            await maybeCreatePartnerPost();
        } finally {
            S.loading = false;
        }
    }

    /* ---------------- 事件 ---------------- */
    function bindEvents() {
        document.getElementById('moments-header-btn')?.addEventListener('click', () => {
            switchView(S.view === 'moments' ? 'chat' : 'moments');
        });
        document.getElementById('mv-back')?.addEventListener('click', () => switchView('chat'));
        document.getElementById('mv-compose-btn')?.addEventListener('click', openComposer);
        document.getElementById('mcom-close')?.addEventListener('click', closeComposer);
        document.getElementById('mcom-publish')?.addEventListener('click', publishPost);
        document.getElementById('moments-composer')?.addEventListener('click', e => {
            if (e.target.id === 'moments-composer') closeComposer();
        });
        document.getElementById('mcom-file')?.addEventListener('change', async e => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            const dataUrl = await compressImage(file);
            S.composerImage = dataUrl;
            const preview = document.getElementById('mcom-preview');
            if (preview && dataUrl) preview.innerHTML = `<img src="${dataUrl}" alt="预览">`;
            e.target.value = '';
        });
        document.getElementById('mv-list')?.addEventListener('click', e => {
            const btn = e.target.closest('[data-act]');
            if (!btn) return;
            const id = btn.dataset.id;
            const act = btn.dataset.act;
            if (act === 'like') toggleLike(id);
            else if (act === 'comment') toggleCommentBox(id);
            else if (act === 'send') sendComment(id);
        });
        document.getElementById('mv-list')?.addEventListener('keydown', e => {
            if (e.key === 'Enter' && e.target.matches('.mv-cinput input')) {
                const id = e.target.dataset.input;
                if (id) sendComment(id);
            }
        });
    }

    function startTimers() {
        clearInterval(S.postTimer);
        clearInterval(S.reactionTimer);
        S.postTimer = setInterval(checkMoments, 4 * 60 * 1000);
        S.reactionTimer = setInterval(processReactions, 20 * 1000);
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) checkMoments();
        });
    }

    async function init() {
        injectCSS();
        injectDOM();
        bindEvents();
        await ensureData();
        renderList();
        updateDot();
        startTimers();
        checkMoments();
        window.moments = {
            open: () => switchView('moments'),
            close: () => switchView('chat'),
            forcePost: async () => {
                await ensureData();
                S.data.nextPostAt = 1;
                return maybeCreatePartnerPost();
            },
            check: checkMoments
        };
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
