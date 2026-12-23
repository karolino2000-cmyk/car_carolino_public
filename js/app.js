(function () {
  'use strict';
  var settings = window.ACG_SETTINGS || { messengers: {} };
  var $$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };

  function track(goal) {
    var params = { page: location.pathname };
    if (typeof window.gtag === 'function') window.gtag('event', goal, params);
    if (typeof window.ym === 'function') window.ym(109160425, 'reachGoal', goal, params);
  }

  /* Мессенджеры из settings.js */
  var MESSENGERS = {
    viber: { title: 'Viber', url: function (v) { return 'viber://chat?number=' + encodeURIComponent(v); } },
    telegram: { title: 'Telegram', url: function (v) { return 'https://t.me/' + v.replace('@', ''); } },
    whatsapp: { title: 'WhatsApp', url: function (v) { return 'https://wa.me/' + v.replace(/\D/g, ''); } }
  };
  var active = Object.keys(MESSENGERS).filter(function (key) { return settings.messengers[key]; });
  $$('[data-messengers]').forEach(function (box) {
    var limit = Number(box.dataset.messengers) || active.length;
    active.slice(0, limit).forEach(function (key) {
      var link = document.createElement('a');
      link.href = MESSENGERS[key].url(settings.messengers[key]);
      link.textContent = MESSENGERS[key].title;
      link.className = box.dataset.class || '';
      link.dataset.goal = 'messenger_click';
      if (box.dataset.place === 'before') box.parentNode.insertBefore(link, box); else box.appendChild(link);
    });
    box.hidden = !active.length || box.dataset.place === 'before';
  });

  /* Меню */
  var menuButton = document.querySelector('.top__menu');
  var menu = document.querySelector('.top__nav');
  var topBar = document.querySelector('.top');
  var menuScroll = 0;
  function toggleMenu(open) {
    var opened = menu.classList.contains('is-open');
    if (open === opened) return;
    if (open) menuScroll = window.scrollY;
    menu.classList.toggle('is-open', open);
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Закрыть меню' : 'Меню');
    if (topBar) topBar.classList.toggle('is-open', open);
    document.documentElement.classList.toggle('is-menu', open);
    document.body.classList.toggle('is-menu', open);
    document.body.style.top = open ? '-' + menuScroll + 'px' : '';
    if (!open) window.scrollTo(0, menuScroll);
  }
  menuButton.addEventListener('click', function () { toggleMenu(!menu.classList.contains('is-open')); });
  menu.addEventListener('click', function (event) { if (event.target.closest('a')) toggleMenu(false); });
  document.addEventListener('keydown', function (event) { if (event.key === 'Escape') { toggleMenu(false); toggleSub(false); } });
  window.addEventListener('resize', function () { if (window.innerWidth > 1100) toggleMenu(false); });

  /* Выпадающий список услуг: клик открывает, клик мимо или Escape закрывает */
  var sub = document.querySelector('.sub');
  var subButton = sub && sub.querySelector('.sub__btn');
  function toggleSub(open) {
    if (!sub) return;
    sub.classList.toggle('is-open', open);
    subButton.setAttribute('aria-expanded', String(open));
  }
  if (sub) {
    subButton.addEventListener('click', function () { toggleSub(!sub.classList.contains('is-open')); });
    document.addEventListener('click', function (event) { if (!sub.contains(event.target)) toggleSub(false); });
  }

  /* Вкладки и схема автомобиля. Без скрипта видны все панели. */
  $$('[data-tabs]').forEach(function (box) {
    var tabs = $$('[data-tab]', box);
    function show(key, focus) {
      tabs.forEach(function (tab) {
        var on = tab.dataset.tab === key;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
        if (on && focus) tab.focus();
      });
      $$('.zone', box).forEach(function (zone) { zone.classList.toggle('is-on', zone.dataset.zone === key); });
    }
    box.addEventListener('click', function (event) {
      var target = event.target.closest('[data-tab],[data-zone]');
      if (!target) return;
      show(target.dataset.tab || target.dataset.zone);
      if (target.closest('.damage')) track('damage_select');
    });
    box.addEventListener('keydown', function (event) {
      var step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      var index = tabs.indexOf(event.target);
      if (!step || index < 0) return;
      event.preventDefault();
      show(tabs[(index + step + tabs.length) % tabs.length].dataset.tab, true);
    });
    show(tabs[0].dataset.tab);
  });

  $$('.seo-table table').forEach(function (table) {
    var heads = Array.prototype.map.call(table.querySelectorAll('tr:first-child th, tr:first-child td'), function (cell) {
      return cell.textContent.trim();
    });
    table.dataset.cols = String(heads.length);
    Array.prototype.forEach.call(table.querySelectorAll('tr'), function (row, index) {
      if (!index) return;
      Array.prototype.forEach.call(row.children, function (cell, cellIndex) {
        cell.dataset.label = heads[cellIndex] || '';
      });
    });
  });

  /* FAQ: открыт только один вопрос, повторный клик закрывает его */
  var faqReduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function setFaq(item, open) {
    var body = item.querySelector('.faq__body');
    item.classList.remove('is-closing');
    if (open) {
      item.open = true;
      if (!faqReduce && body) {
        body.style.gridTemplateRows = '0fr';
        requestAnimationFrame(function () { body.style.gridTemplateRows = '1fr'; });
      }
      return;
    }
    if (!item.open) return;
    if (faqReduce || !body) { item.open = false; return; }
    item.classList.add('is-closing');
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      item.open = false;
      item.classList.remove('is-closing');
      body.style.gridTemplateRows = '';
    }
    body.addEventListener('transitionend', finish, { once: true });
    setTimeout(finish, 360);
  }
  $$('.faq details').forEach(function (item) {
    var summary = item.querySelector('summary');
    if (!summary) return;
    summary.addEventListener('click', function (event) {
      event.preventDefault();
      if (item.classList.contains('is-closing')) return;
      if (item.open) { setFaq(item, false); return; }
      $$('.faq details').forEach(function (other) { if (other !== item) setFaq(other, false); });
      setFaq(item, true);
    });
  });

  /* Кнопки, которые переносят выбор в форму заявки */
  document.addEventListener('click', function (event) {
    var link = event.target.closest('[data-fill],[data-insurance]');
    var form = document.querySelector('#repair-estimate form');
    if (!link || !form) return;
    if (link.dataset.insurance) form.elements.insurance.value = link.dataset.insurance;
    if (link.dataset.fill && (!form.elements.message.value || form.dataset.filled === form.elements.message.value)) {
      form.elements.message.value = link.dataset.fill;
      form.dataset.filled = link.dataset.fill;
    }
  });

  /* Сравнение «до и после» */
  $$('.compare').forEach(function (box) {
    var range = box.querySelector('.compare__range');
    var used = false;
    function mark() {
      if (!used) { used = true; track('compare_use'); }
    }
    function setFromX(clientX) {
      var rect = box.getBoundingClientRect();
      if (!rect.width) return;
      var value = Math.round(Math.max(0, Math.min(100, (clientX - rect.left) / rect.width * 100)));
      range.value = String(value);
      box.style.setProperty('--p', range.value);
      mark();
    }
    range.addEventListener('input', function () {
      box.style.setProperty('--p', range.value);
      mark();
    });
    var dragging = false;
    function stopDrag() { dragging = false; }
    box.addEventListener('pointerdown', function (event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      dragging = true;
      try { box.setPointerCapture(event.pointerId); } catch (err) {}
      setFromX(event.clientX);
    });
    box.addEventListener('pointermove', function (event) {
      if (!dragging && !box.hasPointerCapture(event.pointerId)) return;
      setFromX(event.clientX);
    });
    box.addEventListener('pointerup', stopDrag);
    box.addEventListener('pointercancel', stopDrag);
  });

  document.addEventListener('focusin', function (event) {
    if (!matchMedia('(max-width:820px)').matches) return;
    var field = event.target;
    if (!field.matches('input, textarea, select')) return;
    setTimeout(function () {
      field.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 280);
  });
  var intro = document.querySelector('[data-intro]');
  if (intro && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    var start = null;
    var touched = false;
    intro.addEventListener('pointerdown', function () { touched = true; });
    requestAnimationFrame(function step(time) {
      if (touched) return;
      start = start || time;
      var t = Math.min((time - start) / 1500, 1);
      intro.style.setProperty('--p', 92 - 42 * (1 - Math.pow(1 - t, 3)));
      if (t < 1) requestAnimationFrame(step);
    });
  }


  var openStatus = document.querySelector('[data-open-status]');
  if (openStatus) {
    var updateOpenStatus = function () {
      var parts = {};
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Minsk',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      }).formatToParts(new Date()).forEach(function (part) { parts[part.type] = part.value; });
      var day = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[parts.weekday];
      var mins = Number(parts.hour) * 60 + Number(parts.minute);
      var open = (day >= 1 && day <= 5 && mins >= 540 && mins < 1140) || (day === 6 && mins >= 540 && mins < 840);
      openStatus.hidden = false;
      openStatus.textContent = open ? 'Сейчас открыто' : 'Сейчас закрыто';
      openStatus.classList.toggle('is-open', open);
      openStatus.classList.toggle('is-closed', !open);
    };
    updateOpenStatus();
    setInterval(updateOpenStatus, 60000);
  }

  document.addEventListener('click', function (event) {
    var link = event.target.closest('a[href]');
    if (!link) return;
    if (link.getAttribute('href') === 'tel:+375336225222') track('phone_click');
    else if (link.protocol === 'mailto:') track('email_click');
    else if (link.dataset.goal) track(link.dataset.goal);
  });

  window.ACG_TRACK = track;
})();
