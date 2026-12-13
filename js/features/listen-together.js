/* 一起听歌：梦角随机发起邀请 → 接受后自动播放 → 悬浮胶囊 → 点开为底部播放卡片 */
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
        playerWasVisible: false,
        sheetOpen: false,
        lyrics: [],
        lyricCache: new Map(),
        lyricKey: null,
        lyricIndex: -2,
        lastLyricLine: -1,
        queueIndex: -1,
    };

    try { S.pillPos = JSON.parse(localStorage.getItem(KEY_PILL_POS) || 'null'); } catch (e) { S.pillPos = null; }

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
    const fmtTime = (s) => {
        if (!s || !isFinite(s)) return '00:00';
        return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0');
    };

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
    color:#fff;user-select:none;touch-action:none;cursor:pointer;
}
#lt-pill.visible{display:flex;animation:ltPillIn .3s cubic-bezier(.22,1,.36,1);}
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

#lt-sheet-overlay{
    position:fixed;inset:0;z-index:99995;
    display:none;align-items:flex-end;justify-content:center;
    background:rgba(0,0,0,.45);
    backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);
}
#lt-sheet-overlay.visible{display:flex;animation:ltFade .22s ease;}
.lt-sheet{
    width:100%;max-width:560px;
    height:min(88vh,700px);
    height:min(88dvh,700px);
    background:linear-gradient(180deg,#16203a 0%,#0b1120 100%);
    border-radius:26px 26px 0 0;
    border-top:1px solid rgba(255,255,255,.1);
    box-shadow:0 -20px 70px rgba(0,0,0,.55);
    display:flex;flex-direction:column;color:#fff;
    padding:6px 18px calc(14px + env(safe-area-inset-bottom));
    animation:ltSheetIn .35s cubic-bezier(.22,1,.36,1);
}
.lt-sheet-grab{width:38px;height:4px;border-radius:4px;background:rgba(255,255,255,.22);margin:6px auto 8px;flex-shrink:0;}
.lt-sheet-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-shrink:0;}
.lt-sheet-head-left{display:flex;align-items:center;gap:10px;min-width:0;}
.lt-sheet-avs{display:flex;align-items:center;flex-shrink:0;}
.lt-sheet-av{
    width:30px;height:30px;border-radius:50%;overflow:hidden;
    background:var(--accent-color,#e0698a);
    border:1.5px solid rgba(255,255,255,.8);
    display:flex;align-items:center;justify-content:center;flex-shrink:0;
}
.lt-sheet-av + .lt-sheet-av{margin-left:-9px;}
.lt-sheet-av img{width:100%;height:100%;object-fit:cover;}
.lt-sheet-av i{font-size:12px;color:rgba(255,255,255,.85);}
.lt-sheet-kicker{font-size:10px;letter-spacing:.24em;color:rgba(255,255,255,.4);line-height:1.2;}
.lt-sheet-partner{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:130px;line-height:1.3;}
.lt-sheet-head-btns{display:flex;gap:6px;flex-shrink:0;}
.lt-sheet-btn{
    width:32px;height:32px;border-radius:50%;border:none;cursor:pointer;
    background:rgba(255,255,255,.1);color:rgba(255,255,255,.75);
    display:flex;align-items:center;justify-content:center;font-size:12px;
    transition:background .2s,color .2s,transform .15s;
}
.lt-sheet-btn:hover{background:rgba(255,255,255,.2);color:#fff;transform:scale(1.06);}
#lt-sheet-end{background:rgba(255,82,82,.22);color:#ff8a8a;}
#lt-sheet-end:hover{background:rgba(255,82,82,.4);color:#fff;}
.lt-sheet-main{
    flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;
    padding-top:8px;
}
.lt-sheet-disc-wrap{position:relative;width:84px;height:84px;flex-shrink:0;margin-bottom:10px;}
.lt-sheet-disc{
    position:absolute;inset:0;border-radius:50%;
    background:linear-gradient(135deg,#2c2c2c,#0c0c0c);
    background-size:cover;background-position:center;
    box-shadow:0 10px 30px rgba(0,0,0,.5),inset 0 0 0 1px rgba(255,255,255,.14);
    animation:ltSpin 5s linear infinite;
}
.lt-sheet-disc::after{
    content:'';position:absolute;inset:0;border-radius:50%;
    background:repeating-radial-gradient(circle at center,rgba(255,255,255,.07) 0 1px,transparent 1px 5px);
}
.lt-sheet-hole{
    position:absolute;left:50%;top:50%;width:18px;height:18px;
    margin:-9px 0 0 -9px;border-radius:50%;
    background:rgba(14,14,14,.94);border:1px solid rgba(255,255,255,.16);
}
.lt-sheet.paused .lt-sheet-disc{animation-play-state:paused;}
.lt-sheet-title{
    font-size:16px;font-weight:700;max-width:100%;
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.lt-sheet-sub{
    font-size:11.5px;color:rgba(255,255,255,.45);margin-top:3px;
    max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.lt-tabs{display:flex;gap:6px;margin:12px 0 6px;flex-shrink:0;}
.lt-tab{
    padding:5px 16px;border-radius:14px;border:none;cursor:pointer;
    background:rgba(255,255,255,.07);color:rgba(255,255,255,.55);
    font-size:12px;transition:background .2s,color .2s;
}
.lt-tab.active{background:rgba(var(--accent-color-rgb,224,105,138),.22);color:#fff;}
.lt-panel{width:100%;flex:1;min-height:110px;display:flex;flex-direction:column;overflow:hidden;}
.lt-lyrics{
    flex:1;min-height:0;overflow-y:auto;scrollbar-width:none;
    text-align:center;padding:6px 6px 18px;
    -webkit-overflow-scrolling:touch;overscroll-behavior:contain;
}
.lt-lyrics::-webkit-scrollbar{display:none;}
.lt-lyric-line{
    font-size:13px;line-height:1.9;color:rgba(255,255,255,.38);
    transition:color .25s,transform .25s;padding:2px 0;
}
.lt-lyric-line.active{color:#fff;font-weight:600;transform:scale(1.03);}
.lt-lyric-empty{font-size:12px;color:rgba(255,255,255,.35);padding:28px 0;}
.lt-queue{
    flex:1;min-height:0;overflow-y:auto;scrollbar-width:none;
    -webkit-overflow-scrolling:touch;overscroll-behavior:contain;
}
.lt-queue::-webkit-scrollbar{display:none;}
.lt-queue-item{
    display:flex;align-items:center;gap:10px;
    padding:8px 6px;border-radius:10px;cursor:pointer;
    transition:background .18s;
}
.lt-queue-item:hover{background:rgba(255,255,255,.06);}
.lt-queue-item.playing{background:rgba(var(--accent-color-rgb,224,105,138),.14);}
.lt-queue-idx{
    width:18px;text-align:right;font-size:11px;
    color:rgba(255,255,255,.35);flex-shrink:0;
    font-variant-numeric:tabular-nums;
}
.lt-queue-item.playing .lt-queue-idx{color:var(--accent-color,#e0698a);}
.lt-queue-info{min-width:0;flex:1;}
.lt-queue-title{
    font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.lt-queue-item.playing .lt-queue-title{color:var(--accent-color,#e0698a);font-weight:600;}
.lt-queue-sub{
    font-size:10.5px;color:rgba(255,255,255,.36);
    white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
.lt-progress-wrap{flex-shrink:0;padding-top:8px;}
.lt-progress{
    height:4px;border-radius:4px;background:rgba(255,255,255,.14);
    cursor:pointer;position:relative;touch-action:none;
}
.lt-progress-bar{
    height:100%;width:0;border-radius:4px;
    background:linear-gradient(90deg,rgba(var(--accent-color-rgb,224,105,138),.7),var(--accent-color,#e0698a));
    transition:width .2s linear;
}
.lt-times{
    display:flex;justify-content:space-between;
    font-size:10.5px;color:rgba(255,255,255,.4);
    margin-top:6px;font-variant-numeric:tabular-nums;
}
.lt-controls{
    display:flex;align-items:center;justify-content:space-between;
    padding:8px 6px 0;flex-shrink:0;
}
.lt-ctrl{
    width:38px;height:38px;border-radius:50%;border:none;background:none;
    color:rgba(255,255,255,.8);cursor:pointer;font-size:15px;
    display:flex;align-items:center;justify-content:center;
    transition:transform .15s,color .2s;position:relative;
}
.lt-ctrl:hover{color:#fff;transform:scale(1.1);}
.lt-mode-btn[data-mode="single"]::after{
    content:'1';position:absolute;right:5px;bottom:4px;
    font-size:8px;font-weight:700;color:var(--accent-color,#e0698a);
}
.lt-ctrl-play{
    width:52px;height:52px;font-size:19px;
    background:linear-gradient(135deg,var(--accent-color,#e0698a),var(--accent-color-dark,#b84d6c));
    color:#fff;box-shadow:0 8px 24px rgba(var(--accent-color-rgb,224,105,138),.4);
}
.lt-ctrl-play:hover{color:#fff;}

@keyframes ltFade{from{opacity:0}to{opacity:1}}
@keyframes ltCardIn{from{opacity:0;transform:translateY(28px) scale(.94)}to{opacity:1;transform:none}}
@keyframes ltPillIn{from{opacity:0;transform:translateX(16px)}to{opacity:1;transform:none}}
@keyframes ltSheetIn{from{opacity:.4;transform:translateY(60px)}to{opacity:1;transform:none}}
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

<div id="lt-sheet-overlay">
  <div class="lt-sheet" id="lt-sheet">
    <div class="lt-sheet-grab"></div>
    <div class="lt-sheet-head">
      <div class="lt-sheet-head-left">
        <div class="lt-sheet-avs">
          <div class="lt-sheet-av" id="lt-sheet-av-me"><i class="fas fa-user"></i></div>
          <div class="lt-sheet-av" id="lt-sheet-av-partner"><i class="fas fa-user"></i></div>
        </div>
        <div class="lt-sheet-head-txt">
          <div class="lt-sheet-kicker">一起听歌</div>
          <div class="lt-sheet-partner" id="lt-sheet-partner">对方</div>
        </div>
      </div>
      <div class="lt-sheet-head-btns">
        <button class="lt-sheet-btn" id="lt-sheet-end" title="结束一起听歌"><i class="fas fa-xmark"></i></button>
        <button class="lt-sheet-btn" id="lt-sheet-min" title="收起"><i class="fas fa-chevron-down"></i></button>
      </div>
    </div>

    <div class="lt-sheet-main">
      <div class="lt-sheet-disc-wrap">
        <div class="lt-sheet-disc" id="lt-sheet-disc"></div>
        <span class="lt-sheet-hole"></span>
      </div>
      <div class="lt-sheet-title" id="lt-sheet-title">暂无歌曲</div>
      <div class="lt-sheet-sub" id="lt-sheet-sub"></div>

      <div class="lt-tabs">
        <button class="lt-tab active" data-tab="lyrics">歌词</button>
        <button class="lt-tab" data-tab="queue">歌单</button>
      </div>

      <div class="lt-panel" id="lt-panel-lyrics">
        <div class="lt-lyrics" id="lt-lyrics"><div class="lt-lyric-empty">暂无歌词</div></div>
      </div>
      <div class="lt-panel" id="lt-panel-queue" style="display:none;">
        <div class="lt-queue" id="lt-queue"></div>
      </div>
    </div>

    <div class="lt-progress-wrap">
      <div class="lt-progress" id="lt-progress"><div class="lt-progress-bar" id="lt-progress-bar"></div></div>
      <div class="lt-times"><span id="lt-time-cur">00:00</span><span id="lt-time-dur">00:00</span></div>
    </div>

    <div class="lt-controls">
      <button class="lt-ctrl lt-mode-btn" id="lt-mode" data-mode="sequence" title="播放模式"><i class="fas fa-repeat"></i></button>
      <button class="lt-ctrl" id="lt-prev" title="上一首"><i class="fas fa-backward-step"></i></button>
      <button class="lt-ctrl lt-ctrl-play" id="lt-play" title="播放/暂停"><i class="fas fa-play" id="lt-play-icon"></i></button>
      <button class="lt-ctrl" id="lt-next" title="下一首"><i class="fas fa-forward-step"></i></button>
      <button class="lt-ctrl" id="lt-list" title="歌单"><i class="fas fa-list"></i></button>
    </div>
  </div>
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

    /* ---------- 邀请卡片 ---------- */
    function fillInvite(song) {
        setAv(document.getElementById('lt-card-av'), getPartnerAvatar());
        setText('lt-card-name', getPartnerName());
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

        let info = null;
        try { info = window._musicPlayIndex ? window._musicPlayIndex(S.pendingIndex) : null; } catch (e) {}
        if (!info) {
            if (typeof showNotification === 'function')
                showNotification('歌单是空的，先导入几首歌吧', 'warning', 3000);
            return;
        }

        S.active = true;
        /* 一起听歌期间隐藏原来的悬浮播放器，只保留胶囊 */
        S.playerWasVisible = typeof window._musicPlayerVisible === 'function' ? window._musicPlayerVisible() : false;
        try { window._musicSetPlayerVisible?.(false); } catch (e) {}

        fillPill();
        const pill = document.getElementById('lt-pill');
        if (pill) { pill.classList.add('visible'); positionPill(); }
        syncPill();
        startPoller();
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
        const cover = getCover();
        if (disc && cover) disc.style.backgroundImage = `url("${cover}")`;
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
        stopPoller();
        closeSheet(true);
        document.getElementById('lt-pill')?.classList.remove('visible');
        try { window._musicPause?.(); } catch (e) {}
        try { window._musicSetPlayerVisible?.(S.playerWasVisible); } catch (e) {}
        if (typeof showNotification === 'function')
            showNotification('一起听歌结束了', 'info', 2200);
    }

    function positionPill() {
        const pill = document.getElementById('lt-pill');
        if (!pill || !S.pillPos) return;
        pill.style.left = clamp(S.pillPos.x, 0, window.innerWidth - (pill.offsetWidth || 160)) + 'px';
        pill.style.top = clamp(S.pillPos.y, 0, window.innerHeight - (pill.offsetHeight || 50)) + 'px';
        pill.style.right = 'auto';
        pill.style.bottom = 'auto';
    }

    /* ---------- 底部播放卡片 ---------- */
    function openSheet() {
        if (!S.active) return;
        S.sheetOpen = true;
        S.queueIndex = -1;
        S.lyricIndex = -2;
        S.lastLyricLine = -1;
        document.getElementById('lt-pill')?.classList.remove('visible');
        const ov = document.getElementById('lt-sheet-overlay');
        if (ov) ov.classList.add('visible');
        setAv(document.getElementById('lt-sheet-av-me'), getMyAvatar());
        setAv(document.getElementById('lt-sheet-av-partner'), getPartnerAvatar());
        setText('lt-sheet-partner', getPartnerName());
        renderSheet();
        renderQueue();
        const cur = typeof window._musicCurrent === 'function' ? window._musicCurrent() : null;
        if (cur) loadLyrics(cur, true);
        updateProgress();
        updatePlayIcon();
        updateModeBtn();
    }

    function closeSheet(force) {
        document.getElementById('lt-sheet-overlay')?.classList.remove('visible');
        S.sheetOpen = false;
        if (!force && S.active) {
            const pill = document.getElementById('lt-pill');
            if (pill) { pill.classList.add('visible'); positionPill(); }
        }
    }

    function renderSheet() {
        const cur = typeof window._musicCurrent === 'function' ? window._musicCurrent() : null;
        if (!cur) return;
        setText('lt-sheet-title', cur.title || '未知歌曲');
        setText('lt-sheet-sub', cur.sub || '未知歌手');
        const disc = document.getElementById('lt-sheet-disc');
        const cover = getCover();
        if (disc && cover) disc.style.backgroundImage = `url("${cover}")`;
    }

    function renderQueue() {
        const box = document.getElementById('lt-queue');
        if (!box) return;
        const list = typeof window._musicList === 'function' ? window._musicList() : [];
        const cur = typeof window._musicCurrent === 'function' ? window._musicCurrent() : null;
        box.innerHTML = '';
        list.forEach(song => {
            const row = document.createElement('div');
            row.className = 'lt-queue-item' + (cur && song.index === cur.index ? ' playing' : '');
            row.innerHTML = `<span class="lt-queue-idx">${song.index + 1}</span>
                <div class="lt-queue-info">
                    <div class="lt-queue-title">${esc(song.title)}</div>
                    <div class="lt-queue-sub">${esc(song.sub)}</div>
                </div>`;
            row.addEventListener('click', () => {
                try { window._musicPlayIndex?.(song.index); } catch (e) {}
                S.lyricIndex = -2;
                renderSheet();
                renderQueue();
                const c = typeof window._musicCurrent === 'function' ? window._musicCurrent() : null;
                if (c) loadLyrics(c, true);
                updateProgress();
                updatePlayIcon();
            });
            box.appendChild(row);
        });
    }

    function parseLrc(text) {
        const out = [];
        String(text || '').split(/\r?\n/).forEach(line => {
            const stamps = [...line.matchAll(/\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
            if (!stamps.length) return;
            const content = line.replace(/\[[^\]]*\]/g, '').trim();
            if (!content) return;
            stamps.forEach(m => {
                const frac = m[3] ? parseFloat('0.' + m[3]) : 0;
                out.push({ t: (+m[1]) * 60 + (+m[2]) + frac, text: content });
            });
        });
        out.sort((a, b) => a.t - b.t);
        return out;
    }

    function renderLyrics(placeholder) {
        const box = document.getElementById('lt-lyrics');
        if (!box) return;
        if (!S.lyrics.length) {
            box.innerHTML = `<div class="lt-lyric-empty">${placeholder || '暂无歌词'}</div>`;
            return;
        }
        box.innerHTML = '';
        S.lyrics.forEach((l, i) => {
            const d = document.createElement('div');
            d.className = 'lt-lyric-line';
            d.dataset.i = i;
            d.textContent = l.text;
            box.appendChild(d);
        });
        S.lastLyricLine = -1;
        updateLyricHighlight(true);
    }

    function loadLyrics(cur, force) {
        if (!cur) { S.lyrics = []; renderLyrics(); return; }
        const url = (typeof window._musicLyricUrl === 'function' && window._musicLyricUrl()) || '';
        const key = url || ('idx:' + cur.index);
        if (!force && S.lyricKey === key) return;
        S.lyricKey = key;
        S.lyricIndex = cur.index;
        S.lastLyricLine = -1;

        if (S.lyricCache.has(key)) {
            S.lyrics = S.lyricCache.get(key);
            renderLyrics();
            return;
        }
        if (!url) {
            S.lyrics = [];
            renderLyrics();
            return;
        }
        S.lyrics = [];
        renderLyrics('歌词加载中…');
        fetch(url, { cache: 'no-store' })
            .then(r => (r.ok ? r.text() : ''))
            .then(text => {
                if (S.lyricKey !== key) return;
                const lines = parseLrc(text);
                S.lyricCache.set(key, lines);
                S.lyrics = lines;
                renderLyrics();
            })
            .catch(() => { if (S.lyricKey === key) renderLyrics(); });
    }

    function updateLyricHighlight(force) {
        if (!S.sheetOpen || !S.lyrics.length) return;
        const p = typeof window._musicProgress === 'function' ? window._musicProgress() : { current: 0 };
        const t = p.current + 0.15;
        let idx = -1;
        for (let i = 0; i < S.lyrics.length; i++) {
            if (S.lyrics[i].t <= t) idx = i;
            else break;
        }
        if (!force && idx === S.lastLyricLine) return;
        S.lastLyricLine = idx;
        const box = document.getElementById('lt-lyrics');
        if (!box) return;
        box.querySelectorAll('.lt-lyric-line').forEach(el => el.classList.remove('active'));
        const el = box.querySelector(`.lt-lyric-line[data-i="${idx}"]`);
        if (el) {
            el.classList.add('active');
            const target = el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2;
            box.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
        }
    }

    function updateProgress() {
        const p = typeof window._musicProgress === 'function' ? window._musicProgress() : { current: 0, duration: 0 };
        const bar = document.getElementById('lt-progress-bar');
        if (bar) bar.style.width = (p.duration ? (p.current / p.duration) * 100 : 0) + '%';
        setText('lt-time-cur', fmtTime(p.current));
        setText('lt-time-dur', fmtTime(p.duration));
    }

    function updatePlayIcon() {
        const playing = typeof window._musicIsPlaying === 'function' ? window._musicIsPlaying() : true;
        const icon = document.getElementById('lt-play-icon');
        if (icon) icon.className = playing ? 'fas fa-pause' : 'fas fa-play';
        document.getElementById('lt-sheet')?.classList.toggle('paused', !playing);
    }

    function updateModeBtn() {
        const mode = (typeof window._musicGetPlayMode === 'function' && window._musicGetPlayMode()) || 'sequence';
        const btn = document.getElementById('lt-mode');
        if (!btn) return;
        btn.dataset.mode = mode;
        const icon = btn.querySelector('i');
        if (icon) icon.className = mode === 'shuffle' ? 'fas fa-shuffle' : 'fas fa-repeat';
    }

    function toggleSheetPlay() {
        const playing = typeof window._musicIsPlaying === 'function' ? window._musicIsPlaying() : true;
        try {
            if (playing) window._musicPause?.();
            else window._musicResume?.();
        } catch (e) {}
        updatePlayIcon();
    }

    function switchTab(name) {
        document.querySelectorAll('#lt-sheet-overlay .lt-tab').forEach(b => {
            b.classList.toggle('active', b.dataset.tab === name);
        });
        const lp = document.getElementById('lt-panel-lyrics');
        const qp = document.getElementById('lt-panel-queue');
        if (lp) lp.style.display = name === 'lyrics' ? '' : 'none';
        if (qp) qp.style.display = name === 'queue' ? '' : 'none';
        if (name === 'queue') renderQueue();
        else updateLyricHighlight(true);
    }

    /* ---------- 轮询同步 ---------- */
    function startPoller() {
        clearInterval(S.poller);
        S.poller = setInterval(tick, 800);
    }
    function stopPoller() {
        clearInterval(S.poller);
        S.poller = null;
    }

    function tick() {
        if (!S.active) return;
        syncPill();
        if (!S.sheetOpen) return;

        const cur = typeof window._musicCurrent === 'function' ? window._musicCurrent() : null;
        const playing = typeof window._musicIsPlaying === 'function' ? window._musicIsPlaying() : true;
        document.getElementById('lt-sheet')?.classList.toggle('paused', !playing);
        updatePlayIcon();
        updateProgress();
        if (cur && cur.index !== S.lyricIndex) loadLyrics(cur);
        updateLyricHighlight();
        if (cur && cur.index !== S.queueIndex) {
            S.queueIndex = cur.index;
            renderSheet();
            renderQueue();
        }
    }

    /* ---------- 胶囊拖拽 ---------- */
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
            if (!S.dragged) openSheet();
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
        document.getElementById('lt-sheet-min')?.addEventListener('click', () => closeSheet(false));
        document.getElementById('lt-sheet-end')?.addEventListener('click', endTogether);
        document.getElementById('lt-sheet-overlay')?.addEventListener('click', e => {
            if (e.target.id === 'lt-sheet-overlay') closeSheet(false);
        });
        document.getElementById('lt-play')?.addEventListener('click', toggleSheetPlay);
        document.getElementById('lt-prev')?.addEventListener('click', () => {
            try { window._musicPrev?.(); } catch (e) {}
            S.lyricIndex = -2;
            renderSheet(); renderQueue(); updatePlayIcon();
            const c = window._musicCurrent?.();
            if (c) loadLyrics(c, true);
            updateProgress();
        });
        document.getElementById('lt-next')?.addEventListener('click', () => {
            try { window._musicNext?.(); } catch (e) {}
            S.lyricIndex = -2;
            renderSheet(); renderQueue(); updatePlayIcon();
            const c = window._musicCurrent?.();
            if (c) loadLyrics(c, true);
            updateProgress();
        });
        document.getElementById('lt-mode')?.addEventListener('click', () => {
            let mode = 'sequence';
            try { mode = window._musicCyclePlayMode?.() || 'sequence'; } catch (e) {}
            updateModeBtn();
            const labels = { sequence: '顺序播放', single: '单曲循环', shuffle: '随机播放' };
            if (typeof showNotification === 'function') showNotification(labels[mode] || '', 'info', 1000);
        });
        document.querySelectorAll('#lt-sheet-overlay .lt-tab').forEach(btn => {
            btn.addEventListener('click', () => switchTab(btn.dataset.tab));
        });
        document.getElementById('lt-list')?.addEventListener('click', () => switchTab('queue'));
        document.getElementById('lt-progress')?.addEventListener('click', (e) => {
            const p = typeof window._musicProgress === 'function' ? window._musicProgress() : null;
            if (!p || !p.duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            try { window._musicSeek?.(((e.clientX - rect.left) / rect.width) * p.duration); } catch (err) {}
            updateProgress();
        });
        initPillDrag();
    }

    function init() {
        injectCSS();
        injectHTML();
        bindEvents();
        window.listenTogether = { showInvite, acceptInvite, declineInvite, endTogether, openSheet, closeSheet };

        const late = () => scheduleInvite((2 + Math.random() * 4) * 60 * 1000, true);
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(late, 1200));
        else setTimeout(late, 1200);
    }

    init();
})();
