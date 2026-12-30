(function () {
    'use strict';

    //  Card re-entrance when auth screen becomes active 

    function replayCardEntrance() {
        var card = document.querySelector('#auth-screen .auth-card');
        if (!card) return;
        card.classList.remove('re-enter');
        void card.offsetWidth;
        card.classList.add('re-enter');
        setTimeout(function () { card.classList.remove('re-enter'); }, 500);
    }

    var authScreen = document.getElementById('auth-screen');
    if (authScreen) {
        new MutationObserver(function (mutations) {
            mutations.forEach(function (m) {
                if (m.attributeName === 'class' && authScreen.classList.contains('active')) {
                    replayCardEntrance();
                }
            });
        }).observe(authScreen, { attributes: true });
    }

    //  Button ripple 

    document.addEventListener('click', function (e) {
        var btn = e.target.closest('.btn-primary');
        if (!btn) return;
        var rect = btn.getBoundingClientRect();
        btn.style.setProperty('--rx', (e.clientX - rect.left) + 'px');
        btn.style.setProperty('--ry', (e.clientY - rect.top) + 'px');
        btn.classList.remove('ripple');
        void btn.offsetWidth;
        btn.classList.add('ripple');
        setTimeout(function () { btn.classList.remove('ripple'); }, 550);
    }, true);

})();
