const API_URL = 'https://script.google.com/macros/s/AKfycbz3N_6z63esc_s0NKTa9w2MJ_aQk3B4AudMpRIZAoGxovN4N-IiyPoPu2bnmbMjexOG/exec';

async function fetchBootstrap() {
  if (window.__MOCK_BOOTSTRAP__) {
    return window.__MOCK_BOOTSTRAP__();
  }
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
  if (window.__MOCK_SUBMIT__) {
    return window.__MOCK_SUBMIT__(payload);
  }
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
    let isReturningHome = false;
    let boxOffsetX = 0;
    let boxOffsetY = 0;
    let dodgeCount = 0;
    let lastDodgeTime = 0;
    let curX = 0;
    let curY = 0;
    let mouseX = 0;
    let mouseY = 0;
    let runTimer = null;
    let creepTimer = null;
    let activeAnim = null;
    let moveFinishTimer = null;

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

    const FIELD_TAUNTS = {
      team: 'اختار الـ Team الأول يا هندسة! 🏃‍♂️',
      sprint: 'نسيت تحدد رقم الـ Sprint فوق.. كريم بيراجع!',
      student: 'اختار اسمك الأول.. هنسجل حضور لمين؟ 😂',
      task: 'اكتب اسم الـ Task بتاعة Jira الأول ونتفاهم!',
      progress: 'الجلابية اتقطعت.. اكتب الـ Progress أنجزت إيه!',
      nextSteps: 'هانت! فاضل خانة التوابع (Next Step) والشاي ينزل ☕',
    };

    const CREEP_LINES = [
      'واقفلك بره الفورم أهو.. كمّل الخانات! 👀',
      'أنا متمشّي جنبك من بره عشان مضايقكش في الكتابة',
      'متعملش نفسك مش شايفني 👀',
      'الشاي بيبرد.. اكتب الـ Task وخلّصنا ☕',
      'بتمشّى يمين وشمال الفورم لحد ما تخلص 👀',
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

      // Proximity dodge zone on Desktop/Laptop (non-touch pointers)
      if (e.pointerType !== 'touch' && !isFormReady() && !isSubmitting && !isReturningHome) {
        const guyEl = $('galabiyaGuy');
        const btn = $('submitBtn');
        if (btn && (!guyEl || !guyEl.classList.contains('tunneling'))) {
          const b = btn.getBoundingClientRect();
          const pad = isRoaming ? 64 : 24;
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

    function getFirstMissingId() {
      for (let i = 0; i < REQ_IDS.length; i++) {
        if (!val(REQ_IDS[i])) return REQ_IDS[i];
      }
      return null;
    }

    function isFormReady() {
      return getFirstMissingId() === null;
    }

    function pickTauntLine() {
      const missing = getFirstMissingId();
      if (missing && FIELD_TAUNTS[missing] && dodgeCount % 2 === 0) {
        return FIELD_TAUNTS[missing];
      }
      return DODGE_TAUNTS[dodgeCount % DODGE_TAUNTS.length];
    }

    /* ==================== Laptop Side-Wings vs Mobile Box Geometry ==================== */

    // Returns Left & Right wings strictly OUTSIDE the vertical .sheet form rectangle,
    // or null on mobile / narrow screens (where El-Hajj stays inside #homeSlot!).
    function getSideZones(guyW, guyH) {
      if (document.body.classList.contains('preview-mobile')) return null;
      const sheetEl = document.querySelector('.sheet');
      if (!sheetEl) return null;
      const sRect = sheetEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const outerPad = 14;
      const cardGap = 28;
      const minY = 68;
      const maxY = Math.max(minY, vh - guyH - 22);

      const leftMinX = outerPad;
      const leftMaxX = Math.floor(sRect.left - cardGap - guyW);

      const rightMinX = Math.ceil(sRect.right + cardGap);
      const rightMaxX = Math.floor(vw - outerPad - guyW);

      if (leftMaxX < leftMinX || rightMaxX < rightMinX) {
        return null;
      }

      return {
        sheetRect: sRect,
        minY: minY,
        maxY: maxY,
        left: { side: 'left', minX: leftMinX, maxX: leftMaxX },
        right: { side: 'right', minX: rightMinX, maxX: rightMaxX },
      };
    }

    function captureLiveGuyPos(guy) {
      if (!isRoaming || !guy) return;
      const r = guy.getBoundingClientRect();
      curX = Math.round(r.left);
      curY = Math.round(r.top);
    }

    function cancelGuyMotion(guy) {
      clearTimeout(moveFinishTimer);
      if (activeAnim) {
        if (guy && isRoaming) captureLiveGuyPos(guy);
        try { activeAnim.cancel(); } catch (_) {}
        activeAnim = null;
        if (guy && isRoaming) {
          guy.style.transform = 'translate3d(' + curX + 'px, ' + curY + 'px, 0)';
        }
      }
      if (guy) guy.classList.remove('tunneling');
    }

    function animateGuyPath(guy, points, durationMs, easing, tunnelBehindSheet, onDone) {
      cancelGuyMotion(guy);
      const last = points[points.length - 1];
      curX = Math.round(last.x);
      curY = Math.round(last.y);

      if (tunnelBehindSheet) {
        guy.classList.add('tunneling');
      }

      if (guy.animate && points.length >= 2) {
        const keyframes = points.map(function (pt) {
          return { transform: 'translate3d(' + Math.round(pt.x) + 'px, ' + Math.round(pt.y) + 'px, 0)' };
        });
        guy.style.transform = keyframes[keyframes.length - 1].transform;
        const anim = guy.animate(keyframes, {
          duration: durationMs,
          easing: easing || 'cubic-bezier(0.25, 0.85, 0.35, 1)',
          fill: 'none',
        });
        activeAnim = anim;
        anim.onfinish = function () {
          if (activeAnim === anim) activeAnim = null;
          guy.classList.remove('tunneling');
          guy.style.transform = 'translate3d(' + Math.round(last.x) + 'px, ' + Math.round(last.y) + 'px, 0)';
          if (onDone) onDone();
        };
      } else {
        guy.style.transform = 'translate3d(' + curX + 'px, ' + curY + 'px, 0)';
        moveFinishTimer = setTimeout(function () {
          guy.classList.remove('tunneling');
          if (onDone) onDone();
        }, durationMs);
      }
    }

    function stopCreeping() {
      clearTimeout(creepTimer);
      const guy = $('galabiyaGuy');
      if (guy) guy.classList.remove('creeping');
    }

    // Slow tiptoe walk strictly inside his current Left or Right Wing (NEVER enters .sheet!)
    function scheduleSlowCreepBack() {
      clearTimeout(creepTimer);

      creepTimer = setTimeout(function () {
        if (!isRoaming || isReturningHome || isFormReady() || isSubmitting) return;
        const guy = $('galabiyaGuy');
        const taunt = $('tauntBubble');
        captureLiveGuyPos(guy);
        const rect = guy.getBoundingClientRect();
        const w = rect.width || 260;
        const h = rect.height || 135;

        const zones = getSideZones(w, h);
        if (!zones) return;

        const sheetCenterX = (zones.sheetRect.left + zones.sheetRect.right) / 2;
        const inLeft = (curX + w / 2) < sheetCenterX;
        const wing = inLeft ? zones.left : zones.right;

        // Creep toward the outer edge of the form (peeking from outside!) at the user's cursor Y level
        let desiredX = inLeft ? wing.maxX : wing.minX;
        let desiredY = Math.max(zones.minY, Math.min(zones.maxY, Math.round(mouseY - h / 2)));

        // If user's cursor is also out in this same wing, stop 135px short so we don't walk onto the cursor
        const cursorToTarget = Math.hypot((desiredX + w / 2) - mouseX, (desiredY + h / 2) - mouseY);
        if (cursorToTarget < 145) {
          desiredY = mouseY > (zones.minY + zones.maxY) / 2
            ? Math.max(zones.minY, Math.round(mouseY - h - 130))
            : Math.min(zones.maxY, Math.round(mouseY + 130));
        }

        desiredX = Math.max(wing.minX, Math.min(wing.maxX, desiredX));
        desiredY = Math.max(zones.minY, Math.min(zones.maxY, desiredY));

        const dx = desiredX - curX;
        const dy = desiredY - curY;
        const dist = Math.hypot(dx, dy);

        if (dist > 36) {
          const step = Math.min(dist, 120);
          const ratio = step / dist;
          const nextX = Math.max(wing.minX, Math.min(wing.maxX, Math.round(curX + dx * ratio)));
          const nextY = Math.max(zones.minY, Math.min(zones.maxY, Math.round(curY + dy * ratio)));
          const startX = curX;
          const startY = curY;

          if (Math.abs(nextX - startX) > 8) {
            guy.classList.toggle('face-left', nextX < startX);
          } else {
            guy.classList.toggle('face-left', !inLeft);
          }
          guy.classList.remove('running');
          guy.classList.add('creeping');

          setBubbleText(taunt, CREEP_LINES[dodgeCount % CREEP_LINES.length]);
          taunt.classList.add('show');

          animateGuyPath(
            guy,
            [{ x: startX, y: startY }, { x: nextX, y: nextY }],
            4500,
            'linear',
            false,
            function () {
              guy.classList.remove('creeping');
              if (isRoaming && !isFormReady() && !isSubmitting) {
                scheduleSlowCreepBack();
              }
            }
          );
        } else {
          scheduleSlowCreepBack();
        }
      }, 2400);
    }

    function dockInsideHomeSlot(chillWithTea) {
      const guy = $('galabiyaGuy');
      const slot = $('homeSlot');
      const taunt = $('tauntBubble');

      cancelGuyMotion(guy);
      stopCreeping();
      clearTimeout(runTimer);
      isRoaming = false;
      isReturningHome = false;
      boxOffsetX = 0;
      boxOffsetY = 0;

      if (guy.parentElement !== slot) {
        slot.appendChild(guy);
      }
      guy.classList.remove('roaming', 'tunneling', 'box-dodging', 'running', 'creeping', 'face-left');
      guy.style.transform = '';
      slot.classList.remove('escaped', 'box-stage');

      if (chillWithTea) {
        slot.classList.add('ready');
        guy.classList.add('chilling');
        $('btnLabel').textContent = 'Send Standup';
        setBubbleText(taunt, 'الله عليك يا بطل.. خدلك بق شاي وابعت! ☕');
        taunt.classList.add('show');
      } else {
        slot.classList.remove('ready');
        guy.classList.remove('chilling');
        $('btnLabel').textContent = 'Submit Standup';
        taunt.classList.remove('show');
      }
    }

    function returnHomeAndChill() {
      stopCreeping();
      clearTimeout(runTimer);
      const guy = $('galabiyaGuy');
      const slot = $('homeSlot');

      if (isRoaming) {
        if (isReturningHome) return;
        isReturningHome = true;
        captureLiveGuyPos(guy);

        const slotRect = slot.getBoundingClientRect();
        const guyRect = guy.getBoundingClientRect();
        const targetX = Math.round(slotRect.left + (slotRect.width - guyRect.width) / 2);
        const targetY = Math.round(slotRect.top + 26);
        const startX = curX;
        const startY = curY;

        guy.classList.toggle('face-left', targetX < startX);
        guy.classList.remove('creeping');
        guy.classList.add('running');

        // Run down his current wing first, then step sideways into #homeSlot (zero crossing over form inputs!)
        animateGuyPath(
          guy,
          [
            { x: startX, y: startY },
            { x: startX, y: targetY },
            { x: targetX, y: targetY },
          ],
          780,
          'cubic-bezier(0.25, 0.85, 0.35, 1)',
          false,
          function () {
            if (!isFormReady()) {
              isReturningHome = false;
              guy.classList.remove('running');
              boltAcrossPage(false, mouseX, mouseY);
              return;
            }
            dockInsideHomeSlot(true);
          }
        );
      } else {
        dockInsideHomeSlot(true);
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
        if (isReturningHome) {
          isReturningHome = false;
          boltAcrossPage(false, mouseX, mouseY);
        }
        slot.classList.remove('ready');
        guy.classList.remove('chilling');
        $('btnLabel').textContent = 'Submit Standup';
        if (!isRoaming && boxOffsetX === 0 && boxOffsetY === 0) {
          $('tauntBubble').classList.remove('show');
        }
      }

      REQ_IDS.forEach(function (id) {
        if (val(id)) $(id).closest('.field').classList.remove('shake');
      });
    }

    /* ==================== DUAL-MODE GALABIYA SPRINT PHYSICS ==================== */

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

    function spawnBoxDust(slot, guyW, guyH) {
      const d = document.createElement('span');
      d.className = 'box-dust';
      d.style.left = Math.round(slot.clientWidth / 2 + boxOffsetX - 8) + 'px';
      d.style.top = Math.round(slot.clientHeight / 2 + boxOffsetY + guyH / 2 - 14) + 'px';
      slot.appendChild(d);
      setTimeout(function () { d.remove(); }, 480);
    }

    // Mobile & narrow screens: El-Hajj stays strictly INSIDE #homeSlot (never jumps onto inputs!)
    function dodgeInsideHomeBox(pointerX) {
      const guy = $('galabiyaGuy');
      const slot = $('homeSlot');
      const taunt = $('tauntBubble');

      slot.classList.add('box-stage');
      guy.classList.add('box-dodging');

      const guyW = guy.offsetWidth || 200;
      const guyH = guy.offsetHeight || 118;
      const halfW = Math.max(0, Math.floor((slot.clientWidth - guyW) / 2) - 8);
      const halfH = 13;

      const sRect = slot.getBoundingClientRect();
      const centerSlotX = sRect.left + sRect.width / 2;
      const pRelX = typeof pointerX === 'number' && pointerX > 0 ? (pointerX - centerSlotX) : boxOffsetX;

      let nextX = 0;
      if (halfW > 8) {
        const cands = [-halfW, -Math.round(halfW * 0.82), Math.round(halfW * 0.82), halfW];
        const minStep = Math.min(38, halfW * 0.75);
        let pool = cands.filter(function (x) { return Math.abs(x - boxOffsetX) >= minStep; });
        if (!pool.length) pool = cands;
        pool.sort(function (a, b) { return Math.abs(b - pRelX) - Math.abs(a - pRelX); });
        nextX = pool[0];
      }
      const nextY = Math.round((Math.random() * 2 - 1) * halfH);

      spawnBoxDust(slot, guyW, guyH);

      guy.classList.toggle('face-left', nextX < boxOffsetX);
      guy.classList.add('running');
      boxOffsetX = nextX;
      boxOffsetY = nextY;
      guy.style.transform = 'translate3d(' + boxOffsetX + 'px, ' + boxOffsetY + 'px, 0)';

      setBubbleText(taunt, pickTauntLine());
      taunt.classList.add('show');
      dodgeCount++;

      clearTimeout(runTimer);
      runTimer = setTimeout(function () {
        guy.classList.remove('running');
      }, 520);
    }

    // Laptop & wide screens: El-Hajj roams across the Left & Right Wings outside .sheet (NEVER enters .sheet!)
    function boltAcrossPage(isTouch, pointerX, pointerY) {
      if (isFormReady() || isSubmitting) return;
      const nowMs = Date.now();
      if (nowMs - lastDodgeTime < 380) return;
      lastDodgeTime = nowMs;

      const guy = $('galabiyaGuy');
      const slot = $('homeSlot');
      const taunt = $('tauntBubble');

      if (isRoaming) {
        captureLiveGuyPos(guy);
      }
      const rect = guy.getBoundingClientRect();
      const w = rect.width || 258;
      const h = rect.height || 130;

      const zones = isTouch ? null : getSideZones(w, h);

      // Mobile / Phone / Narrow Screen -> Stay safely inside #homeSlot!
      if (!zones) {
        if (isRoaming) {
          dockInsideHomeSlot(false);
        }
        dodgeInsideHomeBox(pointerX);
        return;
      }

      // Laptop Mode -> Roam freely in Left Wing & Right Wing outside the vertical .sheet form!
      stopCreeping();
      isReturningHome = false;

      const wasFirstEscape = !isRoaming;
      if (wasFirstEscape) {
        slot.classList.remove('box-stage');
        guy.classList.remove('box-dodging');
        curX = Math.round(rect.left);
        curY = Math.round(rect.top);
        isRoaming = true;
        slot.classList.add('escaped');
        document.body.appendChild(guy);
        guy.classList.add('roaming');
        guy.style.transform = 'translate3d(' + curX + 'px, ' + curY + 'px, 0)';
        void guy.offsetWidth;
      }

      const startX = curX;
      const startY = curY;
      const sheetMidX = (zones.sheetRect.left + zones.sheetRect.right) / 2;
      const startSide = (startX + w / 2) < sheetMidX ? 'left' : 'right';

      // Build candidate spots strictly inside Left Wing and Right Wing (0% overlap with .sheet!)
      const candidates = [];
      [zones.left, zones.right].forEach(function (wing) {
        for (let i = 0; i < 8; i++) {
          const cx = Math.round(wing.minX + Math.random() * (wing.maxX - wing.minX));
          const cy = Math.round(zones.minY + Math.random() * (zones.maxY - zones.minY));
          candidates.push({ x: cx, y: cy, side: wing.side });
        }
      });

      const px = pointerX || (startX + w / 2);
      const py = pointerY || (startY + h / 2);

      let best = candidates[0];
      let bestScore = -999999;
      candidates.forEach(function (c) {
        const moveDist = Math.hypot(c.x - startX, c.y - startY);
        const pointerDist = Math.hypot((c.x + w / 2) - px, (c.y + h / 2) - py);
        let score = pointerDist;
        if (!wasFirstEscape && moveDist < 150) score -= 900;
        if (pointerDist < 190) score -= 1200;
        if (score > bestScore) {
          bestScore = score;
          best = c;
        }
      });

      const nextX = best.x;
      const nextY = best.y;

      // Construct path that NEVER cuts over the form inputs!
      let waypoints;
      let duration = 760;
      let tunnelBehind = false;

      if (wasFirstEscape) {
        // Exit sideways out of #homeSlot first (below all inputs!), then run up the chosen wing!
        const exitY = Math.max(zones.minY, Math.min(zones.maxY, startY));
        waypoints = [
          { x: startX, y: startY },
          { x: nextX, y: exitY },
          { x: nextX, y: nextY },
        ];
        duration = 820;
      } else if (best.side === startSide) {
        // Same wing (Left->Left or Right->Right): 100% outside .sheet!
        waypoints = [
          { x: startX, y: startY },
          { x: nextX, y: nextY },
        ];
        duration = 720;
      } else {
        // Switching wings (Left <-> Right): never pass OVER the white .sheet card!
        // Either loop cleanly below .sheet (if room) or duck BEHIND .sheet (z-index: 1)!
        const belowSheetY = Math.ceil(zones.sheetRect.bottom + 54);
        if (belowSheetY <= zones.maxY) {
          waypoints = [
            { x: startX, y: startY },
            { x: startX, y: belowSheetY },
            { x: nextX, y: belowSheetY },
            { x: nextX, y: nextY },
          ];
          duration = 920;
        } else {
          // Duck cleanly behind the white .sheet form card (z-index: 1 < .sheet z-index: 2)!
          waypoints = [
            { x: startX, y: startY },
            { x: nextX, y: nextY },
          ];
          duration = 760;
          tunnelBehind = true;
        }
      }

      spawnPageDust(startX, startY, w, h);

      if (Math.abs(nextX - startX) > 10) {
        guy.classList.toggle('face-left', nextX < startX);
      } else {
        guy.classList.toggle('face-left', best.side === 'right');
      }
      guy.classList.add('running');

      setBubbleText(taunt, pickTauntLine());
      taunt.classList.add('show');
      dodgeCount++;

      clearTimeout(runTimer);
      animateGuyPath(
        guy,
        waypoints,
        duration,
        'cubic-bezier(0.25, 0.85, 0.35, 1)',
        tunnelBehind,
        function () {
          guy.classList.remove('running');
          if (isRoaming && !isFormReady() && !isSubmitting) {
            scheduleSlowCreepBack();
          }
        }
      );
    }

    function nudgeMissingField(isTouch) {
      for (let i = 0; i < REQ_IDS.length; i++) {
        const el = $(REQ_IDS[i]);
        if (!val(REQ_IDS[i])) {
          const box = el.closest('.field');
          box.classList.remove('shake');
          void box.offsetWidth;
          box.classList.add('shake');
          if (!isTouch) {
            const focusTarget = el.type === 'hidden' ? box.querySelector('.cselect-btn') : el;
            if (focusTarget && !focusTarget.disabled) focusTarget.focus({ preventScroll: true });
          }
          break;
        }
      }
    }

    window.addEventListener('resize', function () {
      const guy = $('galabiyaGuy');
      if (!guy) return;

      if (isRoaming) {
        captureLiveGuyPos(guy);
        const rect = guy.getBoundingClientRect();
        const zones = getSideZones(rect.width || 258, rect.height || 130);
        if (!zones) {
          // Window became narrow / switched to Mobile preview -> dock inside #homeSlot!
          dockInsideHomeSlot(isFormReady());
          return;
        }
        cancelGuyMotion(guy);
        const sheetMidX = (zones.sheetRect.left + zones.sheetRect.right) / 2;
        const wing = (curX + rect.width / 2) < sheetMidX ? zones.left : zones.right;
        curX = Math.max(wing.minX, Math.min(wing.maxX, curX));
        curY = Math.max(zones.minY, Math.min(zones.maxY, curY));
        guy.style.transform = 'translate3d(' + curX + 'px, ' + curY + 'px, 0)';
      } else if (boxOffsetX !== 0 || boxOffsetY !== 0) {
        const slot = $('homeSlot');
        const halfW = Math.max(0, Math.floor((slot.clientWidth - guy.offsetWidth) / 2) - 8);
        boxOffsetX = Math.max(-halfW, Math.min(halfW, boxOffsetX));
        guy.style.transform = 'translate3d(' + boxOffsetX + 'px, ' + boxOffsetY + 'px, 0)';
      }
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

    // Desktop hover: bolt outside the form box into Left/Right Wings!
    submitBtn.addEventListener('mouseenter', function (e) {
      if (!isFormReady()) boltAcrossPage(false, e.clientX, e.clientY);
    });

    // Mobile tap: snappy dodge inside #homeSlot box + highlight missing field!
    submitBtn.addEventListener('touchstart', function (e) {
      if (!isFormReady()) {
        e.preventDefault();
        const t = e.touches && e.touches[0];
        boltAcrossPage(true, t ? t.clientX : 0, t ? t.clientY : 0);
        nudgeMissingField(true);
      }
    }, { passive: false });

    $('standupForm').addEventListener('submit', function (e) {
      e.preventDefault();
      if (isSubmitting) return;

      if (!isFormReady()) {
        const isSmall = window.innerWidth <= 560 || document.body.classList.contains('preview-mobile');
        boltAcrossPage(isSmall, mouseX, mouseY);
        nudgeMissingField(isSmall);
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
