/**
 * BestShop clone theme — front-end behaviour (dependency free).
 *
 * Works in two environments:
 *  - Magento: loaded through RequireJS via
 *      <script type="text/x-magento-init">{"*": {"js/bestshop": {}}}</script>
 *    The module returns an init function that Magento calls.
 *  - Static preview: plain <script src="…/bestshop.js"> — runs on DOMContentLoaded.
 *
 * Features: carousels (hero, products, categories, brands, deals), listing tabs,
 * deal countdowns, vertical category menu, language dropdown, mobile off-canvas
 * menu, newsletter popup, back-to-top button.
 */
(function (root, factory) {
    'use strict';
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else {
        var init = factory();
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function () { init(); });
        } else {
            init();
        }
    }
}(this, function () {
    'use strict';

    var BREAKPOINTS = [0, 480, 768, 992, 1200];
    var MOBILE_MAX = 991;

    function $(sel, ctx) { return (ctx || document).querySelector(sel); }
    function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
    function debounce(fn, wait) {
        var t;
        return function () { clearTimeout(t); t = setTimeout(fn, wait); };
    }
    function parseJSON(str, fallback) {
        if (!str) { return fallback; }
        try { return JSON.parse(str); } catch (e) { return fallback; }
    }
    function storage() {
        try { var k = '__bs'; window.localStorage.setItem(k, k); window.localStorage.removeItem(k); return window.localStorage; } catch (e) { return null; }
    }

    /* ------------------------------------------------------------------
     * Carousel
     * ------------------------------------------------------------------ */
    function Carousel(el) {
        this.el = el;
        this.opts = Object.assign({
            items: [1],          // visible items per breakpoint [0,480,768,992,1200]
            margin: 30,
            loop: false,
            autoplay: 0,         // ms, 0 = off
            dots: false,
            nav: true,
            navContainer: null   // selector (searched within closest [data-carousel-scope])
        }, parseJSON(el.getAttribute('data-carousel'), {}));
        this.viewport = $('.bs-viewport', el);
        this.track = $('.bs-track', el);
        this.slides = $$('.bs-slide', this.track);
        this.index = 0;
        this.build();
        this.layout();
        this.bind();
        el.classList.add('is-ready');
        el._bsCarousel = this;
    }

    Carousel.prototype.visible = function () {
        var w = window.innerWidth, items = this.opts.items, n = items[0] || 1;
        for (var i = 0; i < BREAKPOINTS.length; i++) {
            if (w >= BREAKPOINTS[i] && items[i] !== undefined) { n = items[i]; }
        }
        return Math.max(1, Math.min(n, this.slides.length));
    };

    Carousel.prototype.build = function () {
        var self = this;
        if (this.opts.nav && this.slides.length > 1) {
            var holder = this.el;
            if (this.opts.navContainer) {
                var scope = this.el.closest('[data-carousel-scope]') || document;
                holder = $(this.opts.navContainer, scope) || this.el;
            }
            this.prevBtn = document.createElement('button');
            this.prevBtn.type = 'button';
            this.prevBtn.className = 'bs-nav-btn prev';
            this.prevBtn.setAttribute('aria-label', 'Previous');
            this.prevBtn.innerHTML = '<i class="fa fa-angle-left" aria-hidden="true"></i>';
            this.nextBtn = document.createElement('button');
            this.nextBtn.type = 'button';
            this.nextBtn.className = 'bs-nav-btn next';
            this.nextBtn.setAttribute('aria-label', 'Next');
            this.nextBtn.innerHTML = '<i class="fa fa-angle-right" aria-hidden="true"></i>';
            holder.appendChild(this.prevBtn);
            holder.appendChild(this.nextBtn);
            this.prevBtn.addEventListener('click', function () { self.go(self.index - 1, true); });
            this.nextBtn.addEventListener('click', function () { self.go(self.index + 1, true); });
        }
        if (this.opts.dots) {
            this.dotsEl = document.createElement('div');
            this.dotsEl.className = 'bs-dots';
            this.el.appendChild(this.dotsEl);
        }
    };

    Carousel.prototype.layout = function () {
        var width = this.viewport.clientWidth;
        if (!width) { return; } // hidden (inactive tab) — refreshed when shown
        var n = this.visible(), m = this.opts.margin;
        this.n = n;
        this.slideW = (width - m * (n - 1)) / n;
        var self = this;
        this.slides.forEach(function (s) {
            s.style.width = self.slideW + 'px';
            s.style.marginRight = m + 'px';
        });
        this.max = Math.max(0, this.slides.length - n);
        if (this.index > this.max) { this.index = this.max; }
        this.renderDots();
        this.update(false);
    };

    Carousel.prototype.renderDots = function () {
        if (!this.dotsEl) { return; }
        var self = this, pages = this.max + 1;
        if (this.dotsEl.children.length === pages) { return; }
        this.dotsEl.innerHTML = '';
        for (var i = 0; i < pages; i++) {
            (function (i) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'bs-dot';
                b.setAttribute('aria-label', 'Go to slide ' + (i + 1));
                b.addEventListener('click', function () { self.go(i, true); });
                self.dotsEl.appendChild(b);
            }(i));
        }
        this.dotsEl.style.display = pages > 1 ? '' : 'none';
    };

    Carousel.prototype.update = function (animate) {
        this.track.classList.toggle('no-anim', animate === false);
        var x = -this.index * (this.slideW + this.opts.margin);
        this.track.style.transform = 'translate3d(' + x + 'px,0,0)';
        if (animate === false) {
            // force reflow so the next transition animates
            void this.track.offsetWidth;
            this.track.classList.remove('no-anim');
        }
        var self = this;
        if (this.prevBtn) {
            var hide = this.max === 0;
            this.prevBtn.style.display = this.nextBtn.style.display = hide ? 'none' : '';
            this.prevBtn.disabled = !this.opts.loop && this.index === 0;
            this.nextBtn.disabled = !this.opts.loop && this.index === this.max;
        }
        if (this.dotsEl) {
            $$('.bs-dot', this.dotsEl).forEach(function (d, i) { d.classList.toggle('is-active', i === self.index); });
        }
        this.slides.forEach(function (s, i) {
            var active = i >= self.index && i < self.index + self.n;
            s.classList.toggle('is-active', active);
            s.setAttribute('aria-hidden', active ? 'false' : 'true');
        });
    };

    Carousel.prototype.go = function (i, user) {
        if (i > this.max) { i = this.opts.loop ? 0 : this.max; }
        if (i < 0) { i = this.opts.loop ? this.max : 0; }
        this.index = i;
        this.update(true);
        if (user) { this.restart(); }
    };

    Carousel.prototype.restart = function () {
        var self = this;
        clearInterval(this.timer);
        if (this.opts.autoplay && !this.paused) {
            this.timer = setInterval(function () {
                if (!document.hidden) { self.go(self.index + 1); }
            }, this.opts.autoplay);
        }
    };

    Carousel.prototype.bind = function () {
        var self = this;
        this.el.addEventListener('mouseenter', function () { self.paused = true; clearInterval(self.timer); });
        this.el.addEventListener('mouseleave', function () { self.paused = false; self.restart(); });
        this.restart();

        // pointer / touch drag
        var startX = 0, startY = 0, dx = 0, dragging = false, decided = false, horizontal = false, base = 0;
        this.viewport.addEventListener('pointerdown', function (e) {
            if (e.pointerType === 'mouse' && e.button !== 0) { return; }
            dragging = true; decided = false; horizontal = false; dx = 0;
            startX = e.clientX; startY = e.clientY;
            base = -self.index * (self.slideW + self.opts.margin);
        });
        window.addEventListener('pointermove', function (e) {
            if (!dragging) { return; }
            var mx = e.clientX - startX, my = e.clientY - startY;
            if (!decided && (Math.abs(mx) > 6 || Math.abs(my) > 6)) {
                decided = true;
                horizontal = Math.abs(mx) > Math.abs(my);
                if (horizontal) { self.el.classList.add('is-dragging'); }
            }
            if (!horizontal) { return; }
            dx = mx;
            self.track.style.transform = 'translate3d(' + (base + dx) + 'px,0,0)';
        });
        var end = function () {
            if (!dragging) { return; }
            dragging = false;
            self.el.classList.remove('is-dragging');
            if (!horizontal) { return; }
            var threshold = Math.min(80, self.slideW / 4);
            if (dx < -threshold) { self.go(self.index + Math.max(1, Math.round(-dx / self.slideW)), true); }
            else if (dx > threshold) { self.go(self.index - Math.max(1, Math.round(dx / self.slideW)), true); }
            else { self.update(true); }
        };
        window.addEventListener('pointerup', end);
        window.addEventListener('pointercancel', end);
        // block click-through after a drag
        this.viewport.addEventListener('click', function (e) {
            if (Math.abs(dx) > 6) { e.preventDefault(); e.stopPropagation(); dx = 0; }
        }, true);
        this.viewport.addEventListener('dragstart', function (e) { e.preventDefault(); });

        // keyboard
        this.el.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowLeft') { self.go(self.index - 1, true); }
            if (e.key === 'ArrowRight') { self.go(self.index + 1, true); }
        });
    };

    function initCarousels(ctx) {
        $$('[data-carousel]', ctx).forEach(function (el) {
            if (!el._bsCarousel) { new Carousel(el); }
        });
    }
    function refreshCarousels(ctx) {
        $$('[data-carousel]', ctx).forEach(function (el) { if (el._bsCarousel) { el._bsCarousel.layout(); } });
    }

    /* ------------------------------------------------------------------
     * Listing tabs
     * ------------------------------------------------------------------ */
    function initTabs() {
        $$('[data-tabs]').forEach(function (box) {
            if (box._bsTabs) { return; }
            box._bsTabs = true;
            var wrap = $('.ltabs-tabs-wrap', box);
            var toggle = $('.ltabs-toggle', box);
            var current = $('.ltabs-current', box);
            var buttons = $$('[data-tab]', box);
            buttons.forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var id = btn.getAttribute('data-tab');
                    buttons.forEach(function (b) {
                        var on = b === btn;
                        b.classList.toggle('is-active', on);
                        b.setAttribute('aria-selected', on ? 'true' : 'false');
                    });
                    $$('[data-pane]', box).forEach(function (p) {
                        p.classList.toggle('is-active', p.getAttribute('data-pane') === id);
                    });
                    if (current) { current.textContent = btn.textContent.trim(); }
                    if (wrap) { wrap.classList.remove('is-open'); }
                    refreshCarousels($('[data-pane="' + id + '"]', box));
                });
            });
            if (toggle && wrap) {
                toggle.addEventListener('click', function (e) {
                    e.stopPropagation();
                    wrap.classList.toggle('is-open');
                });
                document.addEventListener('click', function (e) {
                    if (!wrap.contains(e.target)) { wrap.classList.remove('is-open'); }
                });
            }
        });
    }

    /* ------------------------------------------------------------------
     * Countdown
     * ------------------------------------------------------------------ */
    function initCountdowns() {
        var boxes = $$('[data-countdown]');
        if (!boxes.length) { return; }
        var pad = function (n) { return (n < 10 ? '0' : '') + n; };
        var tick = function () {
            var now = Date.now();
            boxes.forEach(function (box) {
                var end = box._bsEnd;
                if (end === undefined) {
                    var raw = box.getAttribute('data-countdown');
                    var m = /^\+(\d+)d$/.exec(raw || '');
                    if (raw === 'eod') {
                        var eod = new Date(); eod.setHours(23, 59, 59, 999); end = eod.getTime();
                    } else {
                        end = m ? now + parseInt(m[1], 10) * 864e5 : Date.parse((raw || '').replace(' ', 'T'));
                    }
                    box._bsEnd = end;
                }
                var diff = isNaN(end) ? 0 : Math.max(0, end - now);
                var s = Math.floor(diff / 1000);
                var d = Math.floor(s / 86400); s -= d * 86400;
                var h = Math.floor(s / 3600); s -= h * 3600;
                var mi = Math.floor(s / 60); s -= mi * 60;
                var set = function (cls, v) { var el = $(cls, box); if (el) { el.textContent = v; } };
                set('.cd-days', d);
                set('.cd-hours', pad(h));
                set('.cd-mins', pad(mi));
                set('.cd-secs', pad(s));
            });
        };
        tick();
        setInterval(tick, 1000);
    }

    /* ------------------------------------------------------------------
     * Vertical categories menu
     * ------------------------------------------------------------------ */
    function initVerticalMenu() {
        $$('.vmenu').forEach(function (menu) {
            var title = $('.vmenu-title', menu);
            var isHome = menu.classList.contains('vmenu-home');
            if (isHome && window.innerWidth > MOBILE_MAX) { menu.classList.add('is-open'); }
            if (title) {
                title.addEventListener('click', function (e) {
                    e.stopPropagation();
                    menu.classList.toggle('is-open');
                    title.setAttribute('aria-expanded', menu.classList.contains('is-open') ? 'true' : 'false');
                });
            }
            if (!isHome) {
                document.addEventListener('click', function (e) {
                    if (!menu.contains(e.target)) { menu.classList.remove('is-open'); }
                });
            }
            var more = $('.vmenu-more > a', menu);
            if (more) {
                more.addEventListener('click', function (e) {
                    e.preventDefault();
                    var open = menu.classList.toggle('show-more');
                    var label = $('.vmenu-more-label', more), icon = $('.fa', more);
                    if (label) { label.textContent = open ? (more.getAttribute('data-close') || 'Close Categories') : (more.getAttribute('data-open') || 'More Categories'); }
                    if (icon) { icon.className = 'fa ' + (open ? 'fa-minus-square-o' : 'fa-plus-square-o'); }
                });
            }
        });
    }

    /* ------------------------------------------------------------------
     * Dropdowns (language switcher)
     * ------------------------------------------------------------------ */
    function initDropdowns() {
        $$('.bs-dropdown').forEach(function (dd) {
            var t = $('.bs-dropdown-toggle', dd);
            if (!t) { return; }
            t.addEventListener('click', function (e) {
                e.stopPropagation();
                var open = dd.classList.toggle('is-open');
                t.setAttribute('aria-expanded', open ? 'true' : 'false');
            });
            document.addEventListener('click', function (e) {
                if (!dd.contains(e.target)) { dd.classList.remove('is-open'); }
            });
        });
    }

    /* ------------------------------------------------------------------
     * Mobile off-canvas menu (built from the desktop menus)
     * ------------------------------------------------------------------ */
    function textOf(a) {
        if (!a) { return ''; }
        var c = a.cloneNode(true);
        $$('.fa, .sr-only', c).forEach(function (n) { n.remove(); });
        return c.textContent.replace(/\s+/g, ' ').trim();
    }
    function makeItem(label, href, active) {
        var li = document.createElement('li');
        if (active) { li.className = 'active'; }
        var row = document.createElement('div');
        row.className = 'oc-row';
        var a = document.createElement('a');
        a.href = href || '#';
        a.textContent = label;
        row.appendChild(a);
        li.appendChild(row);
        return li;
    }
    function addSub(li, columns) {
        if (!columns.length) { return; }
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'oc-toggle';
        btn.setAttribute('aria-label', 'Toggle submenu');
        btn.setAttribute('aria-expanded', 'false');
        btn.innerHTML = '<i class="fa fa-caret-down" aria-hidden="true"></i>';
        $('.oc-row', li).appendChild(btn);
        var sub = document.createElement('div');
        sub.className = 'oc-sub';
        var ul = document.createElement('ul');
        columns.forEach(function (col) {
            var h = $('h4', col);
            var ha = h ? $('a', h) : null;
            var item = makeItem(textOf(h), ha ? ha.getAttribute('href') : '#');
            var links = $$('ul a', col);
            if (links.length) {
                var inner = document.createElement('div');
                inner.className = 'oc-sub';
                var iul = document.createElement('ul');
                links.forEach(function (l) {
                    var lli = document.createElement('li');
                    var la = document.createElement('a');
                    la.href = l.getAttribute('href') || '#';
                    la.textContent = textOf(l);
                    lli.appendChild(la);
                    iul.appendChild(lli);
                });
                inner.appendChild(iul);
                var t2 = btn.cloneNode(true);
                $('.oc-row', item).appendChild(t2);
                item.appendChild(inner);
            }
            ul.appendChild(item);
        });
        sub.appendChild(ul);
        li.appendChild(sub);
    }
    function initOffcanvas() {
        var toggles = $$('.mobile-toggle');
        if (!toggles.length || $('.bs-offcanvas')) { return; }
        var oc = document.createElement('div');
        oc.className = 'bs-offcanvas';
        oc.setAttribute('aria-hidden', 'true');
        oc.innerHTML = '<div class="bs-offcanvas-overlay"></div><nav class="bs-offcanvas-panel" aria-label="Mobile menu"><ul class="oc-list"></ul></nav>';
        var list = $('.oc-list', oc);

        $$('.main-nav .nav-list > li').forEach(function (li) {
            var a = $(':scope > a', li);
            var item = makeItem(textOf(a), a ? a.getAttribute('href') : '#', li.classList.contains('active'));
            addSub(item, $$('.mega-col', li).filter(function (c) { return $('h4', c); }));
            list.appendChild(item);
        });
        $$('.vmenu-list > li').forEach(function (li) {
            if (li.classList.contains('vmenu-more')) { return; }
            var a = $(':scope > a', li);
            var item = makeItem(textOf(a), a ? a.getAttribute('href') : '#');
            addSub(item, $$('.mega-col', li).filter(function (c) { return $('h4', c); }));
            list.appendChild(item);
        });
        document.body.appendChild(oc);

        var open = function () {
            oc.classList.add('is-open');
            oc.setAttribute('aria-hidden', 'false');
            document.documentElement.classList.add('bs-noscroll');
        };
        var close = function () {
            oc.classList.remove('is-open');
            oc.setAttribute('aria-hidden', 'true');
            document.documentElement.classList.remove('bs-noscroll');
        };
        toggles.forEach(function (t) { t.addEventListener('click', open); });
        $('.bs-offcanvas-overlay', oc).addEventListener('click', close);
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { close(); } });
        window.addEventListener('resize', debounce(function () { if (window.innerWidth > MOBILE_MAX) { close(); } }, 150));
        oc.addEventListener('click', function (e) {
            var btn = e.target.closest('.oc-toggle');
            if (!btn) { return; }
            var li = btn.closest('li');
            var on = li.classList.toggle('is-expanded');
            btn.setAttribute('aria-expanded', on ? 'true' : 'false');
        });
    }

    /* ------------------------------------------------------------------
     * Newsletter popup
     * ------------------------------------------------------------------ */
    function initPopup() {
        var pop = $('#bs-newsletter-popup');
        if (!pop) { return; }
        var store = storage(), KEY = 'bs_newsletter_popup_hidden';
        if (store && store.getItem(KEY) === '1') { return; }
        var box = $('.bs-popup-box', pop);
        var check = $('.np-dontshow input', pop);
        var lastFocus = null;
        var close = function () {
            if (check && check.checked && store) { store.setItem(KEY, '1'); }
            pop.classList.remove('is-open');
            setTimeout(function () { pop.hidden = true; }, 300);
            if (lastFocus) { lastFocus.focus(); }
        };
        var open = function () {
            lastFocus = document.activeElement;
            pop.hidden = false;
            void pop.offsetWidth;
            pop.classList.add('is-open');
            var input = $('input[type="email"]', pop);
            if (input) { setTimeout(function () { input.focus({ preventScroll: true }); }, 350); }
        };
        $$('.bs-popup-close, .bs-popup-overlay', pop).forEach(function (b) { b.addEventListener('click', close); });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && pop.classList.contains('is-open')) { close(); } });
        var form = $('form', pop);
        if (form && form.hasAttribute('data-demo')) {
            form.addEventListener('submit', function (e) {
                e.preventDefault();
                if (store) { store.setItem(KEY, '1'); }
                var h = $('h3', pop);
                if (h) { h.textContent = 'Thank you for subscribing!'; }
                setTimeout(close, 1200);
            });
        }
        if (box) { box.addEventListener('click', function (e) { e.stopPropagation(); }); }
        setTimeout(open, parseInt(pop.getAttribute('data-delay') || '1000', 10));
    }

    /* ------------------------------------------------------------------
     * Demo-only forms (preview): don't navigate away
     * ------------------------------------------------------------------ */
    function initDemoForms() {
        $$('form[data-demo]').forEach(function (f) {
            if (f.closest('#bs-newsletter-popup')) { return; }
            f.addEventListener('submit', function (e) {
                e.preventDefault();
                var btn = $('button[type="submit"]', f);
                if (btn) {
                    var t = btn.innerHTML;
                    btn.innerHTML = '&#10003;';
                    setTimeout(function () { btn.innerHTML = t; }, 1200);
                }
            });
        });
    }

    /* ------------------------------------------------------------------
     * Back to top
     * ------------------------------------------------------------------ */
    function initToTop() {
        var btn = $('.bs-totop');
        if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'bs-totop';
            btn.setAttribute('aria-label', 'Go to Top');
            btn.innerHTML = '<i class="fa fa-arrow-up" aria-hidden="true"></i>';
            document.body.appendChild(btn);
        }
        var onScroll = function () { btn.classList.toggle('is-visible', window.pageYOffset > 300); };
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
        btn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
    }

    /* ------------------------------------------------------------------
     * Highlight the current page in the main menu
     * ------------------------------------------------------------------ */
    function initActiveLink() {
        var norm = function (u) { return (u || '').split('#')[0].split('?')[0].replace(/\/(index\.(html|php))?$/, ''); };
        var here = norm(window.location.href);
        $$('.main-nav .nav-list > li').forEach(function (li) {
            var a = $(':scope > a', li);
            if (a && a.getAttribute('href') && a.getAttribute('href') !== '#' && norm(a.href) === here) {
                li.classList.add('active');
            }
        });
    }

    /* ------------------------------------------------------------------
     * Magento only: greeting + cart subtotal from customer-data sections
     * ------------------------------------------------------------------ */
    function initMagento() {
        if (typeof window.require !== 'function' || !$('.bs-header [data-bs-account]')) { return; }
        window.require(['Magento_Customer/js/customer-data'], function (customerData) {
            var hello = $('[data-bs-hello]'), guest = $('[data-bs-account-links]'), logged = $('[data-bs-account-logged]');
            var applyCustomer = function (c) {
                var name = c && (c.firstname || c.fullname);
                if (hello) { hello.textContent = name ? 'Hello ' + name + '!' : 'Hello Guest!'; }
                if (guest && logged) { guest.hidden = !!name; logged.hidden = !name; }
            };
            var customer = customerData.get('customer');
            applyCustomer(customer());
            customer.subscribe(applyCustomer);

            var cart = customerData.get('cart');
            var applyCart = function (c) {
                var link = $('.bs-header .minicart-wrapper .action.showcart');
                if (!link) { return; }
                var sub = $('.hm-subtotal', link);
                if (!sub) {
                    sub = document.createElement('span');
                    sub.className = 'hm-subtotal';
                    link.appendChild(sub);
                }
                // subtotal is a server-rendered, already-escaped price span
                sub.innerHTML = (c && c.subtotal) ? c.subtotal : '<span class="price">' + (sub.getAttribute('data-zero') || '$0.00') + '</span>';
            };
            applyCart(cart());
            cart.subscribe(applyCart);
        });
    }

    /* ------------------------------------------------------------------ */
    function init() {
        var html = document.documentElement;
        if (html.getAttribute('data-bs-init')) { return; }
        html.setAttribute('data-bs-init', '1');
        initActiveLink();
        initCarousels(document);
        initTabs();
        initCountdowns();
        initVerticalMenu();
        initDropdowns();
        initOffcanvas();
        initPopup();
        initDemoForms();
        initToTop();
        initMagento();
        window.addEventListener('resize', debounce(function () { refreshCarousels(document); }, 120));
        window.addEventListener('load', function () { refreshCarousels(document); });
        // Expose for widgets inserted later (e.g. Page Builder / AJAX)
        window.BestShop = { refresh: function (ctx) { initCarousels(ctx || document); refreshCarousels(ctx || document); } };
    }

    return init;
}));
