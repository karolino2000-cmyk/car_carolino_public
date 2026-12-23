/*
  Заявка уходит на mail.php в этой же папке: телефон, текст и исходные фото.
  Ответ JSON {ok:true}. Телефон только цифрами, код страны всегда +375.
  CSRF-токен выдаёт form-token.php и хранится в сессии.
*/
(function () {
  'use strict';
  var MAX_FILES = 10;
  var MAX_BYTES = 10 * 1024 * 1024;
  var MAX_PIXELS = 40 * 1000 * 1000;
  var MAX_MESSAGE = 1000;
  var TYPES = /^image\/(jpeg|png|webp)$/;
  var EXT = /\.(jpe?g|png|webp)$/i;
  var CODES = /^(15|16|17|21|22|23|24|25|29|33|44)$/;
  var WAITING = 'Заявка отправляется. Пожалуйста, подождите.';
  var FAIL = 'Заявка не отправилась. Попробуйте ещё раз или позвоните: +375 33 622-52-22.';
  var track = window.ACG_TRACK || function () {};

  function phoneDigits(value) {
    return String(value || '').replace(/\D/g, '');
  }

  function phoneIsValid(value) {
    var digits = phoneDigits(value);
    return digits.length === 12 && digits.indexOf('375') === 0 && CODES.test(digits.slice(3, 5));
  }

  function text(form) {
    return form.elements.message ? form.elements.message.value.trim() : '';
  }

  function field(form, name) {
    return form.elements[name] ? form.elements[name].value.trim() : '';
  }

  function photoError(files, form) {
    if (files.length > MAX_FILES) return 'Можно отправить до 10 фотографий.';
    var file = files.find(function (item) {
      return !EXT.test(item.name) || (item.type && !TYPES.test(item.type)) || !item.size || item.size > MAX_BYTES;
    });
    if (file && (!EXT.test(file.name) || (file.type && !TYPES.test(file.type)))) return 'Выберите фотографию JPG, PNG или WebP.';
    if (file) return 'Фотография должна быть непустой и не больше 10 МБ.';
    var seen = {};
    var repeated = files.some(function (item) {
      var key = item.name + ':' + item.size + ':' + item.lastModified;
      if (seen[key]) return true;
      seen[key] = true;
      return false;
    });
    if (repeated) return 'Выберите разные фотографии без повторов.';
    if (files.length < 3) return 'Добавьте минимум 3 фото повреждений.';
    return '';
  }

  function pixelsOk(files) {
    return Promise.all(files.map(function (file) {
      return new Promise(function (resolve) {
        var url = URL.createObjectURL(file);
        var image = new Image();
        image.onload = function () {
          URL.revokeObjectURL(url);
          resolve(image.naturalWidth * image.naturalHeight <= MAX_PIXELS);
        };
        image.onerror = function () {
          URL.revokeObjectURL(url);
          resolve(false);
        };
        image.src = url;
      });
    })).then(function (ok) {
      return ok.every(Boolean) ? '' : 'Нужно фото JPG, PNG или WebP до 10 МБ и 40 мегапикселей.';
    });
  }

  function requestToken(form) {
    return fetch('form-token.php', { credentials: 'same-origin', cache: 'no-store' }).then(function (response) {
      return response.json().then(function (data) {
        if (!response.ok || !data || !data.ok || !data.token) throw new Error(FAIL);
        if (form.elements.csrf) form.elements.csrf.value = data.token;
        return data.token;
      });
    });
  }

  function payload(form, files) {
    var data = new FormData();
    data.append('check_val', form.elements.check_val ? form.elements.check_val.value : '');
    data.append('csrf', field(form, 'csrf'));
    data.append('phone', field(form, 'phone'));
    data.append('name', field(form, 'name'));
    data.append('car_brand', field(form, 'car_brand'));
    data.append('pos-name', field(form, 'pos-name'));
    data.append('insurance', field(form, 'insurance'));
    data.append('message', text(form).slice(0, MAX_MESSAGE));
    data.append('page', location.href);
    files.forEach(function (file) { data.append('upload[]', file, file.name); });
    return data;
  }

  function send(form, files) {
    var control = new AbortController();
    var timer = setTimeout(function () { control.abort(); }, 90000);
    return fetch('mail.php', { method: 'POST', body: payload(form, files), credentials: 'same-origin', signal: control.signal }).then(function (response) {
      return response.text().then(function (body) {
        var data = null;
        try { data = JSON.parse(body); } catch (error) { data = null; }
        if (response.ok && ((data && data.ok) || body.trim() === '1')) return;
        throw new Error(data && data.error ? data.error : FAIL);
      });
    }).catch(function (error) {
      if (error && error.name === 'AbortError') throw new Error(FAIL);
      if (error instanceof TypeError) throw new Error(FAIL);
      throw error;
    }).finally(function () { clearTimeout(timer); });
  }

  function setup(form) {
    var input = form.querySelector('input[type=file]');
    var drop = form.querySelector('.drop');
    var list = form.querySelector('.thumbs');
    var filesNote = form.querySelector('.form__files');
    var status = form.querySelector('.form__status');
    var button = form.querySelector('[type=submit]');
    var phone = form.elements.phone;
    var files = [];
    var busy = false;
    var buttonText = button.querySelector('.btn__text') || button;
    var idleText = buttonText.textContent;
    phone.setAttribute('data-mask', '');
    phone.setAttribute('inputmode', 'numeric');
    if (form.elements.message) form.elements.message.maxLength = MAX_MESSAGE;
    requestToken(form).catch(function () {});

    function setBusy(on) {
      busy = on;
      button.disabled = on;
      form.setAttribute('aria-busy', String(on));
      buttonText.textContent = on ? 'Заявка отправляется' : idleText;
    }

    function say(text, kind) {
      status.textContent = text;
      status.dataset.kind = kind || '';
      if (text) status.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    function noteFiles() {
      if (!filesNote) return;
      filesNote.hidden = !files.length;
      filesNote.textContent = files.length ? 'Выбрано фото: ' + files.length + ' из 10. Нужно минимум 3.' : '';
    }

    function draw() {
      list.textContent = '';
      files.forEach(function (file, index) {
        var item = document.createElement('li');
        var image = document.createElement('img');
        var remove = document.createElement('button');
        image.src = URL.createObjectURL(file);
        image.alt = 'Фото ' + (index + 1);
        image.onload = function () { URL.revokeObjectURL(image.src); };
        remove.type = 'button';
        remove.textContent = '×';
        remove.setAttribute('aria-label', 'Убрать фото ' + (index + 1));
        remove.addEventListener('click', function () { files.splice(index, 1); draw(); });
        item.append(image, remove);
        list.append(item);
      });
      noteFiles();
    }

    function add(selected) {
      var good = selected.filter(function (file) {
        return EXT.test(file.name) && (!file.type || TYPES.test(file.type)) && file.size && file.size <= MAX_BYTES;
      });
      var fresh = good.filter(function (file) {
        return !files.some(function (have) {
          return have.name === file.name && have.size === file.size && have.lastModified === file.lastModified;
        });
      });
      var total = files.length + fresh.length;
      files = files.concat(fresh).slice(0, MAX_FILES);
      if (good.length < selected.length) say('Выберите фотографию JPG, PNG или WebP не больше 10 МБ.', 'error');
      else if (fresh.length < good.length) say('Выберите разные фотографии без повторов.', 'error');
      else if (total > MAX_FILES) say('Можно отправить до 10 фотографий.', 'error');
      else say('');
      if (fresh.length) track('photo_attach');
      draw();
    }

    input.addEventListener('change', function () { add(Array.from(input.files)); input.value = ''; });
    ['dragover', 'dragleave', 'drop'].forEach(function (type) {
      drop.addEventListener(type, function (event) {
        event.preventDefault();
        drop.classList.toggle('is-over', type === 'dragover');
        if (type === 'drop') add(Array.from(event.dataTransfer.files));
      });
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (busy) return;
      if (form.elements.check_val && form.elements.check_val.value) return;
      if (!phoneIsValid(phone.value)) {
        say('Введите корректный телефон с кодом страны, например +375 29 123-45-67.', 'error');
        phone.setAttribute('aria-invalid', 'true');
        phone.focus();
        return;
      }
      phone.removeAttribute('aria-invalid');
      var photos = photoError(files, form);
      if (photos) {
        say(photos, 'error');
        if (files.length < 3) input.focus();
        return;
      }
      setBusy(true);
      say(WAITING, 'wait');
      var ready = field(form, 'csrf') ? Promise.resolve() : requestToken(form);
      ready.then(function () {
        return pixelsOk(files);
      }).then(function (pixels) {
        if (pixels) throw new Error(pixels);
        return send(form, files);
      }).then(function () {
        form.reset();
        files = [];
        draw();
        say('Заявка отправлена. Мы перезвоним по указанному номеру.', 'ok');
        track('generate_lead');
        return requestToken(form);
      }).catch(function (error) {
        say(error.message || FAIL, 'error');
        if (/Обновите страницу/.test(error.message || '')) requestToken(form).catch(function () {});
      }).finally(function () { setBusy(false); });
    });
  }

  document.querySelectorAll('form[data-lead]').forEach(setup);
})();
