const API_URL = 'https://script.google.com/macros/s/AKfycbz3N_6z63esc_s0NKTa9w2MJ_aQk3B4AudMpRIZAoGxovN4N-IiyPoPu2bnmbMjexOG/exec';

async function fetchBootstrap() {
  const res = await fetch(API_URL + '?api=bootstrap', {
    method: 'GET',
    credentials: 'omit',
    redirect: 'follow',
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || 'Failed to load standup data');
  return json.data;
}

async function postStandup(payload) {
  const res = await fetch(API_URL, {
    method: 'POST',
    credentials: 'omit',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || 'Could not save standup');
  return json;
}

(function () {
    let teamsMap = {};
    let teamsList = [];
    let defaultSprint = 'Sprint 1';
    let isSubmitting = false;
    let isRoaming = false;
    let dodgeCount = 0;
    let lastDodgeTime = 0;
    let curX = 0;
    let curY = 0;
    let mouseX = 0;
    let mouseY = 0;
    let runTimer = null;
    let creepTimer = null;

    const REQ_IDS = ['team', 'sprint', 'student', 'task', 'progress', 'nextSteps'];

    const DODGE_TAUNTS = [
      'كمّل الفورم الأول يا هندسة! 🏃‍♂️',
      'عايز تبعت الفورم فاضي؟ لأ يا باشا!',
      'الجلابية بتتقطع من الجري.. اكتب الـ Progress الأول!',
      'يا عم اكتب سطرين بضمير، كريم هيسألنا في الميتنج!',
      'مفيش Attendance ببلاش يا نجم!',
      'حتى الـ AI مش هيرضى يبعته فاضي.. كمّل الخانات!',
      'استنى بس ألم الجلابية.. مش هتلحقني!',
      'يا هندسة ده Standup مش تصفح فيسبوك!',
      'No Progress = No Attendance!',
      'عاش عليك بس لسه في خانات ناقصة، كمّلهم ونتفاهم!',
    ];

    const CREEP_LINES = [
      'رايح فين يا هندسة؟ 👀',
      'أنا راجعلك بالراحة أهو.. كمّل بس الفورم',
      'متعملش نفسك مش شايفني 👀',
      'الشاي بيبرد.. اكتب الـ Task وخلّصنا ☕',
      'واحدة واحدة أهو.. قربت أجيلك تاني 👀',
      'لسه مستنيك تخلص.. ماشي على مهلي خالص',
      'خد وقتك يا بطل.. بس أوعى تنسى الـ Sprint!',
    ];

    const $ = function (id) { return document.getElementById(id); };
    const val = function (id) { return ($(id).value || '').trim(); };

    function isArabicText(str) {
      return /[\u0600-\u06FF]/.test(str || '');
    }

    function setBubbleText(el, text) {
      el.setAttribute('dir', isArabicText(text) ? 'rtl' : 'ltr');
      el.textContent = text;
    }

    /* ==================== Mascot Live Reactions & Eye Tracking ==================== */

    function setMascot(text, mood) {
      const bubble = $('mascotBubble');
      setBubbleText(bubble, text);
      bubble.className = 'mascot-bubble pop' + (mood ? ' ' + mood : '');
      setTimeout(function () { bubble.classList.remove('pop'); }, 150);

      $('mMouthNormal').style.display = mood === 'warn' || mood === 'hype' ? 'none' : 'block';
      $('mMouthSus').style.display = mood === 'warn' ? 'block' : 'none';
      $('mMouthHype').style.display = mood === 'hype' ? 'block' : 'none';
    }

    document.addEventListener('pointermove', function (e) {
      mouseX = e.clientX;
      mouseY = e.clientY;
      const svg = $('mascotSvg');
      if (svg) {
        const rect = svg.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = Math.max(-2.6, Math.min(2.6, (e.clientX - cx) / 90));
        const dy = Math.max(-2.2, Math.min(2.2, (e.clientY - cy) / 90));
        $('pupilL').setAttribute('cx', (25 + dx).toFixed(1));
        $('pupilL').setAttribute('cy', (31 + dy).toFixed(1));
        $('pupilR').setAttribute('cx', (47 + dx).toFixed(1));
        $('pupilR').setAttribute('cy', (31 + dy).toFixed(1));
      }

      // Proximity dodge zone! If mouse enters within 68px of El-Hajj Submit while incomplete, he bolts!
      if (!isFormReady() && !isSubmitting && window.innerWidth > 540) {
        const btn = $('submitBtn');
        if (btn) {
          const b = btn.getBoundingClientRect();
          const pad = isRoaming ? 68 : 34;
          if (
            e.clientX >= b.left - pad &&
            e.clientX <= b.right + pad &&
            e.clientY >= b.top - pad &&
            e.clientY <= b.bottom + pad
          ) {
            boltAcrossPage(false, e.clientX, e.clientY);
          }
        }
      }
    }, { passive: true });

    /* ==================== Validation & Chill Tea State ==================== */

    function isLazyText(str) {
      if (!str || str.length < 3) return true;
      if (/^(.)\1{3,}$/.test(str)) return true;
      if (/^test+$/i.test(str)) return true;
      return false;
    }

    function isFormReady() {
      for (let i = 0; i < REQ_IDS.length; i++) {
        if (!val(REQ_IDS[i])) return false;
      }
      return true;
    }

    function stopCreeping() {
      clearTimeout(creepTimer);
      const guy = $('galabiyaGuy');
      if (guy) guy.classList.remove('creeping');
    }

    function rectsOverlap(ax, ay, aw, ah, bRect, pad) {
      if (!bRect) return false;
      const p = pad || 0;
      return !(ax + aw < bRect.left - p || ax > bRect.right + p || ay + ah < bRect.top - p || ay > bRect.bottom + p);
    }

    function getActiveTypingRect() {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
        return el.getBoundingClientRect();
      }
      return null;
    }

    function scheduleSlowCreepBack() {
      clearTimeout(creepTimer);
      if (window.innerWidth <= 540) return;

      creepTimer = setTimeout(function () {
        if (!isRoaming || isFormReady() || isSubmitting) return;
        const guy = $('galabiyaGuy');
        const taunt = $('tauntBubble');
        const rect = guy.getBoundingClientRect();
        const w = rect.width || 275;
        const h = rect.height || 135;

        const typingRect = getActiveTypingRect();
        const sheetEl = document.querySelector('.sheet');
        const sheetRect = sheetEl ? sheetEl.getBoundingClientRect() : null;

        // Pick a respectful target: creeps toward cursor, or stays peeking from open side margin while typing!
        let targetX = mouseX;
        let targetY = mouseY;

        if (typingRect && sheetRect) {
          // Park smoothly in the widest side margin outside the form so he NEVER blocks typing!
          const spaceRight = window.innerWidth - sheetRect.right;
          const spaceLeft = sheetRect.left;
          if (spaceRight >= w + 24) {
            targetX = sheetRect.right + 18 + w / 2;
            targetY = typingRect.top + typingRect.height / 2;
          } else if (spaceLeft >= w + 24) {
            targetX = sheetRect.left - 18 - w / 2;
            targetY = typingRect.top + typingRect.height / 2;
          } else {
            scheduleSlowCreepBack();
            return;
          }
        }

        const centerX = curX + w / 2;
        const centerY = curY + h / 2;
        const dx = targetX - centerX;
        const dy = targetY - centerY;
        const dist = Math.hypot(dx, dy);

        if (dist > 155) {
          const step = Math.min(dist - 125, 115);
          const ratio = step / dist;
          const nextX = Math.max(16, Math.min(window.innerWidth - w - 16, Math.round(curX + dx * ratio)));
          const nextY = Math.max(66, Math.min(window.innerHeight - h - 24, Math.round(curY + dy * ratio)));

          // Safety guard: never land on top of an active typing input
          if (typingRect && rectsOverlap(nextX, nextY, w, h, typingRect, 20)) {
            scheduleSlowCreepBack();
            return;
          }

          guy.classList.toggle('face-left', nextX < curX);
          guy.classList.remove('running');
          guy.classList.add('creeping');
          guy.style.transform = 'translate3d(' + nextX + 'px, ' + nextY + 'px, 0)';

          curX = nextX;
          curY = nextY;

          setBubbleText(taunt, CREEP_LINES[dodgeCount % CREEP_LINES.length]);
          taunt.classList.add('show');

          creepTimer = setTimeout(function () {
            guy.classList.remove('creeping');
            if (isRoaming && !isFormReady() && !isSubmitting) {
              scheduleSlowCreepBack();
            }
          }, 5250);
        } else {
          scheduleSlowCreepBack();
        }
      }, 2500);
    }

    function returnHomeAndChill() {
      stopCreeping();
      const guy = $('galabiyaGuy');
      const slot = $('homeSlot');
      const taunt = $('tauntBubble');

      if (isRoaming) {
        // Glide back to the home slot smoothly before snapping into layout
        const slotRect = slot.getBoundingClientRect();
        const guyRect = guy.getBoundingClientRect();
        const targetX = Math.round(slotRect.left + (slotRect.width - guyRect.width) / 2);
        const targetY = Math.round(slotRect.top + 26);

        guy.classList.add('running');
        guy.style.transform = 'translate3d(' + targetX + 'px, ' + targetY + 'px, 0)';

        setTimeout(function () {
          if (!isFormReady()) return;
          isRoaming = false;
          slot.appendChild(guy); // dock cleanly back inside the form home slot
          guy.classList.remove('roaming', 'running', 'face-left');
          guy.style.transform = '';
          slot.classList.remove('escaped');
          slot.classList.add('ready');
          guy.classList.add('chilling');
          $('btnLabel').textContent = 'Send Standup';
          setBubbleText(taunt, 'الله عليك يا بطل.. خدلك بق شاي وابعت! ☕');
          taunt.classList.add('show');
        }, 870);
      } else {
        slot.classList.remove('escaped');
        slot.classList.add('ready');
        guy.classList.add('chilling');
        guy.classList.remove('running', 'face-left');
        $('btnLabel').textContent = 'Send Standup';
        setBubbleText(taunt, 'الله عليك يا بطل.. خدلك بق شاي وابعت! ☕');
        taunt.classList.add('show');
      }
    }

    function syncReadyState() {
      const ready = isFormReady();
      const guy = $('galabiyaGuy');
      const slot = $('homeSlot');

      if (ready && !isSubmitting) {
        returnHomeAndChill();
        setMascot('All done! He sat down with his tea — hit Send Standup!', 'hype');
      } else if (!isSubmitting) {
        slot.classList.remove('ready');
        guy.classList.remove('chilling');
        $('btnLabel').textContent = 'Submit Standup';
        if (!isRoaming) {
          $('tauntBubble').classList.remove('show');
        }
      }

      REQ_IDS.forEach(function (id) {
        if (val(id)) $(id).closest('.field').classList.remove('shake');
      });
    }

    /* ==================== FULL-VIEWPORT GALABIYA SPRINT PHYSICS ==================== */

    function spawnPageDust(x, y, width, height) {
      for (let i = 0; i < 2; i++) {
        const d = document.createElement('span');
        d.className = 'page-dust';
        d.style.left = (x + width / 2 + (i === 0 ? -16 : 12)) + 'px';
        d.style.top = (y + height - 16) + 'px';
        document.body.appendChild(d);
        setTimeout(function () { d.remove(); }, 480);
      }
    }

    function boltAcrossPage(isMobile, pointerX, pointerY) {
      if (isFormReady() || isSubmitting) return;
      const nowMs = Date.now();
      if (nowMs - lastDodgeTime < 420) return; // calm cooldown so he never twitches wildly
      lastDodgeTime = nowMs;

      const guy = $('galabiyaGuy');
      const slot = $('homeSlot');
      const taunt = $('tauntBubble');

      const rect = guy.getBoundingClientRect();

      // First escape: mount directly onto document.body at z-index 9000 so NOTHING can ever cover him!
      if (!isRoaming) {
        curX = Math.round(rect.left);
        curY = Math.round(rect.top);
        isRoaming = true;
        slot.classList.add('escaped');
        document.body.appendChild(guy);
        guy.classList.add('roaming');
        guy.style.transition = 'none';
        guy.style.transform = 'translate3d(' + curX + 'px, ' + curY + 'px, 0)';
        void guy.offsetWidth; // commit starting viewport position
        guy.style.transition = '';
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = rect.width || 275;
      const h = rect.height || 120;

      // Safe viewport bounds so head, taunt bubble, and legs NEVER clip off-screen!
      const minX = 16;
      const maxX = Math.max(minX, vw - w - 16);
      const minY = 66;
      const maxY = Math.max(minY, vh - h - 24);

      let nextX, nextY;

      if (isMobile) {
        // Mobile: shorter snappy hop so it stays fun & reachable on small screens
        const stepX = (curX > (minX + maxX) / 2 ? -1 : 1) * (50 + Math.random() * 65);
        const stepY = (Math.random() > 0.5 ? -1 : 1) * (45 + Math.random() * 55);
        nextX = Math.max(minX, Math.min(maxX, Math.round(curX + stepX)));
        nextY = Math.max(minY, Math.min(maxY, Math.round(curY + stepY)));
      } else {
        // Desktop: sprint freely ANYWHERE across the viewport away from cursor & active input!
        const activeRect = getActiveTypingRect();
        let bestX = minX;
        let bestY = minY;
        let bestScore = -99999;
        for (let tries = 0; tries < 10; tries++) {
          const candX = Math.round(minX + Math.random() * (maxX - minX));
          const candY = Math.round(minY + Math.random() * (maxY - minY));
          const dx = (candX + w / 2) - (pointerX || curX);
          const dy = (candY + h / 2) - (pointerY || curY);
          let score = Math.hypot(dx, dy);
          if (activeRect && rectsOverlap(candX, candY, w, h, activeRect, 20)) score -= 2000;
          if (score > bestScore) {
            bestScore = score;
            bestX = candX;
            bestY = candY;
          }
        }
        nextX = bestX;
        nextY = bestY;
      }

      stopCreeping();
      spawnPageDust(curX, curY, w, h);

      const goingLeft = nextX < curX;
      guy.classList.toggle('face-left', goingLeft);
      guy.classList.add('running');
      guy.style.transform = 'translate3d(' + nextX + 'px, ' + nextY + 'px, 0)';

      curX = nextX;
      curY = nextY;

      setBubbleText(taunt, DODGE_TAUNTS[dodgeCount % DODGE_TAUNTS.length]);
      taunt.classList.add('show');
      dodgeCount++;

      clearTimeout(runTimer);
      runTimer = setTimeout(function () {
        guy.classList.remove('running');
        if (isRoaming && !isFormReady() && !isSubmitting) {
          scheduleSlowCreepBack();
        }
      }, 870);
    }

    function nudgeMissingField() {
      for (let i = 0; i < REQ_IDS.length; i++) {
        const el = $(REQ_IDS[i]);
        if (!val(REQ_IDS[i])) {
          const box = el.closest('.field');
          box.classList.remove('shake');
          void box.offsetWidth;
          box.classList.add('shake');
          const focusTarget = el.type === 'hidden' ? box.querySelector('.cselect-btn') : el;
          if (focusTarget && !focusTarget.disabled) focusTarget.focus();
          break;
        }
      }
    }

    window.addEventListener('resize', function () {
      if (!isRoaming) return;
      const guy = $('galabiyaGuy');
      const rect = guy.getBoundingClientRect();
      curX = Math.max(16, Math.min(window.innerWidth - rect.width - 16, curX));
      curY = Math.max(66, Math.min(window.innerHeight - rect.height - 24, curY));
      guy.style.transform = 'translate3d(' + curX + 'px, ' + curY + 'px, 0)';
    });

    /* ==================== Purple & White Confetti ==================== */

    function popConfetti() {
      const overlay = $('successModal');
      const colors = ['#6d28d9', '#a78bfa', '#ffffff', '#22c55e', '#f59e0b'];
      for (let i = 0; i < 20; i++) {
        const p = document.createElement('span');
        p.className = 'confetti-piece';
        p.style.left = (5 + Math.random() * 90) + '%';
        p.style.background = colors[i % colors.length];
        p.style.animationDelay = (Math.random() * 0.35) + 's';
        p.style.borderRadius = i % 2 === 0 ? '2px' : '50%';
        overlay.appendChild(p);
        setTimeout(function () { p.remove(); }, 2300);
      }
    }

    /* ==================== Custom Tactile Dropdown Engine ==================== */

    function closeAllDropdowns(exceptId) {
      ['csTeam', 'csSprint', 'csStudent'].forEach(function (id) {
        if (id !== exceptId) $(id).classList.remove('open');
      });
    }

    document.addEventListener('click', function (e) {
      if (!e.target.closest('.cselect')) closeAllDropdowns();
    });

    function wireDropdownToggle(wrapId, btnId) {
      $(btnId).addEventListener('click', function () {
        const wrap = $(wrapId);
        if (wrap.classList.contains('disabled')) return;
        const willOpen = !wrap.classList.contains('open');
        closeAllDropdowns(wrapId);
        wrap.classList.toggle('open', willOpen);
      });
    }

    wireDropdownToggle('csTeam', 'csTeamBtn');
    wireDropdownToggle('csSprint', 'csSprintBtn');
    wireDropdownToggle('csStudent', 'csStudentBtn');

    function populateCustomMenu(menuId, items, activeVal, onPick) {
      const menu = $(menuId);
      menu.innerHTML = '';
      items.forEach(function (item) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cselect-opt' + (item.value === activeVal ? ' active' : '');
        btn.textContent = item.label;
        btn.addEventListener('click', function () {
          onPick(item);
          closeAllDropdowns();
        });
        menu.appendChild(btn);
      });
    }

    function selectTeam(teamName) {
      $('team').value = teamName;
      $('csTeamText').textContent = teamName || 'Select your team';
      $('csTeamBtn').classList.toggle('placeholder', !teamName);

      // Highlight active option (preserving exact ordered teamsList!)
      populateCustomMenu(
        'csTeamMenu',
        teamsList.map(function (t) { return { label: t, value: t }; }),
        teamName,
        function (picked) { selectTeam(picked.value); }
      );

      // Reset & enable Student dropdown
      $('student').value = '';
      $('studentEmail').value = '';
      const stuWrap = $('csStudent');
      const stuBtn = $('csStudentBtn');

      if (!teamName || !teamsMap[teamName]) {
        stuWrap.classList.add('disabled');
        stuBtn.disabled = true;
        $('csStudentText').textContent = 'Pick a team first';
        stuBtn.classList.add('placeholder');
        $('csStudentMenu').innerHTML = '';
        setMascot('Pick your team first so I know whose repo to check!', '');
        syncReadyState();
        return;
      }

      stuWrap.classList.remove('disabled');
      stuBtn.disabled = false;
      $('csStudentText').textContent = 'Who are you?';
      stuBtn.classList.add('placeholder');

      populateCustomMenu(
        'csStudentMenu',
        teamsMap[teamName].map(function (m) { return { label: m.name, value: m.name, email: m.email || '' }; }),
        '',
        function (picked) { selectStudent(picked); }
      );

      setMascot(teamName + ' entered the chat! Now pick your name.', '');
      syncReadyState();
    }

    function selectStudent(member) {
      $('student').value = member.value;
      $('studentEmail').value = member.email || '';
      $('csStudentText').textContent = member.label;
      $('csStudentBtn').classList.remove('placeholder');

      const team = val('team');
      if (team && teamsMap[team]) {
        populateCustomMenu(
          'csStudentMenu',
          teamsMap[team].map(function (m) { return { label: m.name, value: m.name, email: m.email || '' }; }),
          member.value,
          function (picked) { selectStudent(picked); }
        );
      }

      const first = member.label.split(' ')[0];
      setMascot('Ahlan ' + first + '! Be honest — what did you actually ship today?', '');
      syncReadyState();
    }

    function selectSprint(sprintLbl, maxSprint) {
      $('sprint').value = sprintLbl;
      $('csSprintText').textContent = sprintLbl;
      $('csSprintBtn').classList.remove('placeholder');
      const opts = [];
      for (let i = 1; i <= maxSprint; i++) {
        opts.push({ label: 'Sprint ' + i, value: 'Sprint ' + i });
      }
      populateCustomMenu('csSprintMenu', opts, sprintLbl, function (picked) {
        selectSprint(picked.value, maxSprint);
      });
      syncReadyState();
    }

    /* ==================== Bootstrap & Form Events ==================== */

    function initForm(data) {
      teamsMap = data.teamsMap || {};
      teamsList = (data.teams || Object.keys(teamsMap)).slice().sort(function (a, b) {
        return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
      });
      defaultSprint = data.defaultSprint || 'Sprint 1';

      $('appBadge').textContent = data.activeApp + ' App';
      $('dateBadge').textContent = data.todayDisplay;

      populateCustomMenu(
        'csTeamMenu',
        teamsList.map(function (t) { return { label: t, value: t }; }),
        '',
        function (picked) { selectTeam(picked.value); }
      );

      const maxSprint = data.maxSprintOption || 6;
      // Leave Sprint empty by default so students MUST choose it intentionally!
      $('sprint').value = '';
      $('csSprintText').textContent = 'Select sprint';
      $('csSprintBtn').classList.add('placeholder');
      const sprintOpts = [];
      for (let i = 1; i <= maxSprint; i++) {
        sprintOpts.push({ label: 'Sprint ' + i, value: 'Sprint ' + i });
      }
      populateCustomMenu('csSprintMenu', sprintOpts, '', function (picked) {
        selectSprint(picked.value, maxSprint);
      });

      $('loading').style.display = 'none';
      $('formWrapper').style.display = 'block';
      syncReadyState();
    }

    // When student focuses an input/textarea, if El-Hajj Submit is overlapping it, politely dodge to the side!
    ['task', 'progress', 'blockers', 'nextSteps'].forEach(function (id) {
      $(id).addEventListener('focus', function () {
        if (!isRoaming || isFormReady() || isSubmitting) return;
        const guy = $('galabiyaGuy');
        const gRect = guy.getBoundingClientRect();
        const iRect = this.getBoundingClientRect();
        if (rectsOverlap(gRect.left, gRect.top, gRect.width, gRect.height, iRect, 24)) {
          boltAcrossPage(window.innerWidth <= 540, iRect.left + iRect.width / 2, iRect.top + iRect.height / 2);
        }
      });
    });

    $('progress').addEventListener('blur', function () {
      const p = val('progress');
      if (!p) return;
      if (isLazyText(p) || p.length < 12) {
        setMascot('استنى بس.. "' + p + '"؟ اكتب تفاصيل حقيقية عشان كريم هيسأل في الميتنج!', 'warn');
      } else {
        setMascot('عاش يا هندسة! شغل بجد واضح أهو.', 'hype');
      }
    });

    $('blockers').addEventListener('blur', function () {
      const b = val('blockers');
      if (b && b.toLowerCase() !== 'none' && b.toLowerCase() !== 'no') {
        setMascot('Blocker flagged! We will get you unstuck.', 'warn');
      }
    });

    ['task', 'progress', 'nextSteps'].forEach(function (id) {
      $(id).addEventListener('input', syncReadyState);
      $(id).addEventListener('change', syncReadyState);
    });

    const submitBtn = $('submitBtn');

    // Desktop hover: bolt freely anywhere across the page!
    submitBtn.addEventListener('mouseenter', function (e) {
      if (!isFormReady()) boltAcrossPage(false, e.clientX, e.clientY);
    });

    // Mobile tap: snappy hop + highlight missing field!
    submitBtn.addEventListener('touchstart', function (e) {
      if (!isFormReady()) {
        e.preventDefault();
        const t = e.touches && e.touches[0];
        boltAcrossPage(true, t ? t.clientX : 0, t ? t.clientY : 0);
        nudgeMissingField();
      }
    }, { passive: false });

    $('standupForm').addEventListener('submit', function (e) {
      e.preventDefault();
      if (isSubmitting) return;

      if (!isFormReady()) {
        boltAcrossPage(window.innerWidth <= 540, 0, 0);
        nudgeMissingField();
        return;
      }

      $('errBanner').classList.remove('show');

      isSubmitting = true;
      submitBtn.disabled = true;
      $('btnLabel').textContent = 'Sending...';
      setMascot('Writing your update & marking Attendance...', '');

      const payload = {
        team: val('team'),
        sprint: val('sprint'),
        student: val('student'),
        email: val('studentEmail'),
        task: val('task'),
        progress: val('progress'),
        blockers: val('blockers'),
        nextSteps: val('nextSteps'),
      };

      postStandup(payload)
        .then(function (res) {
          $('recStudent').textContent = payload.student;
          $('recTeamSprint').textContent = payload.team + ' • ' + payload.sprint;
          $('recTime').textContent = res.time || 'Just now';
          $('modalMsg').textContent = res.message || 'Your update is saved and attendance is marked.';
          $('successModal').classList.add('open');
          document.body.style.overflow = 'hidden';
          popConfetti();
        })
        .catch(function (err) {
          isSubmitting = false;
          submitBtn.disabled = false;
          $('btnLabel').textContent = 'Send Standup';
          $('errBanner').textContent = (err && err.message) || 'Could not save standup. Please try again.';
          $('errBanner').classList.add('show');
          setMascot('Something hiccupped! Hit Send again.', 'warn');
        });
    });

    $('refreshBtn').addEventListener('click', function () {
      window.location.reload();
    });

    fetchBootstrap()
      .then(initForm)
      .catch(function (err) {
        $('loading').textContent = 'Could not load standup form: ' + ((err && err.message) || err);
      });
  })();
