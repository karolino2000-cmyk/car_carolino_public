/*
  Слайдер отзывов. Карточки уже есть в HTML (для поисковиков), скрипт добавляет
  стрелки, точки и кнопку «Читать полностью» для длинных текстов.
*/
(function () {
  'use strict';
  document.querySelectorAll('[data-slider]').forEach(function (slider) {
    var viewport = slider.querySelector('.rev__viewport');
    var cards = Array.prototype.slice.call(slider.querySelectorAll('.rev__card'));
    var dots = slider.querySelector('.rev__dots');
    var arrows = slider.querySelectorAll('.rev__arrow');
    if (!cards.length) return;

    function step() { return cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : viewport.clientWidth; }
    function perView() { return Math.max(1, Math.round(viewport.clientWidth / step())); }
    function pages() { return Math.max(1, cards.length - perView() + 1); }
    function current() { return Math.min(pages() - 1, Math.round(viewport.scrollLeft / step())); }
    function go(index) { viewport.scrollTo({ left: Math.max(0, Math.min(pages() - 1, index)) * step() }); }

    function drawDots() {
      dots.textContent = '';
      for (var i = 0; i < pages(); i++) {
        var dot = document.createElement('button');
        dot.type = 'button';
        dot.setAttribute('aria-label', 'Отзыв ' + (i + 1));
        dot.addEventListener('click', go.bind(null, i));
        dots.appendChild(dot);
      }
      update();
    }

    function update() {
      var index = current();
      Array.prototype.forEach.call(dots.children, function (dot, i) { dot.setAttribute('aria-current', String(i === index)); });
      arrows[0].disabled = index === 0;
      arrows[1].disabled = index >= pages() - 1;
      slider.querySelector('.rev__nav').hidden = pages() < 2;
    }

    // «Читать полностью» только там, где текст обрезан.
    function markLong() {
      cards.forEach(function (card) {
        var text = card.querySelector('.rev__text');
        var more = card.querySelector('.rev__more');
        if (card.classList.contains('is-open')) return;
        more.hidden = text.scrollHeight <= text.clientHeight + 2;
      });
    }

    cards.forEach(function (card) {
      var more = card.querySelector('.rev__more');
      more.addEventListener('click', function () {
        var open = card.classList.toggle('is-open');
        more.textContent = open ? 'Свернуть' : 'Читать полностью';
        more.setAttribute('aria-expanded', String(open));
      });
    });
    arrows.forEach(function (arrow) {
      arrow.addEventListener('click', function () { go(current() + Number(arrow.dataset.dir)); });
    });
    viewport.addEventListener('keydown', function (event) {
      var keys = { ArrowLeft: -1, ArrowRight: 1 };
      if (keys[event.key]) { event.preventDefault(); go(current() + keys[event.key]); }
    });
    // Свайп: на телефоне листает сама прокрутка ленты, мышью ленту можно перетащить.
    var drag = null;
    viewport.addEventListener('pointerdown', function (event) {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      drag = { x: event.clientX, left: viewport.scrollLeft, moved: false };
      viewport.classList.add('is-drag');
    });
    window.addEventListener('pointermove', function (event) {
      if (!drag) return;
      var dx = event.clientX - drag.x;
      if (Math.abs(dx) > 5) drag.moved = true;
      viewport.scrollLeft = drag.left - dx;
    });
    window.addEventListener('pointerup', function () {
      if (!drag) return;
      var moved = drag.moved;
      var shift = viewport.scrollLeft - drag.left;
      drag = null;
      viewport.classList.remove('is-drag');
      if (moved) go(current() + (Math.abs(shift) > step() / 5 && Math.round(shift / step()) === 0 ? Math.sign(shift) : 0));
    });

    var timer;
    viewport.addEventListener('scroll', function () { clearTimeout(timer); timer = setTimeout(update, 80); });
    window.addEventListener('resize', function () { drawDots(); markLong(); });
    drawDots();
    markLong();
  });
})();
