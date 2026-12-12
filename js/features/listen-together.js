/* 一起听歌：梦角随机发起邀请 → 接受后自动播放 → 悬浮胶囊（旋转唱片 + 双人头像） */
(function () {
    'use strict';

    const KEY_PILL_POS = 'listenTogetherPillPos';

    const S = {
        active: false,          // 正在一起听歌
        pending: false,         // 邀请卡片展示中
        pendingIndex: 0,
        inviteTimer: null,
        dismissTimer: null,
        cooldownUntil: 0,       // 拒绝/错过后的冷却截止时间
        pillPos: null,
        dragOff: null,
        dragged: false,
        poller: null,
    };

    try { S.pillPos = JSON.parse(localStorage.getItem(KEY_PILL_POS) || 'null'); } catch (e) { S.pillPos = null; }

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    function injectCSS() {
        if (document.getElementById('lt-feature-style')) return;
        const el = document.createElement('style');
        el.id = 'lt-feature-style';
        el.textContent = `
#lt-invite-overlay{
    position:fixed;inset:0;z-index:99990;
    display:none;align-items:center;justify-content:center;
    background:rgba(0,0,0,.62);
    backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);
}
#lt-invite-overlay.visible{display:flex;animation:ltFade .3s ease;}
.lt-card{
    width:280px;max-width:88vw;
    padding:32px 24px 26px;border-radius:32px;
    display:flex;flex-direction:column;align-items:center;color:#fff;
    position:relative;overflow:hidden;
    background:linear-gradient(160deg,rgba(255,255,255,.12),rgba(255,255,255,.04));
    border:1px solid rgba(255,255,255,.18);
    box-shadow:0 32px 80px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.15);
    animation:ltCardIn .45s cubic-bezier(.22,1,.36,1);
}
.lt-card::before{
    content:'';position:absolute;inset:0;pointer-events:none;
    background:radial-gradient(ellipse at 50% 0%,rgba(var(--accent-color-rgb,224,105,138),.3),transparent 65%);
}
.lt-card-kicker{
    font-size:10.5px;letter-spacing:.34em;text-indent:.34em;
    color:rgba(255,255,255,.45);margin-bottom:20px;z-index:1;
}
.lt-card-disc-wrap{position:relative;width:104px;height:104px;margin-bottom:18px;z-index:1;}
.lt-card-disc{
    position:absolute;inset:0;border-radius:50%;
    background:linear-gradient(135deg,#2c2c2c,#0c0c0c);
    background-size:cover;background-position:center;
    box-shadow:0 12px 36px rgba(0,0,0,.5),inset 0 0 0 1px rgba(255,255,255,.14);
    animation:ltSpin 6s linear infinite;
}
.lt-card-disc::after{
    content:'';position:absolute;inset:0;border-radius:50%;
    background:repeating-radial-gradient(circle at center,rgba(255,255,255,.07) 0 1px,transparent 1px 5px);
}
.lt-card-hole{
    position:absolute;left:50%;top:50%;width:26px;height:26px;
    margin:-13px 0 0 -13px;border-radius:50%;z-index:2;
    background:rgba(16,16,16,.92);border:1px solid rgba(255,255,255,.18);
    display:flex;align-items:center;justify-content:center;
    color:rgba(255,255,255,.55);font-size:10px;
}
.lt-card-av{
    position:absolute;right:-6px;bottom:-6px;width:38px;height:38px;z-index:3;
    border-radius:50%;overflow:hidden;
    background:var(--accent-color,#e0698a);
    border:2px solid rgba(255,255,255,.9);
    box-shadow:0 6px 16px rgba(0,0,0,.45);
    display:flex;align-items:center;justify-content:center;
}
.lt-card-av img{width:100%;height:100%;object-fit:cover;}
.lt-card-av i{font-size:14px;color:rgba(255,255,255,.85);}
.lt-card-name{font-size:18px;font-weight:700;z-index:1;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.lt-card-song{
    font-size:12.5px;color:rgba(255,255,255,.52);margin-top:6px;z-index:1;
    max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.lt-card-song i{color:rgba(var(--accent-color-rgb,224,105,138),.9);font-size:10px;margin-right:4px;}
.lt-card-actions{display:flex;gap:42px;margin-top:28px;z-index:1;}
.lt-card-btn{display:flex;flex-direction:column;align-items:center;gap:7px;background:none;border:none;cursor:pointer;color:#fff;padding:0;}
.lt-card-circle{
    width:62px;height:62px;border-radius:50%;
    display:flex;align-items:center;justify-content:center;
    transition:transform .18s;
}
.lt-card-btn:hover .lt-card-circle{transform:scale(1.1);}
.lt-card-btn:active .lt-card-circle{transform:scale(.9);}
.lt-circle-reject{background:linear-gradient(135deg,#ff5252,#c62828);box-shadow:0 6px 20px rgba(255,82,82,.45);}
.lt-circle-accept{background:linear-gradient(135deg,#4caf50,#2e7d32);box-shadow:0 6px 20px rgba(76,175,80,.45);}
.lt-card-circle i{font-size:22px;color:#fff;}
.lt-card-lbl{font-size:12px;color:rgba(255,255,255,.48);font-weight:500;}

#lt-pill{
    position:fixed;bottom:136px;right:16px;z-index:99901;
    display:none;align-items:center;gap:8px;
    background:rgba(10,18,38,.92);
    backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);
    border:1px solid rgba(255,255,255,.12);border-radius:30px;
    padding:6px 8px 6px 6px;
    box-shadow:0 8px 28px rgba(0,0,0,.4);
    color:#fff;user-select:none;touch-action:none;cursor:grab;
}
#lt-pill.visible{display:flex;animation:ltPillIn .3s cubic-bezier(.22,1,.36,1);}
#lt-pill:active{cursor:grabbing;}
.lt-disc{
    width:38px;height:38px;border-radius:50%;flex-shrink:0;position:relative;
    background:linear-gradient(135deg,#2c2c2c,#0c0c0c);
    background-size:cover;background-position:center;
    box-shadow:inset 0 0 0 1px rgba(255,255,255,.16),0 2px 8px rgba(0,0,0,.4);
    animation:ltSpin 4.5s linear infinite;
}
.lt-disc::before{
    content:'';position:absolute;inset:0;border-radius:50%;
    background:repeating-radial-gradient(circle at center,rgba(255,255,255,.07) 0 1px,transparent 1px 4px);
}
.lt-disc-hole{
    position:absolute;left:50%;top:50%;width:9px;height:9px;
    margin:-4.5px 0 0 -4.5px;border-radius:50%;
    background:#f4f4f4;box-shadow:0 0 0 2px rgba(0,0,0,.35);
}
#lt-pill.paused .lt-disc{animation-play-state:paused;}
.lt-avs{display:flex;align-items:center;flex-shrink:0;}
.lt-av{
    width:23px;height:23px;border-radius:50%;overflow:hidden;
    background:var(--accent-color,#e0698a);
    border:1.5px solid rgba(255,255,255,.85);
    box-shadow:0 2px 6px rgba(0,0,0,.35);
    display:flex;align-items:center;justify-content:center;flex-shrink:0;
}
.lt-av + .lt-av{margin-left:-8px;}
.lt-av img{width:100%;height:100%;object-fit:cover;}
.lt-av i{font-size:9px;color:rgba(255,255,255,.85);}
.lt-eq{display:flex;align-items:flex-end;gap:2px;height:14px;flex-shrink:0;padding:0 1px;}
.lt-eq i{width:2.5px;border-radius:2px;background:rgba(var(--accent-color-rgb,224,105,138),.95);animation:ltEq .9s ease-in-out infinite;}
.lt-eq i:nth-child(1){height:6px;animation-delay:0s;}
.lt-eq i:nth-child(2){height:13px;animation-delay:.18s;}
.lt-eq i:nth-child(3){height:9px;animation-delay:.36s;}
#lt-pill.paused .lt-eq i{animation-play-state:paused;opacity:.35;}
.lt-pill-end{
    width:26px;height:26px;border-radius:50%;border:none;flex-shrink:0;
    background:rgba(255,82,82,.72);color:#fff;cursor:pointer;
    display:flex;align-items:center;justify-content:center;font-size:11px;
    transition:background .2s,transform .15s;
}
.lt-pill-end:hover{background:#ff5252;transform:scale(1.12);}

@keyframes ltFade{from{opacity:0}to{opacity:1}}
@keyframes ltCardIn{from{opacity:0;transform:translateY(28px) scale(.94)}to{opacity:1;transform:none}}
@keyframes ltPillIn{from{opacity:0;transform:translateX(16px)}to{opacity:1;transform:none}}
@keyframes ltSpin{from{transform:rotate(0)}to{transform:rotate(360deg)}}
@keyframes ltEq{0%,100%{transform:scaleY(.45);opacity:.6}50%{transform:scaleY(1);opacity:1}}
        `;
        document.head.appendChild(el);
    }

    function injectHTML() {
        if (document.getElementById('lt-feature-root')) return;
        const root = document.createElement('div');
        root.id = 'lt-feature-root';
        root.innerHTML = `
<div id="lt-invite-overlay">
  <div class="lt-card">
    <div class="lt-card-kicker">一起听歌</div>
    <div class="lt-card-disc-wrap">
      <div class="lt-card-disc" id="lt-card-disc"></div>
      <div class="lt-card-hole"><i class="fas fa-music"></i></div>
      <div class="lt-card-av" id="lt-card-av"><i class="fas fa-user"></i></div>
    </div>
    <div class="lt-card-name" id="lt-card-name">对方</div>
    <div class="lt-card-song" id="lt-card-song">想和你一起听首歌</div>
    <div class="lt-card-actions">
      <button class="lt-card-btn" id="lt-reject">
        <span class="lt-card-circle lt-circle-reject"><i class="fas fa-xmark"></i></span>
        <span class="lt-card-lbl">拒绝</span>
      </button>
      <button class="lt-card-btn" id="lt-accept">
        <span class="lt-card-circle lt-circle-accept"><i class="fas fa-music"></i></span>
        <span class="lt-card-lbl">一起听</span>
      </button>
    </div>
  </div>
</div>

<div id="lt-pill">
  <div class="lt-disc" id="lt-disc"><span class="lt-disc-hole"></span></div>
  <div class="lt-avs">
    <div class="lt-av" id="lt-av-me"><i class="fas fa-user"></i></div>
    <div class="lt-av" id="lt-av-partner"><i class="fas fa-user"></i></div>
  </div>
  <div class="lt-eq"><i></i><i></i><i></i></div>
  <button class="lt-pill-end" id="lt-pill-end" title="结束一起听歌"><i class="fas fa-xmark"></i></button>
</div>
        `;
        document.body.appendChild(root);
    }

    /* ---------- 账号信息 ---------- */
    const getPartnerAvatar = () => {
        const img = document.querySelector('#partner-avatar img,[id*="partner-avatar"] img,.partner-avatar img');
        return img ? img.src : null;
    };
    const getMyAvatar = () => {
        const img = document.querySelector('#my-avatar img,[id*="my-avatar"] img');
        return img ? img.src : null;
    };
    const getPartnerName = () =>
        window.settings?.partnerName || document.getElementById('partner-name')?.textContent.trim() || '对方';

    const setAv = (el, src) => {
        if (!el) return;
        el.innerHTML = src ? `<img src="${src}" alt="">` : '<i class="fas fa-user"></i>';
    };

    const getCover = () => {
        try {
            if (typeof window._musicCover === 'function') {
                const c = window._musicCover();
                if (c) return c;
            }
        } catch (e) {}
        return null;
    };

    const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    /* ---------- 邀请卡片 ---------- */
    function fillInvite(song) {
        setAv(document.getElementById('lt-card-av'), getPartnerAvatar());
        const nm = document.getElementById('lt-card-name');
        if (nm) nm.textContent = getPartnerName();
        const disc = document.getElementById('lt-card-disc');
        if (disc) {
            const cover = (song && song.pic) || getCover();
            if (cover) disc.style.backgroundImage = `url("${cover}")`;
        }
        const songEl = document.getElementById('lt-card-song');
        if (songEl) {
            songEl.innerHTML = song && song.title
                ? `<i class="fas fa-music"></i>想和你一起听《${esc(song.title)}》`
                : '<i class="fas fa-music"></i>想和你一起听首歌';
        }
    }

    function hideInvite() {
        S.pending = false;
        clearTimeout(S.dismissTimer);
        document.getElementById('lt-invite-overlay')?.classList.remove('visible');
    }

    function showInvite() {
        if (S.active || S.pending) return;
        if (Date.now() < S.cooldownUntil) return;

        let song = null;
        try { song = window._musicRandomSong ? window._musicRandomSong() : null; } catch (e) {}
        if (!song) return;  // 歌单为空就不邀请

        S.pending = true;
        S.pendingIndex = song.index;
        fillInvite(song);

        const ov = document.getElementById('lt-invite-overlay');
        if (!ov) return;
        ov.classList.add('visible');

        clearTimeout(S.dismissTimer);
        S.dismissTimer = setTimeout(() => {
            if (!S.pending) return;
            hideInvite();
            S.cooldownUntil = Date.now() + (8 + Math.random() * 12) * 60 * 1000;
        }, 25000);

        if (typeof window._sendPartnerNotification === 'function') {
            window._sendPartnerNotification(getPartnerName(), '想和你一起听歌…', { tag: 'listen-together' });
        }
    }

    /* ---------- 接受 / 拒绝 ---------- */
    function acceptInvite() {
        if (!S.pending) return;
        hideInvite();

        S.active = true;
        try { window._musicEnsureVisible?.(); } catch (e) {}
        let info = null;
        try { info = window._musicPlayIndex ? window._musicPlayIndex(S.pendingIndex) : null; } catch (e) {}
        if (!info) {
            S.active = false;
            if (typeof showNotification === 'function')
                showNotification('歌单是空的，先导入几首歌吧', 'warning', 3000);
            return;
        }

        fillPill();
        const pill = document.getElementById('lt-pill');
        if (pill) { pill.classList.add('visible'); positionPill(); }
        syncPill();
        clearInterval(S.poller);
        S.poller = setInterval(syncPill, 1200);
        if (typeof showNotification === 'function')
            showNotification('♪ 开始一起听歌', 'success', 2200);
    }

    function declineInvite() {
        if (!S.pending) return;
        hideInvite();
        S.cooldownUntil = Date.now() + (30 + Math.random() * 30) * 60 * 1000;
        if (typeof showNotification === 'function')
            showNotification('已拒绝一起听歌邀请', 'info', 1600);
    }

    /* ---------- 胶囊 ---------- */
    function fillPill() {
        setAv(document.getElementById('lt-av-me'), getMyAvatar());
        setAv(document.getElementById('lt-av-partner'), getPartnerAvatar());
        const disc = document.getElementById('lt-disc');
        if (disc) {
            const cover = getCover();
            if (cover) disc.style.backgroundImage = `url("${cover}")`;
        }
    }

    function syncPill() {
        if (!S.active) return;
        const pill = document.getElementById('lt-pill');
        if (!pill) return;
        const disc = document.getElementById('lt-disc');
        const cover = getCover();
        if (disc && cover) disc.style.backgroundImage = `url("${cover}")`;
        const playing = typeof window._musicIsPlaying === 'function' ? window._musicIsPlaying() : true;
        pill.classList.toggle('paused', !playing);
        const cur = typeof window._musicCurrent === 'function' ? window._musicCurrent() : null;
        pill.title = cur ? `${cur.title}${cur.sub ? ' · ' + cur.sub : ''}` : '一起听歌';
    }

    function endTogether() {
        if (!S.active) return;
        S.active = false;
        clearInterval(S.poller);
        S.poller = null;
        document.getElementById('lt-pill')?.classList.remove('visible');
        try { window._musicPause?.(); } catch (e) {}
        if (typeof showNotification === 'function')
            showNotification('一起听歌结束了', 'info', 2200);
    }

    function togglePillPlay() {
        if (!S.active) return;
        const playing = typeof window._musicIsPlaying === 'function' ? window._musicIsPlaying() : true;
        try {
            if (playing) window._musicPause?.();
            else window._musicResume?.();
        } catch (e) {}
        syncPill();
    }

    function positionPill() {
        const pill = document.getElementById('lt-pill');
        if (!pill || !S.pillPos) return;
        pill.style.left = clamp(S.pillPos.x, 0, window.innerWidth - (pill.offsetWidth || 160)) + 'px';
        pill.style.top = clamp(S.pillPos.y, 0, window.innerHeight - (pill.offsetHeight || 50)) + 'px';
        pill.style.right = 'auto';
        pill.style.bottom = 'auto';
    }

    function initPillDrag() {
        const pill = document.getElementById('lt-pill');
        if (!pill) return;
        let on = false;
        pill.addEventListener('pointerdown', e => {
            if (e.target.closest('.lt-pill-end')) return;
            e.preventDefault();
            const r = pill.getBoundingClientRect();
            S.dragOff = { x: e.clientX - r.left, y: e.clientY - r.top };
            S.dragged = false;
            on = true;
            try { pill.setPointerCapture(e.pointerId); } catch (_) {}
        });
        pill.addEventListener('pointermove', e => {
            if (!on || !S.dragOff) return;
            e.preventDefault();
            S.dragged = true;
            pill.style.left = clamp(e.clientX - S.dragOff.x, 0, window.innerWidth - pill.offsetWidth) + 'px';
            pill.style.top = clamp(e.clientY - S.dragOff.y, 0, window.innerHeight - pill.offsetHeight) + 'px';
            pill.style.right = 'auto';
            pill.style.bottom = 'auto';
        });
        const stop = e => {
            if (!on) return;
            on = false;
            if (S.dragged) {
                const r = pill.getBoundingClientRect();
                S.pillPos = { x: r.left, y: r.top };
                localStorage.setItem(KEY_PILL_POS, JSON.stringify(S.pillPos));
            }
            S.dragOff = null;
            try { pill.releasePointerCapture(e.pointerId); } catch (_) {}
        };
        pill.addEventListener('pointerup', stop);
        pill.addEventListener('pointercancel', stop);
        pill.addEventListener('click', () => {
            if (!S.dragged) togglePillPlay();
        });
    }

    /* ---------- 随机邀请 ---------- */
    function scheduleInvite(delay, force) {
        clearTimeout(S.inviteTimer);
        const wait = delay != null ? delay : (22 + Math.random() * 38) * 60 * 1000;
        S.inviteTimer = setTimeout(() => {
            if (!S.active && !S.pending && Date.now() >= S.cooldownUntil && (force || Math.random() < 0.35)) {
                showInvite();
            }
            scheduleInvite();
        }, wait);
    }

    function bindEvents() {
        document.getElementById('lt-accept')?.addEventListener('click', acceptInvite);
        document.getElementById('lt-reject')?.addEventListener('click', declineInvite);
        document.getElementById('lt-pill-end')?.addEventListener('click', e => {
            e.stopPropagation();
            endTogether();
        });
        initPillDrag();
    }

    function init() {
        injectCSS();
        injectHTML();
        bindEvents();
        window.listenTogether = { showInvite, acceptInvite, declineInvite, endTogether };

        const late = () => scheduleInvite((2 + Math.random() * 4) * 60 * 1000, true);
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(late, 1200));
        else setTimeout(late, 1200);
    }

    init();
})();
