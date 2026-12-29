(() => {
  if (!['pylonzpay.com', 'www.pylonzpay.com'].includes(location.hostname)) return;

  function load(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.async = true;
      script.src = src;
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  }

  // GTM-W56JMSR8 initializes AW-17932138180. Keep a single Google tag.
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  load('https://www.googletagmanager.com/gtm.js?id=GTM-W56JMSR8').catch(() => {});

  window.clarity = window.clarity || function () {
    (window.clarity.q = window.clarity.q || []).push(arguments);
  };
  load('https://www.clarity.ms/tag/vinx6rrjqb').catch(() => {});

  window.wcs_add = window.wcs_add || {};
  window.wcs_add.wa = 's_53d5a1dedcfb';
  window._nasa = window._nasa || {};
  const naver = load('https://wcs.naver.net/wcslog.js').then(() => {
    window.wcs.inflow();
    window.wcs_do();
    return window.wcs;
  }).catch(() => null);

  load('https://wsa.mig-log.com/wsalog.js').then(() => {
    window.wsa.inflow('pylonzpay.com');
    window.wsa_do(window.wsa);
  }).catch(() => {});

  // No form fields or contact details are passed to the conversion tags.
  window.addEventListener('consultation:accepted', () => {
    naver.then(wcs => wcs?.trans({ type: 'lead' })).catch(() => {});
    window.gtag('event', 'conversion', { send_to: 'AW-17932138180/lOe0CNnKjfcbEMTt2uZC' });
  });
})();
