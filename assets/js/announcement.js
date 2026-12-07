/* ==========================================================
 * 公告栏（V5）
 *
 * - 页脚「公告」按钮随时可进
 * - 打开网页后按 data.js 里 announcement.autoShow 自动弹出
 *   内容全部来自 PROFILE_DATA.announcement，改数据即可改公告
 * ========================================================== */
(function () {
  const data = window.PROFILE_DATA || {};
  const ann = data.announcement;
  const modal = document.getElementById('announcementModal');
  const openBtn = document.querySelector('[data-open-announcement]');
  if (!modal || !ann) return;

  const bodyEl = modal.querySelector('#announcementBody');
  const dateEl = modal.querySelector('#announcementDate');
  const badgeEl = modal.querySelector('#announcementBadge');
  const introEl = modal.querySelector('#announcementIntro');

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = String(str || '');
    return div.innerHTML;
  }

  /* ---------- 渲染 ---------- */
  function render() {
    if (dateEl) dateEl.textContent = ann.date ? '更新于 ' + ann.date : '';

    if (badgeEl) {
      badgeEl.textContent = ann.badge || '';
      badgeEl.hidden = !ann.badge;
    }

    if (introEl) {
      introEl.textContent = ann.intro || '';
      introEl.hidden = !ann.intro;
    }

    bodyEl.innerHTML = (ann.sections || []).map(function (section) {
      const items = (section.items || []).map(function (text) {
        return '<li>' + escapeHtml(text) + '</li>';
      }).join('');

      /* V8：板块下面挂报名按钮（数据里给了 cta 才有） */
      let cta = '';
      if (section.cta && SIGNUP_KINDS[section.cta.kind]) {
        cta = '<div class="ann__cta-wrap">' +
                '<button type="button" class="ann__cta" data-signup-kind="' +
                  escapeHtml(section.cta.kind) + '">' +
                  escapeHtml(section.cta.label || '报名') +
                '</button>' +
                (section.cta.hint
                  ? '<p class="ann__cta-hint">' + escapeHtml(section.cta.hint) + '</p>'
                  : '') +
              '</div>';
      }

      return '<section class="ann__section">' +
               '<h3 class="ann__section-title">' + escapeHtml(section.title) + '</h3>' +
               '<ul class="ann__list">' + items + '</ul>' +
               cta +
             '</section>';
    }).join('');
  }

  /* ---------- 打开 / 关闭 ---------- */
  function openModal() {
    render();
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    modal.hidden = true;
    document.body.style.overflow = '';
  }

  if (openBtn) openBtn.addEventListener('click', openModal);

  modal.querySelectorAll('[data-close-announcement]').forEach(function (el) {
    el.addEventListener('click', closeModal);
  });

  /* ==========================================================
   * V8 报名：篮球比赛 / 健身搭子
   *
   * 入口只有公告里那两个按钮，所以逻辑就放在这个文件，
   * 不新开一个 js —— 新文件会改变单文件版的内联脚本数，得多改一处测试。
   *
   * 报名写到 community_messages：社区本来就是「所有人可读」的公开留言板，
   * 写进去就等于所有人都能看到，不用建新表、也不用你再跑 SQL。
   * 正文前面带【篮球比赛报名】/【健身搭子报名】标记，
   * 社区那边据此把这条消息画成一张报名卡。
   * ========================================================== */
  /* mode 决定弹窗里问什么：
       time    篮球 —— 问具体到场时间
       fitness 健身 —— 不问某天几点，问训练节奏（一周几练 / 周几 / 训练类型） */
  const SIGNUP_KINDS = {
    basketball: {
      tag: '篮球比赛报名',
      mode: 'time',
      title: '报名参加篮球比赛',
      sub: '填个名字和到场时间，报名会同步到社区'
    },
    fitness: {
      tag: '健身搭子报名',
      mode: 'fitness',
      title: '报名当健身搭子',
      sub: '说说你的训练节奏，报名会同步到社区'
    }
  };

  const signupModal = document.getElementById('signupModal');
  const signupForm = document.getElementById('signupForm');
  const signupName = document.getElementById('signupName');
  const signupTime = document.getElementById('signupTime');
  const signupTimeField = document.getElementById('signupTimeField');
  const signupFitnessFields = document.getElementById('signupFitnessFields');
  const signupFreq = document.getElementById('signupFreq');
  const signupDays = document.getElementById('signupDays');
  const signupTypes = document.getElementById('signupTypes');
  const signupStatus = document.getElementById('signupStatus');
  const signupSubmit = document.getElementById('signupSubmit');
  let signupKind = null;

  function openSignup(kind) {
    if (!signupModal || !signupForm || !SIGNUP_KINDS[kind]) return;
    signupKind = kind;
    const meta = SIGNUP_KINDS[kind];
    const titleEl = document.getElementById('signupTitle');
    const subEl = document.getElementById('signupSub');
    if (titleEl) titleEl.textContent = meta.title;
    if (subEl) subEl.textContent = meta.sub;
    if (signupStatus) signupStatus.textContent = '';
    /* 换 kind 时把上一个表单的勾选和输入都清掉，别串味 */
    if (signupForm) signupForm.reset();
    if (signupTimeField) signupTimeField.hidden = meta.mode !== 'time';
    if (signupFitnessFields) signupFitnessFields.hidden = meta.mode !== 'fitness';
    signupModal.hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(function () { if (signupName) signupName.focus(); }, 120);
  }

  function closeSignup() {
    if (!signupModal) return;
    signupModal.hidden = true;
    /* 公告可能还开在后面，别把它需要的滚动锁解掉 */
    if (!modal || modal.hidden) document.body.style.overflow = '';
  }

  /* 健身报名：勾了几个周几、选了哪种训练 */
  function pickedDays() {
    if (!signupDays) return [];
    return Array.prototype.slice.call(signupDays.querySelectorAll('input:checked'))
      .map(function (el) { return el.value; });
  }

  function pickedType() {
    if (!signupTypes) return '';
    const el = signupTypes.querySelector('input:checked');
    return el ? el.value : '';
  }

  /* '2026-12-10T15:00' → '2026-12-10 15:00' */
  function formatMeetTime(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(value || ''));
    if (m) return m[1] + '-' + m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5];
    return String(value || '').trim();
  }

  async function submitSignup(e) {
    if (e) e.preventDefault();
    if (!signupKind) return;

    const meta = SIGNUP_KINDS[signupKind];
    const name = ((signupName && signupName.value) || '').trim();
    const when = signupTime && signupTime.value;
    const freq = signupFreq ? signupFreq.value : '';
    const days = pickedDays();
    const type = pickedType();

    if (!name) {
      if (signupStatus) signupStatus.textContent = '先填个姓名';
      if (signupName) signupName.focus();
      return;
    }
    if (name.length > 20) {
      if (signupStatus) signupStatus.textContent = '姓名最多 20 个字';
      return;
    }
    let content;
    if (meta.mode === 'fitness') {
      if (!freq) {
        if (signupStatus) signupStatus.textContent = '选一下一周练几次';
        if (signupFreq) signupFreq.focus();
        return;
      }
      if (!days.length) {
        if (signupStatus) signupStatus.textContent = '至少选一天';
        return;
      }
      if (!type) {
        if (signupStatus) signupStatus.textContent = '选一下训练类型';
        return;
      }
      /* 例：【健身搭子报名】一周 4 练 · 周一、周三、周五、周日 · 肌肥大训练 */
      content = '【' + meta.tag + '】一周 ' + freq + ' 练 · ' +
        days.join('、') + ' · ' + type;
    } else {
      if (!when) {
        if (signupStatus) signupStatus.textContent = '选一下参加时间';
        if (signupTime) signupTime.focus();
        return;
      }
      content = '【' + meta.tag + '】参加时间：' + formatMeetTime(when);
    }

    const cfg = window.SUPABASE_CONFIG || {};
    if (!cfg.url || !cfg.anonKey) {
      if (signupStatus) signupStatus.textContent = '后台未配置，暂时报不了名';
      return;
    }

    const lastKey = 'signup_last';
    const fingerprint = content + '|' + name;
    try {
      if (localStorage.getItem(lastKey) === fingerprint) {
        if (signupStatus) signupStatus.textContent = '这条报名已经提交过了';
        return;
      }
    } catch (err) {}

    if (signupSubmit) signupSubmit.disabled = true;
    if (signupStatus) signupStatus.textContent = '提交中…';

    try {
      const res = await fetch(cfg.url + '/rest/v1/community_messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': cfg.anonKey,
          'Authorization': 'Bearer ' + cfg.anonKey,
          'Prefer': 'return=representation'
        },
        body: JSON.stringify({
          nickname: name,
          content: content,
          user_id: null,
          avatar: null
        })
      });

      if (!res.ok) throw new Error('HTTP ' + res.status);
      const rows = await res.json();

      try { localStorage.setItem(lastKey, fingerprint); } catch (err) {}

      if (signupStatus) signupStatus.textContent = '报名成功，已同步到社区。';
      if (signupForm) signupForm.reset();

      /* 社区开着的话，让它立刻拉到这条（community.js 在听） */
      document.dispatchEvent(new CustomEvent('signup:posted', {
        detail: (rows && rows[0]) || null
      }));

      setTimeout(closeSignup, 1100);
    } catch (err) {
      console.error('[signup]', err);
      /* 别再把「服务下线」说成「换个网络」：先判断到底是哪种失败 */
      const raw = String((err && err.message) || '');
      const offline = err instanceof TypeError ||
        /failed to fetch|load failed|network/i.test(raw);
      if (signupStatus) {
        signupStatus.textContent = offline
          ? '提交失败：连不上云端，报名没有保存，稍后再试'
          : '提交失败：' + (raw.replace(/^API \d+:\s*/, '') || '稍后再试');
      }
    } finally {
      if (signupSubmit) signupSubmit.disabled = false;
    }
  }

  if (signupForm) signupForm.addEventListener('submit', submitSignup);
  if (signupModal) {
    signupModal.querySelectorAll('[data-close-signup]').forEach(function (el) {
      el.addEventListener('click', closeSignup);
    });
  }

  /* 公告里的按钮是动态渲染的，用事件委托，只绑一次 */
  bodyEl.addEventListener('click', function (e) {
    const btn = e.target && e.target.closest ? e.target.closest('[data-signup-kind]') : null;
    if (btn) openSignup(btn.getAttribute('data-signup-kind'));
  });

  /* 方便别的模块 / 控制台调用 */
  window.Signup = { open: openSignup };

  /* ---------- 自动弹出 ---------- */
  const AUTO_KEY = 'announcement_auto';

  function shouldAutoShow() {
    const mode = ann.autoShow || 'session';
    if (mode === 'off') return false;
    if (mode === 'always') return true;

    if (mode === 'daily') {
      let today = '';
      try { today = new Date().toISOString().slice(0, 10); } catch (e) {}
      try {
        if (localStorage.getItem(AUTO_KEY) === today) return false;
        localStorage.setItem(AUTO_KEY, today);
      } catch (e) {}
      return true;
    }

    /* 默认 session：一个浏览器会话只弹一次 */
    try {
      if (sessionStorage.getItem(AUTO_KEY) === '1') return false;
      sessionStorage.setItem(AUTO_KEY, '1');
    } catch (e) {}
    return true;
  }

  if (!shouldAutoShow()) return;

  /* 等开场消息先滚出来，别一上来就盖住 */
  setTimeout(function () {
    /* 用户已经自己打开了别的弹窗，就不打扰 */
    const busy = ['communityModal', 'feedbackModal', 'changelogModal', 'registerModal', 'signupModal']
      .some(function (id) {
        const m = document.getElementById(id);
        return m && !m.hidden;
      });
    if (busy || !modal.hidden) return;
    openModal();
  }, 1400);
})();
