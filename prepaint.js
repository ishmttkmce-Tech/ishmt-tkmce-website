(function() {
  // 1. Pre-paint instant centering metrics: calculate exact viewport center
  // before DOM renders so the emblem loads directly at center without any side-drift or slide.
  function computeInitialCenter() {
    try {
      var vw = window.innerWidth || document.documentElement.clientWidth || 1200;
      var vh = window.innerHeight || document.documentElement.clientHeight || 800;
      var isMobile = vw < 768;
      var isTablet = vw >= 768 && vw < 1024;
      var headerLeftOffset = isMobile ? 16 : 32;
      var containerTop = isMobile ? 12 : 16;
      var lockupWidth = isMobile ? 480 : 620;
      var lockupHeight = isMobile ? 160 : 200;
      var centerTx = (vw / 2) - (lockupWidth / 2) - headerLeftOffset;
      var centerTy = (vh / 2) - (lockupHeight / 2) - containerTop;
      var logoShift = (lockupWidth / 2) - 100;
      var dockScale = isMobile ? 0.24 : (isTablet ? 0.28 : 0.32);
      var introScale = isMobile ? 1.3 : (isTablet ? 1.75 : 2.25);

      var root = document.documentElement;
      root.style.setProperty('--center-tx', Math.round(centerTx) + 'px');
      root.style.setProperty('--center-ty', Math.round(centerTy) + 'px');
      root.style.setProperty('--logo-shift', Math.round(logoShift) + 'px');
      root.style.setProperty('--dock-scale', dockScale);
      root.style.setProperty('--intro-scale', introScale);
    } catch (e) {}
  }
  computeInitialCenter();

  // 2. Safeguard fallback: Unlock body scroll after 4200ms if animation fails
  function unlockScroll() {
    if (document.body) document.body.classList.remove('loading-state');
  }
  setTimeout(unlockScroll, 4200);
})();
