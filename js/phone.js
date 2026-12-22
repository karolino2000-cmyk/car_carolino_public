/*
  Поле телефона: только цифры, код страны всегда +375.
  Итог выглядит как +375 (29) 123-45-67. Буквы и другой код страны не вводятся.
  Набор через 80 переводится в +375.
*/
(function () {
  'use strict';
  var PREFIX = '375';
  var LENGTH = 12;
  var LOCK = '+375 '.length;

  function digitsOf(value) {
    var digits = String(value || '').replace(/\D/g, '');
    if (digits.indexOf('80') === 0) digits = PREFIX + digits.slice(2);
    if (digits.indexOf(PREFIX + PREFIX) === 0) digits = digits.slice(3);
    if (digits.indexOf(PREFIX + '80') === 0) digits = PREFIX + digits.slice(5);
    if (digits.indexOf(PREFIX) !== 0) digits = PREFIX + digits;
    return digits.slice(0, LENGTH);
  }

  function format(digits) {
    var out = '+' + digits.slice(0, 3);
    if (digits.length > 3) out += ' (' + digits.slice(3, 5);
    if (digits.length > 5) out += ') ' + digits.slice(5, 8);
    if (digits.length > 8) out += '-' + digits.slice(8, 10);
    if (digits.length > 10) out += '-' + digits.slice(10, 12);
    return out;
  }

  function caretAfter(value, count) {
    if (!count) return LOCK;
    for (var i = 0, seen = 0; i < value.length; i++) {
      if (/\d/.test(value[i]) && ++seen === count) return Math.max(LOCK, i + 1);
    }
    return value.length;
  }

  function apply(input) {
    var before = input.value.slice(0, input.selectionStart || 0).replace(/\D/g, '').length;
    var raw = input.value.replace(/\D/g, '');
    var digits = digitsOf(input.value);
    var shift = digits.length - Math.min(Math.max(raw.length, PREFIX.length), LENGTH);
    input.value = format(digits);
    if (document.activeElement === input) {
      var position = caretAfter(input.value, Math.max(PREFIX.length, before + shift));
      input.setSelectionRange(position, position);
    }
  }

  document.querySelectorAll('form[data-lead] input[name=phone], input[data-mask]').forEach(function (input) {
    input.setAttribute('inputmode', 'numeric');
    input.setAttribute('autocomplete', 'tel');
    input.setAttribute('maxlength', '19');
    input.setAttribute('pattern', '\\+375 \\((15|16|17|21|22|23|24|25|29|33|44)\\) \\d{3}-\\d{2}-\\d{2}');
    input.addEventListener('keydown', function (event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.length === 1 && !/\d/.test(event.key)) event.preventDefault();
    });
    input.addEventListener('beforeinput', function (event) {
      if (event.data && /\D/.test(event.data)) event.preventDefault();
    });
    input.addEventListener('input', function () { apply(input); input.removeAttribute('aria-invalid'); });
    input.addEventListener('focus', function () {
      if (input.value.replace(/\D/g, '') === PREFIX || !input.value) input.value = '+375 ';
      apply(input);
    });
    input.addEventListener('click', function () {
      if ((input.selectionStart || 0) < LOCK) input.setSelectionRange(LOCK, LOCK);
    });
    input.addEventListener('blur', function () {
      if (input.value.replace(/\D/g, '') === PREFIX) input.value = '';
    });
  });
})();
