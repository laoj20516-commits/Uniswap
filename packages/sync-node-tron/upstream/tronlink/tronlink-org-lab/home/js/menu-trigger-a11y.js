/**
 * Keyboard / tap support for the header "AI Support" and "Developer" menus.
 * Mouse hover stays with home.js ($(".developer").hover); this file never changes that path.
 * The trigger is a real <button> next to (not around) the menu links.
 */
(function () {
  var triggers = Array.prototype.slice.call(document.querySelectorAll('.menu .developer > .menu-trigger'));
  if (!triggers.length) return;
  var $ = window.jQuery;

  function menuOf(trigger) {
    return document.getElementById(trigger.getAttribute('aria-controls'));
  }
  function isOpen(menu) {
    return Boolean(menu) && window.getComputedStyle(menu).display !== 'none';
  }
  function show(menu) {
    if ($) $(menu).stop(true, true).show(200);
    else menu.style.display = 'block';
  }
  function hide(menu, animate) {
    if ($) $(menu).stop(true, true).hide(animate ? 200 : 0);
    else menu.style.display = 'none';
  }
  function open(trigger) {
    triggers.forEach(function (other) {
      if (other !== trigger) hide(menuOf(other), false);
    });
    show(menuOf(trigger));
  }
  function close(trigger) {
    hide(menuOf(trigger), true);
  }
  function links(trigger) {
    return menuOf(trigger).querySelectorAll('a[href]');
  }

  triggers.forEach(function (trigger) {
    var menu = menuOf(trigger);
    var wrapper = trigger.parentNode;
    if (!menu) return;

    // aria-expanded follows the real visibility, whichever path (hover or keyboard) changed it.
    new MutationObserver(function () {
      trigger.setAttribute('aria-expanded', String(isOpen(menu)));
    }).observe(menu, { attributes: true, attributeFilter: ['style'] });

    trigger.addEventListener('click', function (event) {
      // Keyboard activation (detail === 0) toggles; a mouse/tap click only opens, so a click
      // while hovering never collapses the menu that hover just opened.
      if (event.detail === 0 && isOpen(menu)) close(trigger);
      else open(trigger);
    });

    trigger.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        open(trigger);
        var first = links(trigger)[0];
        if (first) first.focus();
      }
    });

    wrapper.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && isOpen(menu)) {
        event.preventDefault();
        close(trigger);
        trigger.focus();
      }
    });

    wrapper.addEventListener('focusout', function (event) {
      if (event.relatedTarget && wrapper.contains(event.relatedTarget)) return;
      if (wrapper.matches(':hover')) return;
      close(trigger);
    });
  });

  document.addEventListener('click', function (event) {
    triggers.forEach(function (trigger) {
      var wrapper = trigger.parentNode;
      if (!wrapper.contains(event.target) && !wrapper.matches(':hover') && isOpen(menuOf(trigger))) close(trigger);
    });
  });
})();
