/* StSola legacy UI kept for REBIRTH: admin panel (Cloudflare Access email code, /?admin=1) + tip addresses.
   Guestbook UI, guestbook moderation, profile (guestbook host card), visit counter, radio and Flux toggles were removed (REBIRTH, ROOT-approved).
   Admin calls go to /api/manage (Access-gated, JWT re-verified server-side). No token in the browser. */

/* ===== admin ===== */
      function adminApi(q) { return '/api/manage' + (q || ''); }
      function adminHdrs(h) { return h || {}; }
      try { sessionStorage.removeItem('stsola_admin_tok'); } catch (e) {}
      function adminShowDash() {
        document.getElementById('admin-login').style.display = 'none';
        document.getElementById('admin-dashboard').style.display = 'flex';
        adminLoadTips();
      }
      // Email-code login: stsola.com/admin is gated by Cloudflare Access and returns to /?admin=1.
      function adminEmailLogin() { window.location.href = '/admin'; }

      function adminToggle() {
        var overlay = document.getElementById('admin-overlay');
        if (overlay.classList.contains('open')) {
          adminClose();
        } else {
          overlay.classList.add('open');
          document.getElementById('admin-login').style.display = 'flex';
          document.getElementById('admin-dashboard').style.display = 'none';
          // Already signed in with the email code? (no redirect follow: an Access login redirect means "not signed in")
          fetch('/api/manage', { redirect: 'manual', credentials: 'same-origin', cache: 'no-store' })
            .then(function(r) { if (r.ok) adminShowDash(); })
            .catch(function() {});
        }
      }

      function adminClose() {
        document.getElementById('admin-overlay').classList.remove('open');
      }

      function adminLogout() {
        window.location.href = '/cdn-cgi/access/logout';
      }

      function adminLoadTips() {
        fetch(adminApi('?action=tips'), { headers: adminHdrs() })
          .then(function(r){ return r.json(); })
          .then(function(d) {
            document.getElementById('admin-tip-sol').value = d.sol || '';
            document.getElementById('admin-tip-eth').value = d.eth || '';
          })
          .catch(function(){});
      }

      function adminSaveTips() {
        var tips = {
          sol: document.getElementById('admin-tip-sol').value.trim(),
          eth: document.getElementById('admin-tip-eth').value.trim(),
        };
        fetch(adminApi('?action=tips'), {
          method: 'POST',
          headers: adminHdrs({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(tips)
        }).then(function(r){ return r.json(); })
          .then(function(d) {
            if (d.ok) {
              if (tips.sol) TIP_ADDRS.sol.addr = tips.sol;
              if (tips.eth) TIP_ADDRS.eth.addr = tips.eth;
              var s = document.getElementById('admin-tips-status');
              s.style.display = 'inline';
              setTimeout(function(){ s.style.display = 'none'; }, 2500);
            } else if (d && d.error) {
              alert(d.error);
            }
          })
          .catch(function(){});
      }

      document.addEventListener('keydown', function(e) {
        var o = document.getElementById('admin-overlay');
        if (e.key === 'Escape' && o && o.classList.contains('open')) adminClose();
      });

      // Back from the email-code login (stsola.com/admin -> /?admin=1): open the panel, then clean the URL.
      if (/[?&]admin=1(&|$)/.test(window.location.search)) {
        try { history.replaceState(null, '', window.location.pathname + window.location.hash); } catch (e) {}
        document.addEventListener('DOMContentLoaded', function() {
          if (!document.getElementById('admin-overlay').classList.contains('open')) adminToggle();
        });
      }

/* ===== verbatim legacy: tips ===== */

    var TIP_ADDRS = {
      sol: { addr: '3Cj7KhrmVg1tRBHyLhwGAW8Cr4xyosFzxPDhVDk98XVL', label: 'SOL ADDRESS', color: '#14f195' },
      eth: { addr: '0x90677f29D8026E60E03A1597FE228F15fCc79D69',    label: 'ETH ADDRESS', color: '#a8b4f8' }
    };

    // Load tip addresses from KV (overrides hardcoded defaults if set)
    fetch('/api/admin?action=tips')
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d.sol) TIP_ADDRS.sol.addr = d.sol;
        if (d.eth) TIP_ADDRS.eth.addr = d.eth;
      })
      .catch(function() {});

    function tipCopy(chain) {
      if (!document.getElementById('tip-modal')) return;
      var t = TIP_ADDRS[chain];
      document.getElementById('tip-modal-title').textContent = 'TIP WITH ' + chain.toUpperCase();
      document.getElementById('tip-modal-title').style.color = t.color;
      document.getElementById('tip-modal-addr').textContent  = t.addr;
      var btn = document.getElementById('tip-modal-copy');
      btn.style.background = t.color;
      btn.style.color = '#000';
      btn.textContent = 'COPY ADDRESS';
      btn.dataset.chain = chain;
      var m = document.getElementById('tip-modal'); if (!m) return; m.classList.add('open');
      document.body.style.overflow = 'hidden';
    }

    function tipModalCopy() {
      var btn   = document.getElementById('tip-modal-copy');
      var chain = btn.dataset.chain;
      var addr  = TIP_ADDRS[chain].addr;
      // Try clipboard API first, fallback to select+copy
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(addr).catch(function() { tipFallbackCopy(addr); });
      } else {
        tipFallbackCopy(addr);
      }
      btn.textContent = 'COPIED ✓';
      setTimeout(function() { btn.textContent = 'COPY ADDRESS'; }, 2000);
    }

    function tipFallbackCopy(text) {
      var el = document.getElementById('tip-modal-addr');
      var range = document.createRange();
      range.selectNodeContents(el);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      try { document.execCommand('copy'); } catch(e) {}
      sel.removeAllRanges();
    }

    function tipModalClose() {
      var m = document.getElementById('tip-modal'); if (m) m.classList.remove('open');
      document.body.style.overflow = '';
    }

    // Close on Escape
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') tipModalClose();
    });
  
