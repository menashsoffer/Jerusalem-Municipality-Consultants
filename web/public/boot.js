// Boot-failure watchdog (classic script, no React). Shows #boot-failed when the site does not start.
(function () {
  var shown = false;
  var timer = 0;
  function toggle(on) {
    var el = document.getElementById('boot-failed');
    if (!el) return;
    shown = on;
    el.hidden = !on;
    document.documentElement.classList.toggle('boot-failed-on', on);
  }
  function fail() {
    clearTimeout(timer);
    toggle(true);
  }
  timer = setTimeout(fail, 15000);
  window.addEventListener('site:ready', function () {
    clearTimeout(timer);
    if (shown) toggle(false);
  });
  window.addEventListener('site:boot-failed', fail);
  window.addEventListener(
    'error',
    function (event) {
      var target = event.target;
      if (target && target.tagName === 'SCRIPT') fail();
    },
    true,
  );
  document.addEventListener('click', function (event) {
    var target = event.target && event.target.closest ? event.target.closest('[data-boot]') : null;
    if (!target) return;
    event.preventDefault();
    if (target.getAttribute('data-boot') === 'catalog') window.location.hash = '#/catalog';
    window.location.reload();
  });
})();
