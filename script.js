let soundEnabled = true;
let hazardInterval = null;
let hazardVolume = 0.24;
let rainLoopState = null;
let activeTimeouts = [];
let activeIntervals = [];
let activeRafs = [];
let audioCtx = null;
let currentBgTrack = '';
let currentTrackTargetVol = 0.34;
let activeAudioSlot = 'a';
let crossfadeTimer = null;
let bgVolFadeTimer = null;
let pendingBgTrack = '';
let activeLoopSfx = null;
let loopSfxFadeTimer = null;
let activeHoldAudio = null;
let activeOneShotSfx = null;
let sfxFadeTimer = null;
let resetConfirmTimer = null;
let isTransitionLocked = false;
let isGamePaused = false;
const preloadedImages = {};
const preloadedAudio = {};
const preloadedMusicBlobs = {};

const SITE_DISPLAY_HOST = 'psychologist-isinside.github.io/skvoz-tuman';
const SITE_URL = ['https:', '', 'psychologist-isinside.github.io', 'skvoz-tuman', ''].join('/');
const CHANNEL_URL = ['https:', '', 't.me', 'psychologist_is_inside', '106'].join('/');
const DONATE_URL = ['https:', '', 'yoomoney.ru', 'to', '4100119700841134'].join('/');
const TG_SDK_URL = ['https:', '', 'telegram.org', 'js', 'telegram-web-app.js'].join('/');
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const NEXT_MUSIC_MAP = {
  disclaimer: 'sound/napryzenie.mp3',
  start: 'sound/napryzenie.mp3',
  prologue_2: 'sound/trevoga.mp3',
  prologue_3: 'sound/trevoga.mp3',
  ch1_exit: 'sound/agressiy.mp3',
  ch2_exit: 'sound/nostalgiy.mp3',
  ch3_exit: 'sound/depress.mp3',
  ch4_thermos: 'sound/rassvet.mp3',
  ch4_exit: 'sound/rassvet.mp3'
};

function preloadMusicInBackground(src) {
  if (!src || window.location.protocol === 'file:' || Object.prototype.hasOwnProperty.call(preloadedMusicBlobs, src)) return;
  preloadedMusicBlobs[src] = 'loading';
  try {
    fetch(src)
      .then(function(res) {
        if (!res.ok) throw new Error('fetch_fail');
        return res.blob();
      })
      .then(function(blob) {
        preloadedMusicBlobs[src] = URL.createObjectURL(blob);
      })
      .catch(function() {
        delete preloadedMusicBlobs[src];
      });
  } catch (e) {
    delete preloadedMusicBlobs[src];
  }
}

function resolveMusicSrc(src) {
  if (src && preloadedMusicBlobs[src] && preloadedMusicBlobs[src] !== 'loading') {
    return preloadedMusicBlobs[src];
  }
  return src;
}

function lockTransitionBriefly(ms) {
  isTransitionLocked = true;
  setTimeout(function() {
    isTransitionLocked = false;
  }, ms || 420);
}

function getTelegramWebApp() {
  try {
    if (
      typeof window !== 'undefined' &&
      window.Telegram &&
      window.Telegram.WebApp &&
      typeof window.Telegram.WebApp.initData === 'string' &&
      window.Telegram.WebApp.initData.length > 0
    ) {
      return window.Telegram.WebApp;
    }
  } catch (e) {}
  return null;
}

function initTelegramApp() {
  try {
    const isTg =
      window.location.hash.indexOf('tgWebAppData') !== -1 ||
      window.location.search.indexOf('tgWebAppData') !== -1;

    if (!isTg && !(window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData)) {
      return;
    }

    const applyTgSettings = function() {
      const tg = getTelegramWebApp();
      if (tg) {
        tg.ready();
        tg.expand();
        if (typeof tg.enableClosingConfirmation === 'function') {
          tg.enableClosingConfirmation();
        }
        if (typeof tg.disableVerticalSwipes === 'function') {
          tg.disableVerticalSwipes();
        }
      }
    };

    if (window.Telegram && window.Telegram.WebApp) {
      applyTgSettings();
    } else {
      const s = document.createElement('script');
      s.src = TG_SDK_URL;
      s.async = true;
      s.onload = applyTgSettings;
      document.head.appendChild(s);
    }
  } catch (e) {}
}

function initAudioContext() {
  try {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) audioCtx = new AudioContext();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function() {});
    }
  } catch (e) {}
  if (pendingBgTrack && soundEnabled && !isGamePaused) {
    const trackToStart = pendingBgTrack;
    pendingBgTrack = '';
    playBgMusic(trackToStart, 0, false, currentTrackTargetVol);
  }
}

document.addEventListener('pointerdown', initAudioContext);
document.addEventListener('click', initAudioContext);

function getCachedOrNewAudio(src) {
  if (Object.prototype.hasOwnProperty.call(preloadedAudio, src)) {
    const cached = preloadedAudio[src];
    try {
      cached.pause();
      cached.currentTime = 0;
      cached.onended = null;
      cached.onerror = null;
      cached.onstalled = null;
      cached.onloadedmetadata = null;
      return cached;
    } catch (e) {}
  }
  const fresh = new Audio();
  fresh.preload = 'none';
  fresh.src = src;
  preloadedAudio[src] = fresh;
  return fresh;
}

function getActiveBgAudio() {
  return document.getElementById('bg-audio-' + activeAudioSlot);
}

function getInactiveBgAudio() {
  return document.getElementById('bg-audio-' + (activeAudioSlot === 'a' ? 'b' : 'a'));
}

function getTargetVolumeForTrack() {
  return currentTrackTargetVol;
}

function smoothAdjustBgVolume(targetVol, durationMs) {
  currentTrackTargetVol = targetVol;
  const bg = getActiveBgAudio();
  if (!bg || !soundEnabled || isGamePaused || bg.paused || crossfadeTimer) return;
  if (bgVolFadeTimer) {
    clearInterval(bgVolFadeTimer);
    bgVolFadeTimer = null;
  }
  const startVol = bg.volume;
  const dur = durationMs || 900;
  const startTime = performance.now();
  bgVolFadeTimer = setInterval(function() {
    const elapsed = performance.now() - startTime;
    const progress = Math.min(1, elapsed / dur);
    if (soundEnabled && !isGamePaused && !bg.paused) {
      bg.volume = Math.max(0, startVol + (targetVol - startVol) * progress);
    }
    if (progress >= 1) {
      clearInterval(bgVolFadeTimer);
      bgVolFadeTimer = null;
    }
  }, 40);
}

function resetAudioSlotCleanly(el) {
  if (!el) return;
  el.ontimeupdate = null;
  el.onended = null;
  el.onerror = null;
  el.dataset.loopTriggered = '';
  try {
    el.pause();
    el.removeAttribute('src');
    el.load();
  } catch (e) {}
}

function clearBgLoopWatchers() {
  const slots = new Array('bg-audio-a', 'bg-audio-b');
  slots.forEach(function(id) {
    const el = document.getElementById(id);
    if (el) {
      el.ontimeupdate = null;
      el.onended = null;
      el.dataset.loopTriggered = '';
    }
  });
}

function attachSeamlessLoopWatcher(audioEl, src) {
  if (!audioEl || !src) return;
  audioEl.loop = false;
  audioEl.dataset.loopTriggered = '';

  audioEl.ontimeupdate = function() {
    if (!soundEnabled || isGamePaused || currentBgTrack !== src) return;
    if (audioEl.dataset.loopTriggered === '1') return;
    const dur = audioEl.duration;
    if (dur && isFinite(dur) && dur > 6) {
      const remaining = dur - audioEl.currentTime;
      if (remaining <= 4.2) {
        audioEl.dataset.loopTriggered = '1';
        playBgMusic(src, 3800, true, currentTrackTargetVol);
      }
    }
  };

  audioEl.onended = function() {
    if (!soundEnabled || isGamePaused || currentBgTrack !== src) return;
    if (audioEl.dataset.loopTriggered !== '1') {
      audioEl.dataset.loopTriggered = '1';
      playBgMusic(src, 2200, true, currentTrackTargetVol);
    }
  };
}

function fadeOutAllBgMusic(durationMs) {
  if (crossfadeTimer) {
    clearInterval(crossfadeTimer);
    crossfadeTimer = null;
  }
  if (bgVolFadeTimer) {
    clearInterval(bgVolFadeTimer);
    bgVolFadeTimer = null;
  }
  clearBgLoopWatchers();
  const dur = durationMs || 2800;
  const audioA = document.getElementById('bg-audio-a');
  const audioB = document.getElementById('bg-audio-b');
  const startVolA = audioA && !audioA.paused ? audioA.volume : 0;
  const startVolB = audioB && !audioB.paused ? audioB.volume : 0;

  if (startVolA <= 0.001 && startVolB <= 0.001) {
    currentBgTrack = '';
    return;
  }

  const startTime = performance.now();

  crossfadeTimer = setInterval(function() {
    const elapsed = performance.now() - startTime;
    const progress = Math.min(1, elapsed / dur);
    const smoothOut = Math.cos(progress * Math.PI * 0.5);

    if (audioA && !audioA.paused) audioA.volume = Math.max(0, startVolA * smoothOut);
    if (audioB && !audioB.paused) audioB.volume = Math.max(0, startVolB * smoothOut);

    if (progress >= 1) {
      clearInterval(crossfadeTimer);
      crossfadeTimer = null;
      resetAudioSlotCleanly(audioA);
      resetAudioSlotCleanly(audioB);
      currentBgTrack = '';
    }
  }, 40);
}

function playBgMusic(src, customDurationMs, forceRestartLoop, customVolume) {
  if (!src) return;
  const nextTargetVol = (typeof customVolume === 'number') ? customVolume : 0.34;
  const currentEl = getActiveBgAudio();
  if (!forceRestartLoop && currentBgTrack === src && currentEl && !currentEl.paused) {
    if (Math.abs(currentTrackTargetVol - nextTargetVol) > 0.01) {
      smoothAdjustBgVolume(nextTargetVol, 900);
    }
    return;
  }

  currentTrackTargetVol = nextTargetVol;

  if (!soundEnabled || isGamePaused) {
    currentBgTrack = src;
    return;
  }

  const incomingEl = getInactiveBgAudio();
  const outgoingEl = getActiveBgAudio();
  if (!incomingEl) return;

  if (crossfadeTimer) {
    clearInterval(crossfadeTimer);
    crossfadeTimer = null;
  }
  if (bgVolFadeTimer) {
    clearInterval(bgVolFadeTimer);
    bgVolFadeTimer = null;
  }
  clearBgLoopWatchers();

  const isLoopCrossfade = Boolean(forceRestartLoop);
  const targetVol = getTargetVolumeForTrack();

  currentBgTrack = src;
  activeAudioSlot = activeAudioSlot === 'a' ? 'b' : 'a';

  incomingEl.onerror = function() {
    if (currentBgTrack === src) currentBgTrack = '';
  };
  incomingEl.muted = false;
  incomingEl.preload = 'auto';
  incomingEl.src = resolveMusicSrc(src);
  incomingEl.loop = false;
  incomingEl.currentTime = 0;
  incomingEl.volume = isLoopCrossfade ? 0.01 : targetVol;

  attachSeamlessLoopWatcher(incomingEl, src);

  const playPromise = incomingEl.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(function() {
      pendingBgTrack = src;
    });
  }

  const outStartVol = outgoingEl && !outgoingEl.paused ? outgoingEl.volume : 0;

  if (!isLoopCrossfade && outStartVol <= 0.001) {
    resetAudioSlotCleanly(outgoingEl);
    return;
  }

  const durationMs = isLoopCrossfade ? (customDurationMs || 2400) : 900;
  const stepMs = 40;
  const steps = Math.max(1, Math.floor(durationMs / stepMs));
  let step = 0;

  crossfadeTimer = setInterval(function() {
    step++;
    const progress = Math.min(1, step / steps);
    const smoothIn = Math.sin(progress * Math.PI * 0.5);
    const smoothOut = Math.cos(progress * Math.PI * 0.5);

    if (soundEnabled && !isGamePaused && isLoopCrossfade) {
      incomingEl.volume = Math.min(targetVol, targetVol * smoothIn);
    }
    if (outgoingEl && outStartVol > 0) {
      outgoingEl.volume = Math.max(0, outStartVol * smoothOut);
    }

    if (progress >= 1) {
      clearInterval(crossfadeTimer);
      crossfadeTimer = null;
      resetAudioSlotCleanly(outgoingEl);
    }
  }, stepMs);
}

function duckBgMusic(isDucked) {
  const bg = getActiveBgAudio();
  if (!bg || !soundEnabled || isGamePaused || crossfadeTimer) return;
  const baseVol = getTargetVolumeForTrack();
  bg.volume = isDucked ? baseVol * 0.22 : baseVol;
}

function startLoopSfx(src) {
  stopLoopSfx(500);
  if (!soundEnabled || isGamePaused || !src) return;
  try {
    const audio = getCachedOrNewAudio(src);
    audio.loop = true;
    audio.volume = 0.005;
    activeLoopSfx = audio;
    audio.play().catch(function() {});

    const targetVol = src.toLowerCase().includes('chirik') ? 0.26 : 0.28;
    let step = 0;
    const steps = 18;
    if (loopSfxFadeTimer) clearInterval(loopSfxFadeTimer);
    loopSfxFadeTimer = setInterval(function() {
      step++;
      const progress = Math.min(1, step / steps);
      try {
        if (activeLoopSfx === audio && soundEnabled && !isGamePaused) {
          audio.volume = targetVol * Math.sin(progress * Math.PI * 0.5);
        }
      } catch (e) {}
      if (step >= steps) {
        clearInterval(loopSfxFadeTimer);
        loopSfxFadeTimer = null;
      }
    }, 50);
  } catch (e) {}
}

function stopLoopSfx(fadeDurationMs) {
  if (loopSfxFadeTimer) {
    clearInterval(loopSfxFadeTimer);
    loopSfxFadeTimer = null;
  }
  if (!activeLoopSfx) return;
  const audio = activeLoopSfx;
  activeLoopSfx = null;

  if (!fadeDurationMs || fadeDurationMs <= 0) {
    try {
      audio.pause();
      audio.currentTime = 0;
    } catch (e) {}
    return;
  }

  const stepMs = 50;
  const steps = Math.max(1, Math.floor(fadeDurationMs / stepMs));
  const startVol = audio.volume;
  let step = 0;

  const timer = setInterval(function() {
    step++;
    const progress = Math.min(1, step / steps);
    const smoothOut = Math.cos(progress * Math.PI * 0.5);
    try {
      audio.volume = startVol * smoothOut;
    } catch (e) {}
    if (step >= steps) {
      clearInterval(timer);
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch (e) {}
    }
  }, stepMs);
}

function fadeOutOneShotSfx(durationMs) {
  if (sfxFadeTimer) {
    clearInterval(sfxFadeTimer);
    sfxFadeTimer = null;
  }
  if (!activeOneShotSfx) return;
  const audio = activeOneShotSfx;
  const dur = durationMs || 600;
  const stepMs = 45;
  const steps = Math.max(1, Math.floor(dur / stepMs));
  const startVol = audio.volume;
  let step = 0;

  sfxFadeTimer = setInterval(function() {
    step++;
    const progress = Math.min(1, step / steps);
    const smoothOut = Math.cos(progress * Math.PI * 0.5);
    try {
      audio.volume = startVol * smoothOut;
    } catch (e) {}
    if (step >= steps) {
      clearInterval(sfxFadeTimer);
      sfxFadeTimer = null;
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch (e) {}
      if (activeOneShotSfx === audio) {
        activeOneShotSfx = null;
      }
    }
  }, stepMs);
}

function startHoldAudio(src) {
  stopHoldAudio();
  if (!soundEnabled || isGamePaused || !src) return;
  try {
    const audio = getCachedOrNewAudio(src);
    audio.loop = true;
    audio.volume = 0.42;
    activeHoldAudio = audio;
    audio.play().catch(function() {});
  } catch (e) {}
}

function stopHoldAudio() {
  if (!activeHoldAudio) return;
  try {
    activeHoldAudio.pause();
    activeHoldAudio.currentTime = 0;
  } catch (e) {}
  activeHoldAudio = null;
}

function playSfx(pathOrArray, onCompleteCallback, onDurationKnown) {
  if (!pathOrArray) {
    if (typeof onCompleteCallback === 'function') onCompleteCallback();
    return;
  }

  if (!soundEnabled || isGamePaused) {
    if (typeof onCompleteCallback === 'function') onCompleteCallback();
    return;
  }

  if (Array.isArray(pathOrArray)) {
    const queue = pathOrArray.slice();
    const playNextInQueue = function(index) {
      if (index >= queue.length) {
        if (typeof onCompleteCallback === 'function') onCompleteCallback();
        return;
      }
      playSfx(queue[index], function() {
        safeTimeout(function() {
          playNextInQueue(index + 1);
        }, 120);
      });
    };
    playNextInQueue(0);
    return;
  }

  const name = pathOrArray.toLowerCase();

  if (name.includes('hazard_tick')) return playSynthEffect('hazard_tick');
  if (name.includes('hazard_tock')) return playSynthEffect('hazard_tock');
  if (name.includes('rain')) return startRainLoop();
  if (name.includes('frost_wind')) return playSynthEffect('frost_wind');
  if (name.includes('thaw_drops')) return playSynthEffect('thaw_drops');
  if (name.includes('panel_thud_triple')) {
    playSynthEffect('panel_thud');
    applySceneEffect('micro_shake');
    safeTimeout(function() {
      playSynthEffect('panel_thud');
      applySceneEffect('micro_shake');
    }, 650);
    safeTimeout(function() {
      playSynthEffect('panel_thud');
      applySceneEffect('micro_shake');
    }, 1300);
    return;
  }
  if (name.includes('panel_thud')) return playSynthEffect('panel_thud');
  if (name.includes('chime') || name.includes('system_harmony')) {
    return playSynthEffect('chime');
  }

  if (pathOrArray.endsWith('.mp3') || pathOrArray.endsWith('.wav') || pathOrArray.endsWith('.ogg')) {
    try {
      if (sfxFadeTimer) {
        clearInterval(sfxFadeTimer);
        sfxFadeTimer = null;
      }
      const isVoicemail = name.includes('voicemail');
      const isFullLevelSfx = isVoicemail ||
        name.includes('steps') ||
        name.includes('bardachok') ||
        name.includes('wipe_glass');

      const isSharpMechanicSfx = name.includes('car_won39t_start') ||
        name.includes('short_circuit') ||
        name.includes('bahnula') ||
        name.includes('truck_horn') ||
        name.includes('stone_hit') ||
        name.includes('car_signal_beep_horn');

      const sfxAudio = new Audio();
      sfxAudio.preload = 'none';
      sfxAudio.src = pathOrArray;
      sfxAudio.loop = false;
      sfxAudio.volume = isFullLevelSfx ? 0.85 : (isSharpMechanicSfx ? 0.42 : 0.55);
      activeOneShotSfx = sfxAudio;

      let durationReported = false;
      const reportDuration = function() {
        if (durationReported) return;
        if (sfxAudio.duration && isFinite(sfxAudio.duration) && sfxAudio.duration > 0) {
          durationReported = true;
          if (typeof onDurationKnown === 'function') {
            onDurationKnown(sfxAudio.duration * 1000);
          }
        }
      };

      sfxAudio.onloadedmetadata = reportDuration;
      sfxAudio.ondurationchange = reportDuration;

      let finished = false;
      const finishHandler = function() {
        if (finished) return;
        finished = true;
        if (activeOneShotSfx === sfxAudio) activeOneShotSfx = null;
        if (isVoicemail) duckBgMusic(false);
        if (typeof onCompleteCallback === 'function') onCompleteCallback();
      };

      sfxAudio.onended = finishHandler;
      sfxAudio.onerror = finishHandler;
      sfxAudio.onstalled = finishHandler;

      const playPromise = sfxAudio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise.then(reportDuration).catch(function() {
          finishHandler();
        });
      }
    } catch (e) {
      if (typeof onCompleteCallback === 'function') onCompleteCallback();
    }
  }
}

function playRoofRainDrop() {
  if (!soundEnabled || isGamePaused || !audioCtx || !rainLoopState) return;
  const now = audioCtx.currentTime;
  const dur = 0.045;
  const bufferSize = Math.floor(audioCtx.sampleRate * dur);
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);

  for (let i = 0; i < bufferSize; i++) {
    const env = Math.exp(-i / (bufferSize * 0.28));
    data[i] = (Math.random() * 2 - 1) * env;
  }

  const src = audioCtx.createBufferSource();
  src.buffer = buffer;

  const filter = audioCtx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 420 + Math.random() * 260;
  filter.Q.value = 3.2;
  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.18 + Math.random() * 0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);
  src.start(now);
}

function startRainLoop() {
  stopRainLoop();
  if (!soundEnabled || isGamePaused) return;
  initAudioContext();
  if (!audioCtx) return;
  hazardVolume = 0.04;
  const now = audioCtx.currentTime;
  const bufferSize = audioCtx.sampleRate * 4;
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.032;
    b6 = white * 0.115926;
  }
  const noise = audioCtx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 820;
  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.24, now + 0.9);
  noise.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);
  noise.start(now);
  const dropTimer = setInterval(function() {
    if (!rainLoopState || !soundEnabled || isGamePaused) return;
    playRoofRainDrop();
    if (Math.random() > 0.4) {
      setTimeout(playRoofRainDrop, 90 + Math.random() * 140);
    }
  }, 240);
  rainLoopState = {
    noise: noise,
    gain: gain,
    dropTimer: dropTimer
  };
}

function stopRainLoop() {
  if (!rainLoopState) return;
  try {
    if (rainLoopState.dropTimer) clearInterval(rainLoopState.dropTimer);
    if (rainLoopState.gain && audioCtx) {
      const now = audioCtx.currentTime;
      rainLoopState.gain.gain.setValueAtTime(rainLoopState.gain.gain.value, now);
      rainLoopState.gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    }
    const nodeToStop = rainLoopState.noise;
    setTimeout(function() {
      try { nodeToStop.stop(); } catch (e) {}
    }, 550);
  } catch (e) {}
  rainLoopState = null;
}

function playSynthEffect(type) {
  if (!soundEnabled || isGamePaused) return;
  initAudioContext();
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  if (type === 'hazard_tick' || type === 'hazard_tock') {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(type === 'hazard_tick' ? 920 : 680, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.035);
    gain.gain.setValueAtTime(hazardVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
    return;
  }
  if (type === 'panel_thud') {
    const subOsc = audioCtx.createOscillator();
    const subGain = audioCtx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(92, now);
    subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.34);
    subGain.gain.setValueAtTime(0.55, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    subOsc.connect(subGain);
    subGain.connect(audioCtx.destination);
    subOsc.start(now);
    subOsc.stop(now + 0.4);
    const bufLen = Math.floor(audioCtx.sampleRate * 0.28);
    const buf = audioCtx.createBuffer(1, bufLen, audioCtx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.22));
    }
    const noiseSrc = audioCtx.createBufferSource();
    noiseSrc.buffer = buf;
    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, now);
    lp.frequency.exponentialRampToValueAtTime(80, now + 0.25);
    const nGain = audioCtx.createGain();
    nGain.gain.setValueAtTime(0.45, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    noiseSrc.connect(lp);
    lp.connect(nGain);
    nGain.connect(audioCtx.destination);
    noiseSrc.start(now);
    return;
  }
  if (type === 'chime') {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, now);
    osc.frequency.exponentialRampToValueAtTime(792, now + 0.45);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.75);
    return;
  }
  if (type === 'sound_check') {
    const freqs = new Array(528, 660, 792);
    freqs.forEach(function(freq, i) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.001, now + i * 0.14);
      gain.gain.linearRampToValueAtTime(0.16, now + i * 0.14 + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.9);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.95);
    });
    return;
  }
  if (type === 'manifest_chord_1' || type === 'manifest_chord_2' || type === 'manifest_chord_3') {
    const chordMap = {
      manifest_chord_1: new Array(528),
      manifest_chord_2: new Array(528, 660),
      manifest_chord_3: new Array(528, 660, 792)
    };
    const freqs = chordMap[type] || new Array(528);
    freqs.forEach(function(freq, i) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.001, now + i * 0.08);
      gain.gain.linearRampToValueAtTime(0.15, now + i * 0.08 + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 1.35);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 1.4);
    });
    return;
  }
  if (type === 'breath_tone') {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 1.25);
    return;
  }
  if (type === 'frost_wind') {
    const bufferSize = Math.floor(audioCtx.sampleRate * 2.2);
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.24;
    }
    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.linearRampToValueAtTime(620, now + 1.1);
    filter.frequency.linearRampToValueAtTime(280, now + 2.2);
    filter.Q.value = 4.5;
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.6);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 2.2);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    noise.start(now);
    return;
  }
  if (type === 'thaw_drops') {
    const offsets = new Array(0, 0.45, 0.95, 1.55);
    offsets.forEach(function(offset) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980 + Math.random() * 260, now + offset);
      osc.frequency.exponentialRampToValueAtTime(1480, now + offset + 0.08);
      gain.gain.setValueAtTime(0.16, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
    });
  }
}
function clearAllTimers() {
  activeTimeouts.forEach(function(id) { clearTimeout(id); });
  activeTimeouts = new Array();
  activeIntervals.forEach(function(id) { clearInterval(id); });
  activeIntervals = new Array();
  activeRafs.forEach(function(id) { cancelAnimationFrame(id); });
  activeRafs = new Array();
  stopHazard();
  stopRainLoop();
  stopHoldAudio();
}

function safeTimeout(fn, delay) {
  const id = setTimeout(fn, delay);
  activeTimeouts.push(id);
  return id;
}

function startHazard() {
  stopHazard();
  hazardVolume = 0.24;
  const hazardEl = document.getElementById('hazard');
  if (hazardEl) hazardEl.classList.add('hazard-active');
  let tick = true;
  playSynthEffect('hazard_tick');
  hazardInterval = setInterval(function() {
    playSynthEffect(tick ? 'hazard_tick' : 'hazard_tock');
    tick = !tick;
  }, 800);
}

function stopHazard() {
  if (hazardInterval) {
    clearInterval(hazardInterval);
    hazardInterval = null;
  }
  hazardVolume = 0.24;
  const hazardEl = document.getElementById('hazard');
  if (hazardEl) hazardEl.classList.remove('hazard-active');
}

const JOURNAL_META = new Array(
  {
    id: 'note_1',
    title: 'Признание того, что заглохло',
    prompt: 'Что в моей реальной жизни давно остановилось, но я пока не решаюсь себе в этом признаться?'
  },
  {
    id: 'note_2',
    title: 'Отказ от ожидания спасателя',
    prompt: 'В какой сфере жизни я всё ещё жду, что кто-то придёт и починит всё за меня?'
  },
  {
    id: 'note_3',
    title: 'Снятие чужой вины',
    prompt: 'За что я прямо сейчас могу перестать себя винить и снять с себя чужую ответственность?'
  },
  {
    id: 'note_4',
    title: 'Главный инсайт и обещание себе',
    prompt: 'Какой главный вывод или бережное обещание себе я забираю в свою новую жизнь?'
  }
);

const DEFAULT_STATE = {
  currentScene: 'disclaimer',
  gender: 'female',
  clamp: 50,
  resource: 10,
  goal: 'путь к новой жизни и мечтам',
  goalType: 'dreams',
  artifact: 'артефакт памяти',
  hasFirstNote: false,
  startScale: null,
  endScale: null,
  completedAt: null,
  journal: new Array()
};

let gameState = loadState();
let currentStepIndex = 0;

function saveState() {
  try {
    localStorage.setItem('loop_novel_save', JSON.stringify(gameState));
  } catch (e) {}
}

function loadState() {
  try {
    const saved = localStorage.getItem('loop_novel_save');
    if (!saved) return Object.assign({}, DEFAULT_STATE, { journal: new Array() });
    const parsed = JSON.parse(saved);
    if (
      parsed.currentScene === 'ending' &&
      typeof parsed.completedAt === 'number' &&
      Date.now() - parsed.completedAt >= ONE_DAY_MS
    ) {
      localStorage.removeItem('loop_novel_save');
      return Object.assign({}, DEFAULT_STATE, { journal: new Array() });
    }
    return Object.assign({}, DEFAULT_STATE, parsed, {
      journal: Array.isArray(parsed.journal) ? parsed.journal : new Array()
    });
  } catch (e) {
    return Object.assign({}, DEFAULT_STATE, { journal: new Array() });
  }
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = String(str || '');
  return div.innerHTML;
}

function getOrderedJournalEntries() {
  const orderMap = {};
  JOURNAL_META.forEach(function(meta, idx) {
    orderMap[meta.id] = idx;
  });
  return (gameState.journal || new Array())
    .filter(function(item) {
      return item && item.answer && item.answer.trim().length > 0;
    })
    .slice()
    .sort(function(a, b) {
      const idxA = Object.prototype.hasOwnProperty.call(orderMap, a.id) ? orderMap[a.id] : 99;
      const idxB = Object.prototype.hasOwnProperty.call(orderMap, b.id) ? orderMap[b.id] : 99;
      return idxA - idxB;
    });
}

function getSkippedJournalItems() {
  const answeredIds = new Set(
    getOrderedJournalEntries().map(function(item) { return item.id; })
  );
  return JOURNAL_META.filter(function(meta) {
    return !answeredIds.has(meta.id);
  });
}

function buildEndingReflectionParts() {
  const totalNotes = getOrderedJournalEntries().length;

  if (totalNotes >= 4) {
    return {
      part1: 'Пройти через 5 стадий своего личного ада и не сломаться — это титанический труд. Ты {{заполнила|заполнил}} все 4 страницы Путевого листа, не убегая в тишину.',
      part2: 'Это значит, что сейчас у тебя достаточно внутренней опоры и честности, чтобы смотреть на свою историю открыто — даже там, где непросто. Ты {{справилась|справился}}. Ты {{живая|живой}}.'
    };
  }

  if (totalNotes === 0) {
    return {
      part1: 'Ты {{прошла|прошёл}} весь путь в тишине, не оставив ни одной записи. И это тоже важный результат. В психологии это называется сопротивлением: психика бережно закрывает двери там, где боль ещё слишком остра.',
      part2: 'Это не слабость, а твоя защита — когда нужно сначала убедиться, что здесь безопасно. Ты {{справилась|справился}}. Ты {{живая|живой}}.'
    };
  }

  return {
    part1: 'Пройти через 5 стадий своего личного ада и не сломаться — это титанический труд. Я заметила, что на некоторые вопросы ты не {{стала|стал}} отвечать — и это нормально.',
    part2: 'В психологии это называется сопротивлением: психика бережно закрывает те двери, за которыми боль ещё слишком остра. Это не слабость, а твоя защита. Ты {{справилась|справился}}. Ты {{живая|живой}}.'
  };
}

function formatText(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';
  const safeArtifact = escapeHTML(gameState.artifact || 'артефакт памяти');
  const safeGoal = escapeHTML(gameState.goal || 'путь к новой жизни и мечтам');

  let text = rawText.split('{{ARTIFACT}}').join(safeArtifact);
  text = text.split('{{GOAL}}').join(safeGoal);

  if (text.indexOf('{{ENDING_REFLECTION_PART1}}') !== -1 || text.indexOf('{{ENDING_REFLECTION_PART2}}') !== -1) {
    const parts = buildEndingReflectionParts();
    text = text.split('{{ENDING_REFLECTION_PART1}}').join(parts.part1);
    text = text.split('{{ENDING_REFLECTION_PART2}}').join(parts.part2);
  }

  const feedback1 = gameState.hasFirstNote
    ? 'Запись сохранена.'
    : 'Ты делаешь глубокий вдох.';
  text = text.split('{{JOURNAL_FEEDBACK_1}}').join(feedback1);

  const isMale = gameState.gender === 'male';
  let guard = 0;

  while (text.indexOf('{{') !== -1 && guard < 60) {
    guard++;
    const startIdx = text.lastIndexOf('{{');
    const endIdx = text.indexOf('}}', startIdx);
    if (endIdx === -1) break;
    const inside = text.slice(startIdx + 2, endIdx);
    const parts = inside.split('|');
    let replacement = inside;

    if (parts[0] === 'GOAL_CASE' && parts.length >= 4) {
      const dreamText = parts[1];
      const rescuerText = parts[2];
      const escapeText = parts[3];
      if (gameState.goalType === 'rescuer') {
        replacement = rescuerText;
      } else if (gameState.goalType === 'escape') {
        replacement = escapeText;
      } else {
        replacement = dreamText;
      }
    } else if (parts.length >= 2) {
      const femaleWord = parts[0];
      const maleWord = parts[1];
      replacement = isMale ? maleWord : femaleWord;
    }

    text = text.slice(0, startIdx) + replacement + text.slice(endIdx + 2);
  }

  text = text.split('undefined').join('').trim();
  return text;
}

function addJournalEntry(question, answer, journalId) {
  const cleanQ = formatText(question).replace(/:$/, '').trim();
  const cleanA = (answer || '').trim();
  if (!cleanA) return;
  if (journalId === 'note_1') {
    gameState.hasFirstNote = true;
  }
  const existingIndex = gameState.journal.findIndex(function(item) {
    return (journalId && item.id === journalId) || item.question === cleanQ;
  });
  if (existingIndex >= 0) {
    gameState.journal[existingIndex].id = journalId || gameState.journal[existingIndex].id || '';
    gameState.journal[existingIndex].question = cleanQ;
    gameState.journal[existingIndex].answer = cleanA;
  } else {
    gameState.journal.push({ id: journalId || '', question: cleanQ, answer: cleanA });
  }
  saveState();
}

function preloadImageSrc(src) {
  if (!src || Object.prototype.hasOwnProperty.call(preloadedImages, src)) return;
  const img = new Image();
  img.src = src;
  preloadedImages[src] = img;
}

function preloadSingleSceneImages(scene) {
  if (!scene) return;
  if (scene.img) preloadImageSrc(scene.img);
  if (Array.isArray(scene.steps)) {
    scene.steps.forEach(function(st) {
      if (st.img) preloadImageSrc(st.img);
    });
  }
}

function preloadSceneAssets(scene) {
  if (!scene || typeof STORY_SCENES === 'undefined') return;
  preloadSingleSceneImages(scene);
  if (scene.nextScene && STORY_SCENES[scene.nextScene]) {
    preloadSingleSceneImages(STORY_SCENES[scene.nextScene]);
  }
  if (Array.isArray(scene.choices)) {
    scene.choices.forEach(function(ch) {
      if (ch.next && STORY_SCENES[ch.next]) {
        preloadSingleSceneImages(STORY_SCENES[ch.next]);
      }
    });
  }
}

function updateHUD() {
  gameState.clamp = Math.max(0, Math.min(100, gameState.clamp));
  gameState.resource = Math.max(0, Math.min(100, gameState.resource));
  const clampBar = document.getElementById('clamp-bar');
  const resourceBar = document.getElementById('resource-bar');
  const clampVal = document.getElementById('clamp-val');
  const resourceVal = document.getElementById('resource-val');
  if (clampBar) clampBar.style.width = gameState.clamp + '%';
  if (resourceBar) resourceBar.style.width = gameState.resource + '%';
  if (clampVal) clampVal.textContent = gameState.clamp + '%';
  if (resourceVal) resourceVal.textContent = gameState.resource + '%';
}

function setBarsVisible(visible) {
  const barsContainer = document.querySelector('.bars');
  if (barsContainer) {
    barsContainer.style.display = visible ? 'grid' : 'none';
  }
}

function restoreSceneVisualState(sceneId) {
  const wipeCanvas = document.getElementById('wipe-canvas');
  const wipeHint = document.getElementById('wipe-hint');
  if (sceneId !== 'ch5_wipe') {
    if (wipeCanvas) {
      wipeCanvas.style.display = 'none';
      wipeCanvas.style.backdropFilter = 'none';
      wipeCanvas.style.webkitBackdropFilter = 'none';
    }
    if (wipeHint) wipeHint.style.display = 'none';
  }

  const existingModal = document.getElementById('journal-modal');
  if (existingModal) existingModal.remove();

  const existingPause = document.getElementById('pause-modal');
  if (existingPause) existingPause.remove();
  isGamePaused = false;

  const bgEl = document.getElementById('bg-image');
  if (bgEl) {
    bgEl.style.filter = '';
  }

  const restartBtn = document.getElementById('restart-btn');
  if (restartBtn) {
    restartBtn.classList.remove('gold-lit');
  }

  if (
    sceneId === 'disclaimer' ||
    sceneId === 'start' ||
    sceneId === 'prologue_1' ||
    sceneId === 'prologue_2' ||
    sceneId === 'ch5_step_out' ||
    sceneId === 'ending_journal' ||
    sceneId === 'ending'
  ) {
    setBarsVisible(false);
  } else {
    setBarsVisible(true);
    updateHUD();
  }
  if (sceneId && (sceneId.startsWith('ch5_') || sceneId.startsWith('ending'))) {
    document.body.classList.add('light-mode');
  } else {
    document.body.classList.remove('light-mode');
  }
}

function setBackgroundImage(imgSrc, onReady) {
  const bgEl = document.getElementById('bg-image');
  if (!bgEl) {
    if (typeof onReady === 'function') onReady();
    return;
  }
  if (!imgSrc) {
    bgEl.style.opacity = '0';
    if (typeof onReady === 'function') onReady();
    return;
  }
  const cached = preloadedImages[imgSrc];
  if (cached && cached.complete && cached.naturalWidth > 0) {
    bgEl.style.backgroundImage = "url('" + encodeURI(imgSrc) + "')";
    bgEl.style.opacity = '0.9';
    if (typeof onReady === 'function') onReady();
    return;
  }
  const tester = new Image();
  tester.onload = function() {
    preloadedImages[imgSrc] = tester;
    bgEl.style.backgroundImage = "url('" + encodeURI(imgSrc) + "')";
    bgEl.style.opacity = '0.9';
    if (typeof onReady === 'function') onReady();
  };
  tester.onerror = function() {
    bgEl.style.opacity = '0';
    if (typeof onReady === 'function') onReady();
  };
  tester.src = imgSrc;
}

function applySceneEffect(effectName) {
  if (!effectName) return;
  const frost = document.getElementById('frost');
  const fx = document.getElementById('fx-layer');
  const bgStage = document.getElementById('bg-stage');

  switch (effectName) {
    case 'hide_bars':
      setBarsVisible(false);
      break;
    case 'show_bars':
      setBarsVisible(true);
      updateHUD();
      break;
    case 'reset_start':
      setBarsVisible(false);
      if (frost) {
        frost.style.opacity = '0';
        frost.style.backdropFilter = 'none';
        frost.style.webkitBackdropFilter = 'none';
        frost.style.boxShadow = '';
        frost.className = 'frost-overlay';
      }
      if (fx) fx.className = 'fx-layer';
      break;
    case 'smoke_on':
      if (fx) fx.className = 'fx-layer fx-smoke';
      break;
    case 'smoke_off':
      if (fx) fx.className = 'fx-layer';
      break;
    case 'glovebox_on':
      if (fx) fx.className = 'fx-layer fx-glovebox';
      break;
    case 'glovebox_off':
      if (fx) fx.className = 'fx-layer';
      break;
    case 'vignette_60':
      if (frost) {
        frost.className = 'frost-overlay vignette-60';
        frost.style.opacity = '0.6';
      }
      break;
    case 'vignette_90':
      if (frost) {
        frost.className = 'frost-overlay vignette-dark';
        frost.style.opacity = '0.94';
      }
      break;
    case 'vignette_100':
      if (frost) {
        frost.className = 'frost-overlay vignette-dark';
        frost.style.opacity = '1';
      }
      break;
    case 'vignette_clear':
      if (frost) {
        frost.className = 'frost-overlay';
        frost.style.opacity = '0';
      }
      break;
    case 'steam_burst':
      if (fx) fx.className = 'fx-layer fx-steam';
      if (frost) {
        frost.className = 'frost-overlay rage-pulse';
        frost.style.opacity = '1';
      }
      if (bgStage) {
        bgStage.classList.remove('shake');
        void bgStage.offsetWidth;
        bgStage.classList.add('shake');
      }
      gameState.clamp = 100;
      updateHUD();
      break;
    case 'steam_clear':
      if (fx) fx.className = 'fx-layer';
      if (frost) {
        frost.className = 'frost-overlay';
        frost.style.opacity = '0';
      }
      gameState.clamp = 50;
      updateHUD();
      break;
    case 'micro_shake':
      if (bgStage) {
        bgStage.classList.remove('shake');
        void bgStage.offsetWidth;
        bgStage.classList.add('shake');
      }
      break;
    case 'glass_hit':
      if (bgStage) {
        bgStage.classList.remove('shake');
        void bgStage.offsetWidth;
        bgStage.classList.add('shake');
      }
      if (frost) {
        frost.className = 'frost-overlay rage-pulse';
        frost.style.opacity = '1';
      }
      gameState.clamp = 75;
      updateHUD();
      break;
    case 'suppression_blackout':
      if (frost) {
        frost.className = 'frost-overlay vignette-dark';
        frost.style.opacity = '1';
      }
      break;
    case 'restore_rage':
      if (frost) {
        frost.className = 'frost-overlay rage-pulse';
        frost.style.opacity = '1';
      }
      break;
    case 'stop_rage':
      if (frost) {
        frost.className = 'frost-overlay';
        frost.style.opacity = '0';
      }
      break;
    case 'shock_blackout':
      if (bgStage) {
        bgStage.classList.remove('shake');
        void bgStage.offsetWidth;
        bgStage.classList.add('shake');
      }
      if (frost) {
        frost.className = 'frost-overlay vignette-dark';
        frost.style.opacity = '1';
      }
      gameState.clamp = 100;
      updateHUD();
      break;
    case 'restore_ch3':
      if (frost) {
        frost.className = 'frost-overlay';
        frost.style.opacity = '0';
      }
      gameState.clamp = 55;
      updateHUD();
      break;
    case 'freeze_screen':
      if (frost) {
        frost.className = 'frost-overlay';
        frost.style.opacity = '1';
        frost.style.backdropFilter = 'blur(6px)';
        frost.style.webkitBackdropFilter = 'blur(6px)';
      }
      break;
    case 'snow_trap':
      if (frost) {
        frost.className = 'frost-overlay snow-blind';
        frost.style.opacity = '1';
      }
      break;
    case 'thaw_screen':
      if (frost) {
        frost.className = 'frost-overlay';
        frost.style.backdropFilter = 'none';
        frost.style.webkitBackdropFilter = 'none';
        frost.style.boxShadow = 'inset 0 0 95px 40px rgba(246, 194, 107, 0.45)';
        frost.style.opacity = '0.85';
      }
      break;
    case 'dawn_glow':
      document.body.classList.add('light-mode');
      if (frost) {
        frost.style.opacity = '0';
        frost.style.backdropFilter = 'none';
        frost.style.webkitBackdropFilter = 'none';
      }
      break;
    case 'step_outside':
      document.body.classList.add('light-mode');
      setBarsVisible(false);
      break;
    case 'white_light':
      document.body.classList.add('light-mode');
      setBarsVisible(false);
      break;
  }
}

function goToScene(sceneId, onSceneReady) {
  if (typeof STORY_SCENES === 'undefined' || !Object.prototype.hasOwnProperty.call(STORY_SCENES, sceneId)) {
    if (typeof onSceneReady === 'function') onSceneReady();
    return;
  }
  lockTransitionBriefly(420);
  clearAllTimers();
  fadeOutOneShotSfx(300);
  restoreSceneVisualState(sceneId);
  const browserHelpEl = document.getElementById('browser-help');
  if (browserHelpEl) {
    browserHelpEl.open = false;
    browserHelpEl.style.display = (sceneId === 'disclaimer') ? 'block' : 'none';
  }

  gameState.currentScene = sceneId;

  if (sceneId === 'ending' && !gameState.completedAt) {
    gameState.completedAt = Date.now();
  }
  currentStepIndex = 0;
  const scene = STORY_SCENES[sceneId];
  preloadSceneAssets(scene);
  if (NEXT_MUSIC_MAP[sceneId]) {
    preloadMusicInBackground(NEXT_MUSIC_MAP[sceneId]);
  }
  if (typeof scene.setClamp === 'number') gameState.clamp = scene.setClamp;
  if (typeof scene.setResource === 'number') gameState.resource = scene.setResource;
  if (typeof scene.clampDelta === 'number') gameState.clamp += scene.clampDelta;
  if (typeof scene.resourceDelta === 'number') gameState.resource += scene.resourceDelta;
  updateHUD();
  saveState();
  const chapterEl = document.getElementById('chapter-title');
  if (chapterEl) chapterEl.textContent = formatText(scene.chapter || '');
  if (scene.fadeOutMusic) {
    fadeOutAllBgMusic(scene.fadeOutDurationMs || 2800);
  } else if (scene.sound) {
    playBgMusic(scene.sound, scene.soundFadeInMs || 0, false, scene.soundVolume);
  }
  if (scene.loopSfx) startLoopSfx(scene.loopSfx);
  if (scene.stopLoopSfx) stopLoopSfx(2600);
  if (scene.sfx) playSfx(scene.sfx);
  if (scene.effect) applySceneEffect(scene.effect);
  if (scene.fadeBgOut) {
    setBackgroundImage('');
  } else if (scene.img !== undefined) {
    setBackgroundImage(scene.img);
  }
  renderCurrentStep();
  if (typeof onSceneReady === 'function') {
    onSceneReady();
  }
}

function createTextChunk(rawText, isAuthorBox, authorPromptText, hasSoundCheck) {
  const card = document.createElement('div');
  card.className = 'text-chunk';
  if (rawText) {
    if (isAuthorBox) {
      const box = document.createElement('div');
      box.className = 'voice-msg';
      box.innerHTML = wrapParagraphs(formatText(rawText));
      if (hasSoundCheck) {
        const testBtn = document.createElement('button');
        testBtn.type = 'button';
        testBtn.className = 'sound-test-btn';
        testBtn.textContent = '🔊 Проверить звук';
        testBtn.addEventListener('click', function(e) {
          e.stopPropagation();
          initAudioContext();
          if (!soundEnabled) {
            soundEnabled = true;
            const st = document.getElementById('sound-toggle');
            if (st) st.textContent = 'Звук: ВКЛ';
          }
          playSynthEffect('sound_check');
        });
        box.appendChild(testBtn);
      }
      card.appendChild(box);
    } else {
      const wrapper = document.createElement('div');
      wrapper.innerHTML = wrapParagraphs(formatText(rawText));
      card.appendChild(wrapper);
    }
  }
  if (authorPromptText) {
    const promptBox = document.createElement('div');
    promptBox.className = 'voice-msg';
    promptBox.innerHTML = wrapParagraphs(formatText(authorPromptText));
    card.appendChild(promptBox);
  }
  return card;
}

function getDelayDuration(delayProp) {
  if (typeof delayProp === 'number' && delayProp > 0) {
    return delayProp;
  }
  if (delayProp === true) return 4000;
  return 0;
}

function applyButtonFillDelay(buttonOrContainer, delayMs) {
  if (!buttonOrContainer || !delayMs || delayMs <= 0) return;
  const buttons = buttonOrContainer.tagName === 'BUTTON'
    ? new Array(buttonOrContainer)
    : Array.from(buttonOrContainer.querySelectorAll('button.btn'));
  buttons.forEach(function(btn) {
    btn.style.setProperty('--fill-duration', (delayMs / 1000) + 's');
    btn.classList.add('btn-filling');
    safeTimeout(function() {
      btn.classList.remove('btn-filling');
    }, delayMs);
  });
}

function renderDisclaimerSlider(scene, textContainer, choicesContainer) {
  const slides = scene.slides || new Array();
  let slideIdx = 0;
  const card = document.createElement('div');
  card.className = 'text-chunk disclaimer-slider';

  if (scene.sliderTitle) {
    const mainTitle = document.createElement('div');
    mainTitle.className = 'slider-main-title';
    mainTitle.textContent = scene.sliderTitle;
    card.appendChild(mainTitle);
  }

  const header = document.createElement('div');
  header.className = 'slider-header';
  const titleEl = document.createElement('span');
  const countEl = document.createElement('span');
  countEl.className = 'slider-count';
  header.appendChild(titleEl);
  header.appendChild(countEl);

  const bodyEl = document.createElement('div');
  bodyEl.className = 'slider-body';

  const range = document.createElement('input');
  range.type = 'range';
  range.className = 'slider-range';
  range.min = '0';
  range.max = String(slides.length - 1);
  range.step = '1';
  range.value = '0';

  const navRow = document.createElement('div');
  navRow.className = 'slider-nav';
  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'slider-nav-btn';
  prevBtn.textContent = '← Назад';

  const dotsWrap = document.createElement('div');
  dotsWrap.className = 'slider-dots';
  const dotEls = slides.map(function(_, i) {
    const d = document.createElement('span');
    d.className = 'slider-dot' + (i === 0 ? ' active' : '');
    dotsWrap.appendChild(d);
    return d;
  });

  const nextSlideBtn = document.createElement('button');
  nextSlideBtn.type = 'button';
  nextSlideBtn.className = 'slider-nav-btn';
  nextSlideBtn.textContent = 'Далее →';

  navRow.appendChild(prevBtn);
  navRow.appendChild(dotsWrap);
  navRow.appendChild(nextSlideBtn);

  card.appendChild(header);
  card.appendChild(bodyEl);
  card.appendChild(range);
  card.appendChild(navRow);

  textContainer.innerHTML = '';
  textContainer.appendChild(card);

  renderChoices(scene, choicesContainer);
  const confirmBtn = choicesContainer.querySelector('button.btn');
  if (confirmBtn) {
    confirmBtn.style.display = 'none';
  }

  let confirmActivated = false;
  const updateSlide = function(newIdx) {
    slideIdx = Math.max(0, Math.min(slides.length - 1, newIdx));
    const current = slides[slideIdx];
    titleEl.textContent = current.title;
    countEl.textContent = (slideIdx + 1) + ' / ' + slides.length;
    bodyEl.textContent = current.text;
    range.value = String(slideIdx);
    prevBtn.disabled = slideIdx === 0;
    nextSlideBtn.disabled = slideIdx === slides.length - 1;
    dotEls.forEach(function(dot, i) {
      if (i === slideIdx) dot.classList.add('active');
      else dot.classList.remove('active');
    });
    if (slideIdx === slides.length - 1 && confirmBtn && !confirmActivated) {
      confirmActivated = true;
      confirmBtn.style.display = 'block';
      applyButtonFillDelay(confirmBtn, 3000);
    }
  };

  range.addEventListener('input', function() {
    updateSlide(Number(range.value));
  });
  prevBtn.addEventListener('click', function() {
    updateSlide(slideIdx - 1);
  });
  nextSlideBtn.addEventListener('click', function() {
    updateSlide(slideIdx + 1);
  });
  updateSlide(0);
}

function renderCurrentStep() {
  const scene = STORY_SCENES[gameState.currentScene];
  const textContainer = document.getElementById('story-text');
  const choicesContainer = document.getElementById('choices');
  if (!textContainer || !choicesContainer) return;
  choicesContainer.innerHTML = '';
  try {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e) {}

  if (Array.isArray(scene.slides) && scene.slides.length > 0) {
    renderDisclaimerSlider(scene, textContainer, choicesContainer);
    return;
  }

  if (Array.isArray(scene.steps) && scene.steps.length > 0) {
    const step = scene.steps[currentStepIndex] || {};
    if (step.img !== undefined) setBackgroundImage(step.img);
    if (step.fadeOutMusic) {
      fadeOutAllBgMusic(step.fadeOutDurationMs || 2800);
    } else if (step.sound) {
      playBgMusic(step.sound, step.soundFadeInMs || 0, false, step.soundVolume);
    }
    if (step.fadeOutSfx) fadeOutOneShotSfx(800);
    if (step.loopSfx) startLoopSfx(step.loopSfx);
    if (step.stopLoopSfx) stopLoopSfx(2600);
    if (step.effect) applySceneEffect(step.effect);

    if (typeof step.setClamp === 'number' || typeof step.setResource === 'number') {
      if (typeof step.setClamp === 'number') gameState.clamp = step.setClamp;
      if (typeof step.setResource === 'number') gameState.resource = step.setResource;
      updateHUD();
      saveState();
    }

    duckBgMusic(!!step.isVoice);
    const rawStepText = (gameState.gender === 'male' && step.maleText)
      ? step.maleText
      : (step.text || scene.text || '');

    const hasMoreSteps = currentStepIndex < scene.steps.length - 1;
    const stepDelayMs = getDelayDuration(step.reflectiveDelay);
    const goNextStep = function() {
      if (isTransitionLocked) return;
      lockTransitionBriefly(420);
      if (step.btnSfx) playSfx(step.btnSfx);
      if (step.btnSound) playBgMusic(step.btnSound, step.btnSoundFadeInMs || 0, false, step.btnSoundVolume);
      currentStepIndex++;
      renderCurrentStep();
    };

    textContainer.innerHTML = '';
    if (rawStepText || step.authorPrompt) {
      textContainer.appendChild(
        createTextChunk(
          rawStepText,
          Boolean(step.isAuthor),
          step.authorPrompt,
          Boolean(step.soundCheckBtn)
        )
      );
    }

    if (hasMoreSteps) {
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'btn next-step-btn';
      nextBtn.textContent = formatText(step.btnText || 'Далее');
      nextBtn.onclick = goNextStep;
      choicesContainer.appendChild(nextBtn);

      if (step.waitForVoice && step.sfx) {
        if (!soundEnabled) {
          nextBtn.style.display = 'block';
          return;
        }
        nextBtn.style.display = 'none';
        const fallbackMs = step.reflectiveDelay || 9000;
        let revealed = false;
        const revealBtn = function() {
          if (revealed) return;
          revealed = true;
          nextBtn.style.display = 'block';
          nextBtn.style.animation = 'chunkFade 0.45s ease';
        };

        let safetyTimer = safeTimeout(revealBtn, fallbackMs + 2500);
        playSfx(
          step.sfx,
          function() {
            clearTimeout(safetyTimer);
            revealBtn();
          },
          function(realDurationMs) {
            if (revealed || !realDurationMs || realDurationMs <= 0) return;
            clearTimeout(safetyTimer);
            safetyTimer = safeTimeout(revealBtn, realDurationMs + 1500);
          }
        );
      } else {
        if (step.sfx) playSfx(step.sfx);
        applyButtonFillDelay(nextBtn, stepDelayMs);
      }
      return;
    }

    if (step.sfx) playSfx(step.sfx);
    const endDelayMs = stepDelayMs || getDelayDuration(scene.reflectiveDelay);
    if (scene.practice) {
      renderPractice(scene, choicesContainer);
      applyButtonFillDelay(choicesContainer, endDelayMs);
      return;
    }
    renderChoices(scene, choicesContainer);
    applyButtonFillDelay(choicesContainer, endDelayMs);
    if (scene.showShareFooter) {
      renderShareFooter(choicesContainer);
    }
    if (gameState.currentScene === 'ending') {
      const restartBtn = document.getElementById('restart-btn');
      if (restartBtn) restartBtn.classList.add('gold-lit');
    }
    return;
  }

  duckBgMusic(!!scene.isVoice);
  const rawText = (gameState.gender === 'male' && scene.maleText)
    ? scene.maleText
    : (scene.text || '');
  textContainer.innerHTML = '';
  if (rawText || scene.authorPrompt) {
    textContainer.appendChild(
      createTextChunk(rawText, Boolean(scene.isAuthor), scene.authorPrompt, false)
    );
  }
  const sceneDelayMs = getDelayDuration(scene.reflectiveDelay);
  if (scene.practice) {
    renderPractice(scene, choicesContainer);
    applyButtonFillDelay(choicesContainer, sceneDelayMs);
    return;
  }
  renderChoices(scene, choicesContainer);
  applyButtonFillDelay(choicesContainer, sceneDelayMs);
  if (scene.showShareFooter) {
    renderShareFooter(choicesContainer);
  }
}
function wrapParagraphs(htmlOrText) {
  if (!htmlOrText || typeof htmlOrText !== 'string') return '';
  const lt = String.fromCharCode(60);
  const gt = String.fromCharCode(62);
  const trimmed = htmlOrText.trim();
  if (trimmed.startsWith(lt)) return htmlOrText;
  const openTag = lt + 'p' + gt;
  const closeTag = lt + '/p' + gt;
  const lines = htmlOrText.split('\n');
  const result = new Array();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.length > 0) {
      result.push(openTag + line + closeTag);
    }
  }
  return result.join('');
}

function showComingSoonToast(message) {
  const existing = document.querySelector('.coming-soon-toast');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.className = 'coming-soon-toast';
  toast.textContent = message;
  document.body.appendChild(toast);
  safeTimeout(function() {
    toast.remove();
  }, 4500);
}

function openExternalUrl(url) {
  const fullUrl = url.startsWith('http') ? url : ['https:', '', url].join('/');
  const tg = getTelegramWebApp();
  try {
    if (tg) {
      if (fullUrl.indexOf('t.me/') !== -1 && typeof tg.openTelegramLink === 'function') {
        tg.openTelegramLink(fullUrl);
        return;
      }
      if (typeof tg.openLink === 'function') {
        tg.openLink(fullUrl);
        return;
      }
    }
  } catch (e) {}

  try {
    const opened = window.open(fullUrl, '_blank', 'noopener,noreferrer');
    if (!opened) {
      window.location.href = fullUrl;
    }
  } catch (e) {
    window.location.href = fullUrl;
  }
}

function getSharePayload() {
  const shareTitle = 'Сквозь туман. Интерактивный путь через кризис';
  const shareText = formatText('Я {{прошла|прошел}} психологический тренажёр «Сквозь туман. Интерактивный путь через кризис». Попробуй пройти свой маршрут или загляни в канал автора за новыми играми: @psychologist_is_inside');
  return { url: SITE_URL, title: shareTitle, text: shareText };
}

function sharePublicArtifact(platform) {
  const p = getSharePayload();
  const encodedUrl = encodeURIComponent(p.url);
  const encodedText = encodeURIComponent(p.text);

  if (platform === 'copy') {
    const fullText = p.text + ' ' + p.url;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(fullText).then(function() {
        showComingSoonToast('Текст и ссылка на игру скопированы! 💛');
      }).catch(function() {
        showComingSoonToast('Ссылка на игру: ' + p.url);
      });
    } else {
      showComingSoonToast('Ссылка на игру: ' + p.url);
    }
    return;
  }

  if (platform === 'tg') {
    const tgShareBase = ['https:', '', 't.me', 'share', 'url'].join('/');
    openExternalUrl(tgShareBase + '?url=' + encodedUrl + '&text=' + encodedText);
    return;
  }
  if (platform === 'vk') {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(p.text).catch(function() {});
    }
    showComingSoonToast('Текст рекомендации скопирован — вставьте его в пост ВК 💛');
    const vkShareBase = ['https:', '', 'vk.com', 'share.php'].join('/');
    openExternalUrl(vkShareBase + '?url=' + encodedUrl);
    return;
  }
  if (platform === 'ok') {
    const okShareBase = ['https:', '', 'connect.ok.ru', 'offer'].join('/');
    openExternalUrl(okShareBase + '?url=' + encodedUrl + '&title=' + encodeURIComponent(p.title) + '&description=' + encodedText);
  }
}

function createSvgIcon(pathD, isStroke) {
  const ns = ['http:', '', 'www.w3.org', '2000', 'svg'].join('/');
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('viewBox', '0 0 24 24');
  if (isStroke) {
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', '9');
    rect.setAttribute('y', '9');
    rect.setAttribute('width', '13');
    rect.setAttribute('height', '13');
    rect.setAttribute('rx', '2');
    rect.setAttribute('ry', '2');
    svg.appendChild(rect);
  } else {
    svg.setAttribute('fill', 'currentColor');
  }
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', pathD);
  svg.appendChild(path);
  return svg;
}

function renderShareFooter(container) {
  const footer = document.createElement('div');
  footer.className = 'share-footer';
  const label = document.createElement('div');
  label.className = 'share-footer-title';
  label.textContent = 'Поделиться ссылкой на игру (без личных записей):';
  footer.appendChild(label);

  const row = document.createElement('div');
  row.className = 'share-icons';
  const items = new Array(
    {
      id: 'tg',
      title: 'Поделиться в Telegram',
      d: 'M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z',
      stroke: false
    },
    {
      id: 'vk',
      title: 'Поделиться ВКонтакте',
      d: 'M15.07 2H8.93C3.33 2 2 3.33 2 8.93v6.14C2 20.67 3.33 22 8.93 22h6.14c5.6 0 6.93-1.33 6.93-6.93V8.93C22 3.33 20.67 2 15.07 2zm3.08 14.27h-1.46c-.55 0-.72-.44-1.71-1.44-.86-.83-1.24-.94-1.46-.94-.3 0-.38.08-.38.47v1.31c0 .35-.11.56-1.04.56-1.54 0-3.25-.93-4.45-2.66-1.81-2.54-2.31-4.45-2.31-4.84 0-.21.08-.41.47-.41h1.46c.35 0 .48.16.62.53.68 1.97 1.82 3.69 2.29 3.69.18 0 .26-.08.26-.52v-2.03c-.06-.99-.58-1.08-.58-1.43 0-.17.14-.34.37-.34h2.29c.31 0 .42.16.42.51v2.74c0 .31.14.42.22.42.18 0 .32-.11.65-.44 1.01-1.13 1.73-2.87 1.73-2.87.1-.21.26-.41.61-.41h1.46c.44 0 .54.23.44.51-.18.85-1.91 3.29-1.91 3.29-.15.24-.21.35 0 .62.14.2.62.61.94.98.59.67 1.04 1.23 1.16 1.62.13.38-.07.58-.45.58z',
      stroke: false
    },
    {
      id: 'ok',
      title: 'Поделиться в Одноклассниках',
      d: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3.6c1.99 0 3.6 1.61 3.6 3.6s-1.61 3.6-3.6 3.6-3.6-1.61-3.6-3.6 1.61-3.6 3.6-3.6zm0 5.4c.99 0 1.8-.81 1.8-1.8S12.99 7.4 12 7.4s-1.8.81-1.8 1.8.81 1.8 1.8 1.8zm3.74 3.45c-.74.47-1.66.77-2.64.88l2.44 2.44c.35.35.35.92 0 1.27-.18.18-.41.26-.64.26s-.46-.09-.64-.26L12 16.78l-2.26 2.26c-.35.35-.92.35-1.27 0-.35-.35-.35-.92 0-1.27l2.44-2.44c-.98-.11-1.9-.41-2.64-.88-.42-.27-.55-.82-.28-1.24.27-.42.82-.55 1.24-.28 1.66 1.05 3.88 1.05 5.54 0 .42-.27.97-.14 1.24.28.27.42.14.97-.27 1.24z',
      stroke: false
    },
    {
      id: 'copy',
      title: 'Скопировать текст и ссылку',
      d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
      stroke: true
    }
  );
  items.forEach(function(item) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'share-icon-btn';
    btn.title = item.title;
    btn.setAttribute('aria-label', item.title);
    btn.appendChild(createSvgIcon(item.d, item.stroke));
    btn.onclick = function() {
      sharePublicArtifact(item.id);
    };
    row.appendChild(btn);
  });
  footer.appendChild(row);
  container.appendChild(footer);
}

function renderChoices(scene, container) {
  if (!Array.isArray(scene.choices)) return;
  const totalNotes = getOrderedJournalEntries().length;
  const skippedCount = getSkippedJournalItems().length;

  scene.choices.forEach(function(choice) {
    if (choice.showIfHasNotes && totalNotes === 0) return;
    if (choice.showIfHasSkips && skippedCount === 0) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn' + (choice.highlight ? ' gold-lit' : '');
    btn.textContent = formatText(choice.text);
    btn.onclick = function() {
      if (isTransitionLocked) return;
      initAudioContext();
      if (choice.gender) gameState.gender = choice.gender;
      if (choice.goal) gameState.goal = choice.goal;
      if (choice.goalType) gameState.goalType = choice.goalType;
      if (typeof choice.clamp === 'number') gameState.clamp += choice.clamp;
      if (typeof choice.resource === 'number') gameState.resource += choice.resource;
      if (choice.fadeOutMusic) fadeOutAllBgMusic(2800);
      else if (choice.sound) playBgMusic(choice.sound, choice.soundFadeInMs || 0, false, choice.soundVolume);
      if (choice.effect) applySceneEffect(choice.effect);
      if (choice.downloadCard) {
        openCardModal('personal');
        return;
      }
      if (choice.downloadResistanceCard) {
        openCardModal('resistance');
        return;
      }
      if (choice.openChannel) {
        openExternalUrl(CHANNEL_URL);
        return;
      }
      if (choice.openDonate) {
        openExternalUrl(DONATE_URL);
        return;
      }
      if (choice.comingSoon) {
        showComingSoonToast(choice.comingSoon);
        return;
      }
      if (choice.url) {
        openExternalUrl(choice.url);
        return;
      }
      if (choice.reset) {
        resetFullGame();
        return;
      }
      if (choice.next) {
        goToScene(choice.next);
        if (choice.sfx) playSfx(choice.sfx);
      } else if (choice.sfx) {
        playSfx(choice.sfx);
      }
    };
    container.appendChild(btn);
  });
}

function triggerDawnWave(stepNumber) {
  const wave = document.createElement('div');
  wave.className = 'dawn-wave-burst';
  document.body.appendChild(wave);
  safeTimeout(function() {
    if (wave.parentNode) wave.parentNode.removeChild(wave);
  }, 1450);

  const bgEl = document.getElementById('bg-image');
  if (bgEl) {
    const brightness = 1 + stepNumber * 0.03;
    const saturate = 1 + stepNumber * 0.05;
    bgEl.style.filter = 'brightness(' + brightness.toFixed(2) + ') saturate(' + saturate.toFixed(2) + ')';
  }
}

function buildProgressDotsRow(totalCount, currentIdx) {
  const row = document.createElement('div');
  row.className = 'progress-dots-row';
  for (let i = 0; i < totalCount; i++) {
    const dot = document.createElement('span');
    dot.className = 'prog-dot';
    if (i < currentIdx) dot.classList.add('done');
    else if (i === currentIdx) dot.classList.add('current');
    row.appendChild(dot);
  }
  return row;
}

function buildScaleGridElement(initialValue, onSelect) {
  const box = document.createElement('div');
  box.className = 'scale-box';

  const display = document.createElement('div');
  display.className = 'scale-value-display';
  display.textContent = typeof initialValue === 'number'
    ? 'Выбрано: ' + initialValue + ' из 10'
    : 'Нажми на деление от 1 до 10';
  box.appendChild(display);

  const strip = document.createElement('div');
  strip.className = 'scale-strip';
  const segments = new Array();

  const updateVisualSelection = function(val) {
    segments.forEach(function(seg, idx) {
      const segNum = idx + 1;
      seg.classList.remove('selected', 'filled', 'filled-mid', 'filled-high');
      if (typeof val === 'number' && segNum <= val) {
        if (val <= 3) seg.classList.add('filled');
        else if (val <= 7) seg.classList.add('filled-mid');
        else seg.classList.add('filled-high');
      }
      if (segNum === val) {
        seg.classList.add('selected');
      }
    });
  };

  for (let n = 1; n <= 10; n++) {
    const seg = document.createElement('button');
    seg.type = 'button';
    seg.className = 'scale-seg';
    seg.textContent = String(n);
    seg.onclick = function() {
      display.textContent = 'Выбрано: ' + n + ' из 10';
      updateVisualSelection(n);
      onSelect(n);
    };
    segments.push(seg);
    strip.appendChild(seg);
  }

  if (typeof initialValue === 'number') {
    updateVisualSelection(initialValue);
  }

  const legend = document.createElement('div');
  legend.className = 'scale-legend';
  const leftSpan = document.createElement('span');
  leftSpan.textContent = '1 — спокойно';
  const rightSpan = document.createElement('span');
  rightSpan.textContent = '10 — невыносимо тяжело';
  legend.appendChild(leftSpan);
  legend.appendChild(rightSpan);

  box.appendChild(strip);
  box.appendChild(legend);
  return box;
}

function buildScaleReflectionData(startVal, endVal) {
  const s = typeof startVal === 'number' ? startVal : null;
  const e = typeof endVal === 'number' ? endVal : 1;
  const deltaLine = s !== null
    ? 'Было ' + s + ' из 10  →  Стало ' + e + ' из 10'
    : 'Состояние сейчас: ' + e + ' из 10';

  if (s === null || e < s) {
    return {
      deltaLine: deltaLine,
      mainText: s !== null
        ? 'Напряжение снизилось (с ' + s + ' до ' + e + '). Твоя нервная система приняла этот путь: тело получило сигнал, что острая фаза позади, и начало отпускать зажим. Обрати внимание на это ощущение лёгкости или тепла в груди и животе — запомни его как свою внутреннюю точку опоры, в которую ты теперь умеешь возвращаться.'
        : 'Ты {{отметила|отметил}} своё состояние (' + e + ' из 10). Обрати внимание на ощущения в груди и животе — запомни эту точку опоры в настоящем моменте.',
      supportText: ''
    };
  }

  if (e === s) {
    return {
      deltaLine: deltaLine,
      mainText: 'Уровень напряжения не изменился (' + e + ' из 10). И это абсолютно нормальный результат. Глубокие кризисы не рассасываются за 40 минут — сейчас твоя психика просто прикоснулась к сложной теме и бережно удерживает привычный уровень защиты, чтобы не перегрузить тебя. Сам факт, что ты {{прошла|прошёл}} этот маршрут до конца и не {{сбежала|сбежал}} — уже важный сдвиг.',
      supportText: ''
    };
  }

  const selfCareAction = gameState.gender === 'male'
    ? 'выйди на свежий воздух или сделай лёгкую разминку, поговори с тем, кому доверяешь.'
    : 'укутайся в плед или поговори с тем, кому доверяешь.';

  return {
    deltaLine: deltaLine,
    mainText: 'Напряжение выросло (с ' + s + ' до ' + e + '). Не пугайся этого — с психикой так бывает, когда эмоциональное оцепенение начинает таять, и ты впервые за долгое время разрешаешь себе по-настоящему почувствовать боль или злость. Это не откат, а разморозка чувств. Прямо сейчас не спеши бежать в дела: сделай ещё пару медленных выдохов, умойся прохладной водой, ' + selfCareAction,
    supportText: 'Если чувствуешь, что поднимается слишком много и справляться в одиночку тяжело — не оставайся с этим один на один: поговори с близким человеком, обратись к психологу или позвони на круглосуточную горячую линию психологической помощи (в РФ: <a href="tel:88003334434" style="color:#fde68a;text-decoration:underline;">8-800-333-44-34</a> или <a href="tel:112" style="color:#fde68a;text-decoration:underline;">112</a>).'
  };
}

function renderJournalInputBlock(scene, container) {
  const input = document.createElement('textarea');
  input.className = 'rage-textarea';
  input.placeholder = formatText(scene.placeholder || 'Можно написать здесь или сразу идти дальше...');
  container.appendChild(input);

  const softLimit = 220;
  const counter = document.createElement('div');
  counter.className = 'journal-counter';
  counter.textContent = '0 / ' + softLimit;
  container.appendChild(counter);

  input.addEventListener('input', function() {
    const len = input.value.length;
    if (len <= softLimit) {
      counter.className = 'journal-counter';
      counter.textContent = len + ' / ' + softLimit;
    } else {
      counter.className = 'journal-counter over-limit';
      counter.textContent = len + ' знаков — для себя пиши сколько угодно 💛 На открытку поместятся первые ' + softLimit + ' знаков.';
    }
  });

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn next-step-btn';
  btn.textContent = formatText(scene.btnNextText || 'Далее');
  btn.onclick = function() {
    if (isTransitionLocked) return;
    const val = input.value.trim();
    if (val) {
      addJournalEntry(scene.journalQuestion || 'Запись в Путевом листе', val, scene.journalId);
    } else if (scene.journalId === 'note_1') {
      gameState.hasFirstNote = false;
      saveState();
    }
    goToScene(scene.nextScene);
  };
  container.appendChild(btn);
}

function renderPractice(scene, container) {
  const type = scene.practice;

  if (type === 'start_scale') {
    const choicesWrap = document.createElement('div');
    choicesWrap.className = 'choices';
    choicesWrap.style.display = typeof gameState.startScale === 'number' ? 'flex' : 'none';
    renderChoices(scene, choicesWrap);

    const scaleEl = buildScaleGridElement(gameState.startScale, function(val) {
      gameState.startScale = val;
      saveState();
      choicesWrap.style.display = 'flex';
    });

    container.appendChild(scaleEl);
    container.appendChild(choicesWrap);
    return;
  }

  if (type === 'end_scale_journal') {
    const textContainer = document.getElementById('story-text');

    const showFinalJournalStep = function() {
      if (textContainer) {
        textContainer.innerHTML = '';
        textContainer.appendChild(
          createTextChunk(
            'Запись в Путевой лист: какой главный инсайт или обещание себе ты забираешь в свою новую жизнь?',
            true,
            null,
            false
          )
        );
      }
      container.innerHTML = '';
      renderJournalInputBlock(scene, container);
    };

    const showScaleReflectionStep = function(endVal) {
      const info = buildScaleReflectionData(gameState.startScale, endVal);
      if (textContainer) {
        textContainer.innerHTML = '';
        const chunk = document.createElement('div');
        chunk.className = 'text-chunk';

        const deltaBox = document.createElement('div');
        deltaBox.className = 'scale-delta-badge';
        deltaBox.textContent = info.deltaLine;
        chunk.appendChild(deltaBox);

        const voice = document.createElement('div');
        voice.className = 'voice-msg';
        voice.innerHTML = wrapParagraphs(formatText(info.mainText));
        chunk.appendChild(voice);

        textContainer.appendChild(chunk);
      }

      container.innerHTML = '';
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'btn next-step-btn';
      nextBtn.textContent = 'Понятно';
      nextBtn.onclick = function() {
        if (isTransitionLocked) return;
        lockTransitionBriefly(420);
        if (info.supportText) {
          if (textContainer) {
            textContainer.innerHTML = '';
            textContainer.appendChild(createTextChunk(info.supportText, true, null, false));
          }
          container.innerHTML = '';
          const supportNextBtn = document.createElement('button');
          supportNextBtn.type = 'button';
          supportNextBtn.className = 'btn next-step-btn';
          supportNextBtn.textContent = 'Далее';
          supportNextBtn.onclick = showFinalJournalStep;
          container.appendChild(supportNextBtn);
        } else {
          showFinalJournalStep();
        }
      };
      container.appendChild(nextBtn);
    };

    let autoTransitionScheduled = false;
    const scaleEl = buildScaleGridElement(
      typeof gameState.endScale === 'number' ? gameState.endScale : null,
      function(val) {
        if (autoTransitionScheduled) return;
        autoTransitionScheduled = true;
        gameState.endScale = val;
        saveState();
        safeTimeout(function() {
          showScaleReflectionStep(val);
        }, 550);
      }
    );

    container.appendChild(scaleEl);
    return;
  }

  if (type === 'journal_entry') {
    renderJournalInputBlock(scene, container);
    return;
  }

  if (type === 'grounding') {
    const tasks = new Array(
      {
        label: 'ВКЛЮЧИТЬ АВАРИЙКУ',
        img: 'img/tuman.jpg',
        msg: 'Палец нажимает на треугольную кнопку, и салон начинает ритмично озаряться тусклым оранжевым светом. Тик-так, тик-так — время снова обретает ритм.',
        authorMsg: '',
        action: function() { startHazard(); }
      },
      {
        label: 'ПРОВЕСТИ РУКОЙ ПО ОБШИВКЕ СИДЕНЬЯ',
        img: 'img/tuman.jpg',
        msg: 'Пальцы чувствуют жесткую, грубую, слегка шероховатую ткань, и рука теплеет от трения. Реальность становится осязаемой, пока ладонь скользит по обшивке кресла.',
        authorMsg: 'А ты прямо сейчас, в реальности, проведи ладонью по своей одежде, пледу или коленям. Почувствуй фактуру ткани и тепло под рукой — реальность здесь, её можно потрогать.',
        action: null
      },
      {
        label: 'ПОСЛУШАТЬ СТУК КАПЕЛЬ',
        img: 'img/tuman.jpg',
        msg: 'Сверху по металлической крыше салона мерно стучит дождь: кап, кап, кап. Этот звук отделяет тебя от пугающей тишины снаружи — ты в безопасности.',
        authorMsg: '',
        action: function() { startRainLoop(); }
      },
      {
        label: 'СДЕЛАТЬ ГЛОТОК ВОДЫ',
        img: 'img/tuman.jpg',
        msg: 'В кармане водительской дверцы рука нащупывает бутылку воды — прохладный глоток освежает пересохшее горло и помогает сделать первый глубокий выдох.',
        authorMsg: 'Протяни руку к своему стакану с водой, который ты {{поставила|поставил}} рядом в начале пути, и сделай один медленный прохладный глоток. Почувствуй, как вода освежает горло, и сделай спокойный выдох.',
        action: null
      }
    );
    const textContainer = document.getElementById('story-text');
    let taskIdx = 0;

    const renderCurrentGroundingStep = function() {
      container.innerHTML = '';
      const task = tasks[taskIdx];
      container.appendChild(buildProgressDotsRow(tasks.length, taskIdx));

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn';
      btn.textContent = task.label;
      btn.onclick = function() {
        if (isTransitionLocked) return;
        lockTransitionBriefly(420);
        if (task.img) setBackgroundImage(task.img);
        if (task.action) task.action();
        if (textContainer) {
          textContainer.innerHTML = '';
          textContainer.appendChild(createTextChunk(task.msg, false, task.authorMsg, false));
        }
        container.innerHTML = '';
        container.appendChild(buildProgressDotsRow(tasks.length, taskIdx + 1));

        if (taskIdx < tasks.length - 1) {
          const continueBtn = document.createElement('button');
          continueBtn.type = 'button';
          continueBtn.className = 'btn next-step-btn';
          continueBtn.textContent = 'Далее';
          continueBtn.onclick = function() {
            if (isTransitionLocked) return;
            lockTransitionBriefly(420);
            taskIdx++;
            renderCurrentGroundingStep();
          };
          container.appendChild(continueBtn);
        } else {
          const exitGroundingBtn = document.createElement('button');
          exitGroundingBtn.type = 'button';
          exitGroundingBtn.className = 'btn next-step-btn';
          exitGroundingBtn.textContent = 'Я в теле. Осмотреться в салоне';
          exitGroundingBtn.onclick = function() {
            if (isTransitionLocked) return;
            stopRainLoop();
            stopHazard();
            goToScene('ch1_exit');
          };
          container.appendChild(exitGroundingBtn);
        }
      };
      container.appendChild(btn);
    };

    renderCurrentGroundingStep();
    return;
  }

  if (type === 'muscle_hold') {
    const holdBtn = document.createElement('button');
    holdBtn.type = 'button';
    holdBtn.className = 'btn hold-btn';
    holdBtn.oncontextmenu = function() { return false; };
    const labelSpan = document.createElement('span');
    labelSpan.className = 'hold-label';
    labelSpan.textContent = 'УДЕРЖИВАЙ: СЖАТЬ (8 СЕК)';
    holdBtn.appendChild(labelSpan);
    container.appendChild(holdBtn);
    let rafId = null;
    let startTime = 0;
    let isHolding = false;
    let isDone = false;
    const totalMs = 8000;
    const updateProgress = function(now) {
      if (!isHolding || isDone) return;
      const elapsed = now - startTime;
      const pct = Math.min(100, (elapsed / totalMs) * 100);
      const sec = Math.min(8, elapsed / 1000).toFixed(1);
      holdBtn.style.background = 'linear-gradient(90deg, rgba(236, 201, 75, 0.72) ' + pct + '%, rgba(68, 22, 22, 0.78) ' + pct + '%)';
      labelSpan.textContent = 'ДЕРЖИ НАПРЯЖЕНИЕ... ' + sec + ' / 8.0 сек';
      if (elapsed >= totalMs) {
        isDone = true;
        isHolding = false;
        stopHoldAudio();
        holdBtn.className = 'btn completed';
        holdBtn.style.background = '';
        labelSpan.textContent = 'ОТПУСТИ! ВЫДОХНИ!';
        applySceneEffect('micro_shake');
        safeTimeout(function() {
          goToScene('ch2_exit');
        }, 1200);
        return;
      }
      rafId = requestAnimationFrame(updateProgress);
      activeRafs.push(rafId);
    };
    const startHold = function(e) {
      if (e && e.cancelable) e.preventDefault();
      if (isDone || isHolding) return;
      isHolding = true;
      startTime = performance.now();
      if (scene.holdSfx) startHoldAudio(scene.holdSfx);
      rafId = requestAnimationFrame(updateProgress);
      activeRafs.push(rafId);
    };
    const cancelHold = function() {
      if (isDone || !isHolding) return;
      isHolding = false;
      stopHoldAudio();
      if (rafId) cancelAnimationFrame(rafId);
      holdBtn.style.background = '';
      labelSpan.textContent = 'СОРВАЛОСЬ. НАЖМИ И ДЕРЖИ 8 СЕК';
    };
    holdBtn.addEventListener('pointerdown', startHold);
    holdBtn.addEventListener('pointerup', cancelHold);
    holdBtn.addEventListener('pointerleave', cancelHold);
    holdBtn.addEventListener('pointercancel', cancelHold);
    return;
  }

  if (type === 'rage_write') {
    const textarea = document.createElement('textarea');
    textarea.className = 'rage-textarea';
    textarea.placeholder = 'Выпиши всё без цензуры! Это нигде не сохранится и разлетится в пыль...';
    container.appendChild(textarea);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn hold-btn';
    btn.textContent = 'ПРОКРИЧАТЬ НАКОПИВШЕЕСЯ';
    btn.onclick = function() {
      const text = textarea.value.trim() || 'ВСЯ МОЯ ЗЛОСТЬ И БОЛЬ!';
      applySceneEffect('micro_shake');
      const stage = document.createElement('div');
      stage.className = 'shatter-stage';
      const words = text.split(/\s+/).filter(function(w) { return w.trim().length > 0; });
      words.forEach(function(w) {
        const span = document.createElement('span');
        span.className = 'shard-word';
        span.textContent = w;
        stage.appendChild(span);
      });
      textarea.replaceWith(stage);
      btn.disabled = true;
      requestAnimationFrame(function() {
        requestAnimationFrame(function() {
          const shards = stage.querySelectorAll('.shard-word');
          shards.forEach(function(s) {
            const angle = Math.random() * Math.PI * 2;
            const dist = 140 + Math.random() * 200;
            const rx = Math.cos(angle) * dist;
            const ry = Math.sin(angle) * dist - 40;
            const rot = (Math.random() - 0.5) * 320;
            s.style.transform = 'translate3d(' + rx.toFixed(1) + 'px, ' + ry.toFixed(1) + 'px, 0) rotate(' + rot.toFixed(0) + 'deg) scale(0.45)';
            s.style.opacity = '0';
            s.style.filter = 'blur(3px)';
          });
          stage.style.opacity = '0';
        });
      });
      safeTimeout(function() {
        goToScene('ch2_exit');
      }, 1500);
    };
    container.appendChild(btn);
    return;
  }

  if (type === 'artifact_input') {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'artifact-input';
    input.placeholder = 'Напиши название вещи (например: кольцо, ключ, фото, письмо, ошейник)...';
    container.appendChild(input);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn next-step-btn';
    btn.textContent = 'Достать из шкатулки';
    btn.onclick = function() {
      if (isTransitionLocked) return;
      const val = input.value.trim();
      gameState.artifact = val ? val : 'артефакт памяти';
      saveState();
      goToScene(scene.nextScene || 'ch3_toggles');
    };
    container.appendChild(btn);
    return;
  }

  if (type === 'toggles') {
    const items = new Array(
      {
        title: 'Решения других людей',
        correct: 'down',
        hint: 'Можешь ли ты силой мысли заставить другого человека принять нужное решение? Опусти рычаг вниз — сними с себя этот груз.'
      },
      {
        title: 'Моё дыхание и положение тела прямо сейчас',
        correct: 'up',
        hint: 'Твоё тело и твоё дыхание принадлежат только тебе. Подними рычаг вверх — верни себе эту опору.'
      },
      {
        title: 'Тот факт, что машина заглохла и мотор мертв',
        correct: 'down',
        hint: 'То, что уже сломалось и остановилось, не оживить усилием воли. Опусти рычаг вниз — признай этот факт.'
      },
      {
        title: 'Поведение и настроение других людей',
        correct: 'down',
        hint: 'Чужие эмоции и поступки находятся за пределами твоих границ. Опусти рычаг вниз — оставь другим их чувства.'
      },
      {
        title: 'Моё решение — сидеть в этой петле или искать выход',
        correct: 'up',
        hint: 'Выбор следующего шага всегда остаётся за тобой. Подними рычаг вверх.'
      }
    );
    let toggleIdx = 0;

    const renderCurrentToggle = function() {
      container.innerHTML = '';
      if (toggleIdx >= items.length) {
        goToScene('ch3_exit');
        return;
      }

      const item = items[toggleIdx];
      const card = document.createElement('div');
      card.className = 'toggle-card';

      card.appendChild(buildProgressDotsRow(items.length, toggleIdx));

      const title = document.createElement('div');
      title.className = 'toggle-title';
      title.textContent = item.title;
      card.appendChild(title);

      const row = document.createElement('div');
      row.className = 'toggle-row';
      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 't-btn';
      upBtn.textContent = '▲ ВВЕРХ (Мой контроль)';
      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 't-btn';
      downBtn.textContent = '▼ ВНИЗ (Вне контроля)';

      const hintBox = document.createElement('div');
      hintBox.className = 'toggle-hint-msg';
      hintBox.style.display = 'none';

      let locked = false;
      const advanceNext = function() {
        if (locked) return;
        locked = true;
        hintBox.style.display = 'none';
        safeTimeout(function() {
          toggleIdx++;
          renderCurrentToggle();
        }, 550);
      };

      const showErrorHint = function(btnEl) {
        btnEl.style.borderColor = '#f56565';
        hintBox.textContent = item.hint;
        hintBox.style.display = 'block';
        safeTimeout(function() { btnEl.style.borderColor = ''; }, 550);
      };

      upBtn.onclick = function() {
        if (locked) return;
        if (item.correct === 'up') {
          upBtn.className = 't-btn active-up';
          downBtn.className = 't-btn';
          advanceNext();
        } else {
          showErrorHint(upBtn);
        }
      };

      downBtn.onclick = function() {
        if (locked) return;
        if (item.correct === 'down') {
          downBtn.className = 't-btn active-down';
          upBtn.className = 't-btn';
          advanceNext();
        } else {
          showErrorHint(downBtn);
        }
      };

      row.appendChild(upBtn);
      row.appendChild(downBtn);
      card.appendChild(row);
      card.appendChild(hintBox);
      container.appendChild(card);
    };

    renderCurrentToggle();
    return;
  }

  if (type === 'breathing') {
    const box = document.createElement('div');
    box.className = 'breath-box';

    const square = document.createElement('div');
    square.className = 'breath-square';
    square.textContent = 'НАЖМИ ЧТОБЫ НАЧАТЬ';

    const dotsWrap = document.createElement('div');
    dotsWrap.className = 'breath-dots-bottom';
    dotsWrap.appendChild(buildProgressDotsRow(3, 0));

    box.appendChild(square);
    box.appendChild(dotsWrap);
    container.appendChild(box);
    let started = false;
    square.onclick = function() {
      if (started) return;
      started = true;
      const phases = new Array(
        { label: 'ВДОХ (4с)', scale: 1.24, shadow: '0 0 28px rgba(99, 179, 237, 0.7)' },
        { label: 'ЗАДЕРЖКА (4с)', scale: 1.24, shadow: '0 0 36px rgba(236, 201, 75, 0.7)' },
        { label: 'ВЫДОХ (4с)', scale: 0.92, shadow: '0 0 12px rgba(99, 179, 237, 0.3)' },
        { label: 'ТИШИНА (4с)', scale: 0.92, shadow: 'none' }
      );
      let cycle = 1;
      let phaseIdx = 0;
      const runPhase = function() {
        if (cycle > 3) {
          dotsWrap.innerHTML = '';
          dotsWrap.appendChild(buildProgressDotsRow(3, 3));
          square.textContent = 'ТЕПЛО ВЕРНУЛОСЬ';
          square.style.transform = 'scale(1)';
          safeTimeout(function() {
            goToScene('ch4_thermos');
          }, 1500);
          return;
        }
        const p = phases[phaseIdx];
        square.textContent = p.label;
        square.style.transform = 'scale(' + p.scale + ')';
        square.style.boxShadow = p.shadow;
        playSynthEffect('breath_tone');
        phaseIdx++;
        if (phaseIdx >= phases.length) {
          phaseIdx = 0;
          const frost = document.getElementById('frost');
          if (frost) {
            const blurLeft = Math.max(0, 6 - cycle * 2);
            const blurVal = blurLeft > 0 ? 'blur(' + blurLeft + 'px)' : 'none';
            frost.style.backdropFilter = blurVal;
            frost.style.webkitBackdropFilter = blurVal;
          }
          dotsWrap.innerHTML = '';
          dotsWrap.appendChild(buildProgressDotsRow(3, cycle));
          cycle++;
        }
        safeTimeout(runPhase, 4000);
      };
      runPhase();
    };
    return;
  }

  if (type === 'wipe_glass') {
    const canvas = document.getElementById('wipe-canvas');
    const hint = document.getElementById('wipe-hint');
    let buttonShown = false;
    const revealProceedButton = function() {
      if (buttonShown || container.querySelector('.wipe-fallback-btn')) return;
      buttonShown = true;
      if (hint) hint.style.display = 'none';
      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'btn gold-lit wipe-fallback-btn';
      actionBtn.textContent = 'Впустить свет и продолжить';
      actionBtn.addEventListener('click', function() {
        if (isTransitionLocked) return;
        if (canvas) {
          canvas.onpointerdown = null;
          canvas.onpointermove = null;
          canvas.onpointerup = null;
          canvas.onpointercancel = null;
          canvas.style.backdropFilter = 'none';
          canvas.style.webkitBackdropFilter = 'none';
          canvas.style.opacity = '0';
          safeTimeout(function() {
            canvas.style.display = 'none';
            goToScene(scene.nextScene || 'ch5_after_wipe');
          }, 800);
        } else {
          goToScene(scene.nextScene || 'ch5_after_wipe');
        }
      });
      container.appendChild(actionBtn);
    };

    safeTimeout(revealProceedButton, 18000);

    if (!canvas) {
      revealProceedButton();
      return;
    }
    canvas.style.display = 'block';
    canvas.style.opacity = '1';
    canvas.style.backdropFilter = 'blur(14px)';
    canvas.style.webkitBackdropFilter = 'blur(14px)';
    if (hint) hint.style.display = 'block';
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width || Math.min(window.innerWidth, 520);
    canvas.height = rect.height || window.innerHeight;
    const ctx = canvas.getContext('2d');
    ctx.globalCompositeOperation = 'source-over';
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, 'rgba(220, 232, 238, 0.90)');
    grad.addColorStop(1, 'rgba(185, 205, 215, 0.92)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const gridCols = 20;
    const gridRows = 30;
    const clearedCells = new Set();
    const totalCells = gridCols * gridRows;
    const markClearedArea = function(x, y, radius) {
      const effR = radius * 0.85;
      const cellW = canvas.width / gridCols;
      const cellH = canvas.height / gridRows;
      const minC = Math.max(0, Math.floor((x - effR) / cellW));
      const maxC = Math.min(gridCols - 1, Math.floor((x + effR) / cellW));
      const minR = Math.max(0, Math.floor((y - effR) / cellH));
      const maxR = Math.min(gridRows - 1, Math.floor((y + effR) / cellH));
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          clearedCells.add(r * gridCols + c);
        }
      }
      const ratio = clearedCells.size / totalCells;
      const blurRemaining = Math.max(0, 14 * (1 - ratio / 0.55));
      canvas.style.backdropFilter = blurRemaining > 0.5 ? 'blur(' + blurRemaining.toFixed(1) + 'px)' : 'none';
      canvas.style.webkitBackdropFilter = canvas.style.backdropFilter;

      if (!buttonShown && ratio >= 0.55) {
        safeTimeout(revealProceedButton, 1200);
      }
    };
    let isDrawing = false;
    let wipeSoundPlayed = false;
    const eraseAt = function(clientX, clientY) {
      if (!wipeSoundPlayed) {
        wipeSoundPlayed = true;
        playSfx('sound/wipe_glass.mp3');
      }
      const b = canvas.getBoundingClientRect();
      const x = clientX - b.left;
      const y = clientY - b.top;
      const radius = 44;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      markClearedArea(x, y, radius);
    };
    canvas.onpointerdown = function(e) {
      isDrawing = true;
      eraseAt(e.clientX, e.clientY);
    };
    canvas.onpointermove = function(e) {
      if (!isDrawing) return;
      eraseAt(e.clientX, e.clientY);
    };
    canvas.onpointerup = function() { isDrawing = false; };
    canvas.onpointercancel = function() { isDrawing = false; };
    return;
  }

  if (type === 'manifest') {
    gameState.clamp = 0;
    gameState.resource = 100;
    updateHUD();
    saveState();
    const phrases = new Array(
      'Я БЛАГОДАРЮ ЭТУ МАШИНУ И ЭТО ПРОШЛОЕ ЗА ВСЁ, ЧТО БЫЛО.',
      'МНЕ ЖАЛЬ, ЧТО ВСЁ СЛОМАЛОСЬ, НО Я БОЛЬШЕ В ЭТОМ НЕ {{ВИНОВАТА|ВИНОВАТ}}.',
      'Я БЕРУ СВОЙ ОПЫТ, ОСТАВЛЯЮ БОЛЬ И ВЫБИРАЮ ЖИТЬ.'
    );
    let phraseIdx = 0;

    const renderCurrentManifestPhrase = function() {
      container.innerHTML = '';
      if (phraseIdx >= phrases.length) {
        container.appendChild(buildProgressDotsRow(phrases.length, phrases.length));
        const doorBtn = document.createElement('button');
        doorBtn.type = 'button';
        doorBtn.className = 'btn next-step-btn gold-lit';
        doorBtn.textContent = 'Открыть дверь и шагнуть в новую жизнь';
        doorBtn.onclick = function() {
          if (isTransitionLocked) return;
          goToScene('ch5_step_out');
        };
        container.appendChild(doorBtn);
        return;
      }

      const card = document.createElement('div');
      card.className = 'manifest-phrase-card';
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');

      card.appendChild(buildProgressDotsRow(phrases.length, phraseIdx));

      const textEl = document.createElement('div');
      textEl.className = 'manifest-phrase-text';
      textEl.textContent = formatText(phrases[phraseIdx]);
      card.appendChild(textEl);

      const hintEl = document.createElement('div');
      hintEl.className = 'manifest-tap-hint';
      hintEl.style.display = 'none';
      card.appendChild(hintEl);

      let lit = false;
      card.onclick = function() {
        if (lit) return;
        lit = true;
        const stepNum = phraseIdx + 1;
        card.classList.add('lit');
        hintEl.textContent = '✓ Принято сердцем';
        hintEl.style.display = 'block';
        playSynthEffect('manifest_chord_' + stepNum);
        triggerDawnWave(stepNum);

        safeTimeout(function() {
          phraseIdx++;
          renderCurrentManifestPhrase();
        }, 1250);
      };

      container.appendChild(card);
    };

    renderCurrentManifestPhrase();
  }
}

function truncateCardAnswer(str, maxChars) {
  const clean = String(str || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  const cut = clean.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxChars * 0.65 ? cut.slice(0, lastSpace) : cut) + '…';
}

function drawCardFrame(ctx, bgImg, fallbackColors, borderColor) {
  if (bgImg && bgImg.naturalWidth > 0) {
    const scale = Math.max(1080 / bgImg.naturalWidth, 1920 / bgImg.naturalHeight);
    const w = bgImg.naturalWidth * scale;
    const h = bgImg.naturalHeight * scale;
    ctx.drawImage(bgImg, (1080 - w) / 2, (1920 - h) / 2, w, h);
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, 1920);
    g.addColorStop(0, fallbackColors[0]);
    g.addColorStop(0.5, fallbackColors[1]);
    g.addColorStop(1, fallbackColors[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1080, 1920);
  }
  ctx.fillStyle = 'rgba(18, 14, 10, 0.66)';
  ctx.fillRect(60, 75, 960, 1770);
  ctx.strokeStyle = borderColor || 'rgba(246, 194, 107, 0.65)';
  ctx.lineWidth = 3;
  ctx.strokeRect(60, 75, 960, 1770);
}

function buildCleanJournalCanvas(bgImg) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  const colors = new Array('#3b2d1f', '#8c5a2b', '#261b12');
  drawCardFrame(ctx, bgImg, colors, 'rgba(246, 194, 107, 0.65)');
  const dateStr = new Date().toLocaleDateString('ru-RU');
  ctx.fillStyle = 'rgba(246, 194, 107, 0.16)';
  ctx.fillRect(110, 102, 860, 44);
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 21px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ПРОЙДЕНО • РЕСУРС 100% • ' + dateStr, 540, 131, 820);
  ctx.fillStyle = '#f6c26b';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText('ПУТЕВОЙ ЛИСТ МАРШРУТА', 540, 210, 860);
  ctx.fillStyle = '#fde68a';
  ctx.font = '26px sans-serif';
  const safeSymbol = truncateCardAnswer(gameState.artifact || 'артефакт памяти', 46);
  ctx.fillText('Символ пути: ' + safeSymbol, 540, 265, 860);
  ctx.fillStyle = 'rgba(246, 194, 107, 0.14)';
  ctx.fillRect(110, 300, 860, 114);
  ctx.strokeStyle = 'rgba(246, 194, 107, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(110, 300, 860, 114);
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('Личный Ресурс: 100%   •   Зажим: 0%', 540, 348, 820);
  ctx.fillStyle = '#fde68a';
  ctx.font = '23px sans-serif';
  const startGoal = truncateCardAnswer(gameState.goal ? gameState.goal : 'путь к новой жизни и мечтам', 48);
  ctx.fillText('Точка старта: ' + startGoal, 540, 390, 820);
  const entries = getOrderedJournalEntries().slice(0, 4).map(function(entry) {
    return {
      question: entry.question,
      answer: truncateCardAnswer(entry.answer, 220)
    };
  });
  const totalChars = entries.reduce(function(sum, e) {
    return sum + e.question.length + e.answer.length;
  }, 0);
  let qFont = 26;
  let aFont = 24;
  let qLine = 34;
  let aLine = 32;
  let gapAfter = 28;
  if (totalChars > 720) {
    qFont = 21;
    aFont = 19;
    qLine = 27;
    aLine = 25;
    gapAfter = 18;
  } else if (totalChars > 480) {
    qFont = 23;
    aFont = 21;
    qLine = 30;
    aLine = 28;
    gapAfter = 22;
  }
  ctx.textAlign = 'left';
  let y = 468;
  const maxY = 1690;
  const textMaxWidth = 840;
  entries.forEach(function(entry, idx) {
    if (y >= maxY) return;
    ctx.fillStyle = '#f6c26b';
    ctx.font = 'bold ' + qFont + 'px sans-serif';
    y = wrapCanvasText(ctx, (idx + 1) + '. ' + entry.question + ':', 115, y, textMaxWidth, qLine, maxY);
    y += 4;
    ctx.fillStyle = '#fdf6e9';
    ctx.font = aFont + 'px sans-serif';
    y = wrapCanvasText(ctx, entry.answer, 115, y, textMaxWidth, aLine, maxY);
    y += gapAfter;
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 23px sans-serif';
  ctx.fillText('Telegram автора: @psychologist_is_inside', 540, 1756, 860);
  ctx.fillStyle = 'rgba(253, 246, 233, 0.8)';
  ctx.font = '21px sans-serif';
  ctx.fillText('СКВОЗЬ ТУМАН • ' + SITE_DISPLAY_HOST, 540, 1796, 860);
  return canvas;
}

function buildResistanceCardCanvas(bgImg) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  const colors = new Array('#1e2629', '#38464d', '#14191c');
  drawCardFrame(ctx, bgImg, colors, 'rgba(144, 205, 244, 0.55)');
  const dateStr = new Date().toLocaleDateString('ru-RU');
  ctx.fillStyle = 'rgba(144, 205, 244, 0.16)';
  ctx.fillRect(110, 102, 860, 44);
  ctx.fillStyle = '#bee3f8';
  ctx.font = 'bold 21px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('БЕРЕЖНАЯ ЗАЩИТА ПСИХИКИ • ' + dateStr, 540, 131, 820);
  ctx.fillStyle = '#90cdf4';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText('КАРТА МОЕГО СОПРОТИВЛЕНИЯ', 540, 210, 860);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '25px sans-serif';
  ctx.fillText('Темы, которые психика пока оставила за закрытой дверью:', 540, 265, 860);
  ctx.textAlign = 'left';
  let y = 335;
  const maxY = 1665;
  const skipped = getSkippedJournalItems();
  skipped.forEach(function(item, idx) {
    if (y >= maxY) return;
    ctx.fillStyle = '#90cdf4';
    ctx.font = 'bold 27px sans-serif';
    y = wrapCanvasText(ctx, (idx + 1) + '. ' + item.title, 115, y, 840, 36, maxY);
    y += 6;
    ctx.fillStyle = '#cbd5e0';
    ctx.font = '24px sans-serif';
    y = wrapCanvasText(ctx, 'Вопрос для возвращения: «' + item.prompt + '»', 115, y, 840, 34, maxY);
    y += 30;
  });
  if (y < maxY - 120) {
    y+= 16;
ctx.fillStyle = 'rgba(144, 205, 244, 0.14)';
ctx.fillRect(110, y, 860, 175);
ctx.strokeStyle = 'rgba(144, 205, 244, 0.35)';
ctx.lineWidth = 2;
ctx.strokeRect(110, y, 860, 175);
ctx.fillStyle = '#fefcbf';
ctx.font = '24px sans-serif';
wrapCanvasText(
ctx,
'Сопротивление — это не ошибка и не слабость. Это сигнал, что здесь пока нужна особая нежность к себе. Ты можешь вернуться к этим вопросам позже, когда почувствуешь опору.',
135,
y + 44,
810,
34,
maxY
);
}
ctx.textAlign = 'center';
ctx.fillStyle = '#bee3f8';
ctx.font = 'bold 23px sans-serif';
ctx.fillText('Telegram автора: @psychologist_is_inside', 540, 1756, 860);
ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
ctx.font = '21px sans-serif';
ctx.fillText('СКВОЗЬ ТУМАН • ' + SITE_DISPLAY_HOST, 540, 1796, 860);
return canvas;
}
function buildCardPlainText(cardMode) {
const dateStr = new Date().toLocaleDateString('ru-RU');
if (cardMode === 'resistance') {
const skipped = getSkippedJournalItems();
const lines = new Array(
'КАРТА МОЕГО СОПРОТИВЛЕНИЯ • ' + dateStr,
'Темы, которые психика пока оставила за закрытой дверью:'
);
skipped.forEach(function(item, idx) {
lines.push((idx + 1) + '. ' + item.title + ': «' + item.prompt + '»');
});
return lines.join('\n');
}
const lines = new Array(
'ПУТЕВОЙ ЛИСТ МАРШРУТА «СКВОЗЬ ТУМАН» • ' + dateStr,
'Символ пути: ' + (gameState.artifact || 'артефакт памяти'),
'Личный Ресурс: 100% • Зажим: 0%'
);
getOrderedJournalEntries().forEach(function(entry, idx) {
lines.push((idx + 1) + '. ' + entry.question + ': ' + entry.answer);
});
return lines.join('\n');
}
function triggerFallbackLinkDownload(blob, fileName) {
try {
const blobUrl = URL.createObjectURL(blob);
const link = document.createElement('a');
link.href = blobUrl;
link.download = fileName;
link.style.display = 'none';
document.body.appendChild(link);
link.click();
safeTimeout(function() {
if (link.parentNode) document.body.removeChild(link);
URL.revokeObjectURL(blobUrl);
}, 2500);
showComingSoonToast('Если файл не сохранился автоматически — нажми «📸 Скрыть кнопки (для скриншота)» 💛');
} catch (e) {
showComingSoonToast('Нажми «📸 Скрыть кнопки (для скриншота)» и сделай снимок экрана 💛');
}
}
function downloadCardCanvas(canvas, customFileName) {
const fileName = customFileName || 'skvoz_tuman_karta.png';
if (typeof canvas.toBlob !== 'function') {
showComingSoonToast('Нажми «📸 Скрыть кнопки (для скриншота)» и сделай снимок экрана 💛');
return;
}
canvas.toBlob(function(blob) {
if (!blob) {
showComingSoonToast('Нажми «📸 Скрыть кнопки (для скриншота)» 💛');
return;
}
try {
if (typeof File === 'function' && navigator.share && navigator.canShare) {
const fileObj = new File([blob], fileName, { type: 'image/png' });
if (navigator.canShare({ files: [fileObj] })) {
navigator.share({
files: [fileObj],
title: 'Сквозь туман'
}).catch(function(err) {
if (!err || err.name !== 'AbortError') {
triggerFallbackLinkDownload(blob, fileName);
}
});
return;
}
}
} catch (e) {}
triggerFallbackLinkDownload(blob, fileName);
}, 'image/png');
}
function openCardModal(mode) {
const cardMode = mode || 'personal';
const existing = document.getElementById('journal-modal');
if (existing) existing.remove();
const overlay = document.createElement('div');
overlay.id = 'journal-modal';
overlay.style.cssText = 'position:fixed;inset:0;z-index:100;background:rgba(0,0,0,0.95);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:14px;overflow-y:auto;';
const previewImg = document.createElement('img');
previewImg.alt = cardMode === 'resistance' ? 'Карта моего сопротивления' : 'Путевой лист маршрута';
previewImg.style.cssText = 'max-height:62vh;width:auto;max-width:100%;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,0.8);border:1px solid rgba(246,194,107,0.45);display:block;transition:max-height 0.3s ease;';
const renderByMode = function(bgImg) {
if (cardMode === 'resistance') return buildResistanceCardCanvas(bgImg);
return buildCleanJournalCanvas(bgImg);
};
let activeCanvas = renderByMode(null);
previewImg.src = activeCanvas.toDataURL('image/png');
const bgSrc = cardMode === 'resistance' ? 'img/obochina1.jpg' : 'img/horizon.jpg';
const fileName = cardMode === 'resistance' ? 'карта_сопротивления.png' : 'putevoy_list.png';
const tryApplyPhotoBg = function(bgImg) {
try {
const photoCanvas = renderByMode(bgImg);
const url = photoCanvas.toDataURL('image/png');
activeCanvas = photoCanvas;
previewImg.src = url;
} catch (e) {}
};
const cachedBg = preloadedImages[bgSrc];
if (cachedBg && cachedBg.complete && cachedBg.naturalWidth > 0) {
tryApplyPhotoBg(cachedBg);
} else {
const bgLoader = new Image();
bgLoader.onload = function() {
preloadedImages[bgSrc] = bgLoader;
tryApplyPhotoBg(bgLoader);
};
bgLoader.src = bgSrc;
}
const hintText = document.createElement('div');
hintText.style.cssText = 'font-size:12.5px;color:#fde68a;margin-top:10px;text-align:center;opacity:0.95;max-width:420px;line-height:1.45;';
hintText.textContent = 'Это твоя личная карта. Нажми «📥 Скачать карточку» или «📸 Скрыть кнопки (для скриншота)», чтобы сохранить снимок в Галерею 💛';
const btnRow = document.createElement('div');
btnRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;width:100%;max-width:440px;';
const screenshotModeBtn = document.createElement('button');
screenshotModeBtn.type = 'button';
screenshotModeBtn.className = 'btn gold-lit';
screenshotModeBtn.style.cssText = 'text-align:center;flex:1 1 100%;font-weight:600;';
screenshotModeBtn.textContent = '📸 Скрыть кнопки (для скриншота)';
let cleanModeTimer = null;
let isCleanMode = false;
const restoreModalControls = function() {
if (!isCleanMode) return;
isCleanMode = false;
if (cleanModeTimer) {
clearTimeout(cleanModeTimer);
cleanModeTimer = null;
}
previewImg.style.maxHeight = '62vh';
hintText.style.display = 'block';
btnRow.style.display = 'flex';
};
screenshotModeBtn.onclick = function(e) {
e.stopPropagation();
isCleanMode = true;
previewImg.style.maxHeight = '88vh';
hintText.style.display = 'none';
btnRow.style.display = 'none';
showComingSoonToast('Сделай скриншот экрана. Кнопки вернутся через 15 сек или при касании.');
cleanModeTimer = safeTimeout(restoreModalControls, 15000);
};
overlay.onclick = function() {
if (isCleanMode) {
restoreModalControls();
}
};
const backBtn = document.createElement('button');
backBtn.type = 'button';
backBtn.className = 'btn';
backBtn.style.cssText = 'text-align:center;flex:1 1 36%;';
backBtn.textContent = '← Вернуться';
backBtn.onclick = function() { overlay.remove(); };
const dlBtn = document.createElement('button');
dlBtn.type = 'button';
dlBtn.className = 'btn next-step-btn';
dlBtn.style.cssText = 'text-align:center;flex:1 1 58%;';
dlBtn.textContent = '📥 Скачать карточку';
dlBtn.onclick = function() {
downloadCardCanvas(activeCanvas, fileName);
};
btnRow.appendChild(screenshotModeBtn);
btnRow.appendChild(backBtn);
btnRow.appendChild(dlBtn);
const copyTextBtn = document.createElement('button');
copyTextBtn.type = 'button';
copyTextBtn.className = 'btn';
copyTextBtn.style.cssText = 'text-align:center;flex:1 1 100%;font-size:13px;padding:9px 12px;';
copyTextBtn.textContent = '📋 Скопировать записи текстом';
copyTextBtn.onclick = function() {
const plain = buildCardPlainText(cardMode);
if (navigator.clipboard && navigator.clipboard.writeText) {
navigator.clipboard.writeText(plain).then(function() {
showComingSoonToast('Все твои записи скопированы в буфер обмена 💛');
}).catch(function() {
showComingSoonToast('Нажми «📸 Скрыть кнопки (для скриншота)» и сделай снимок экрана 💛');
});
} else {
showComingSoonToast('Нажми «📸 Скрыть кнопки (для скриншота)» и сделай снимок экрана 💛');
}
};
btnRow.appendChild(copyTextBtn);
overlay.appendChild(previewImg);
overlay.appendChild(hintText);
overlay.appendChild(btnRow);
document.body.appendChild(overlay);
}
function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxY) {
const paragraphs = String(text || '').split('\n');
for (let p = 0; p < paragraphs.length; p++) {
const words = paragraphs[p].split(' ');
let line = '';
for (let n = 0; n < words.length; n++) {
if (maxY && y >= maxY) return y;
let word = words[n];
if (!word) continue;
while (ctx.measureText(word).width > maxWidth && word.length > 1) {
if (line.trim().length > 0) {
ctx.fillText(line.trim(), x, y);
y += lineHeight;
line = '';
if (maxY && y >= maxY) return y;
}
let fitLen = 1;
while (fitLen < word.length && ctx.measureText(word.slice(0, fitLen + 1)).width <= maxWidth) {
fitLen++;
}
ctx.fillText(word.slice(0, fitLen), x, y);
y += lineHeight;
word = word.slice(fitLen);
if (maxY && y >= maxY) return y;
}
const testLine = line + word + ' ';
if (ctx.measureText(testLine).width > maxWidth && line.trim().length > 0) {
ctx.fillText(line.trim(), x, y);
line = word + ' ';
y += lineHeight;
} else {
line = testLine;
}
}
if (line.trim().length > 0 && (!maxY || y < maxY)) {
ctx.fillText(line.trim(), x, y);
y += lineHeight;
}
}
return y;
}
function pauseAllAudioForRest() {
if (crossfadeTimer) {
clearInterval(crossfadeTimer);
crossfadeTimer = null;
}
if (bgVolFadeTimer) {
clearInterval(bgVolFadeTimer);
bgVolFadeTimer = null;
}
clearBgLoopWatchers();
const audioSlots = new Array('bg-audio-a', 'bg-audio-b');
audioSlots.forEach(function(id) {
const el = document.getElementById(id);
if (el) el.pause();
});
stopHazard();
stopRainLoop();
stopLoopSfx();
fadeOutOneShotSfx(100);
stopHoldAudio();
}
function resumeAudioAfterRest() {
if (!soundEnabled || isGamePaused) return;
initAudioContext();
const bg = getActiveBgAudio();
if (currentBgTrack) {
if (bg && bg.src) {
bg.volume = getTargetVolumeForTrack();
attachSeamlessLoopWatcher(bg, currentBgTrack);
bg.play().catch(function() {});
} else {
const trackToRestore = currentBgTrack;
currentBgTrack = '';
playBgMusic(trackToRestore, 0, false, currentTrackTargetVol);
}
}
}
function openPauseModal() {
  if (isGamePaused) return;
  isGamePaused = true;
  clearAllTimers();
  pauseAllAudioForRest();

  const browserHelpEl = document.getElementById('browser-help');
  if (browserHelpEl) {
    browserHelpEl.open = false;
    browserHelpEl.style.display = (sceneId === 'disclaimer') ? 'block' : 'none';
  }

  const frost = document.getElementById('frost');
  const prevFrostOpacity = frost ? frost.style.opacity : '';
  if (frost) frost.style.opacity = '0';

  setBackgroundImage('img/komnata.jpg');

  const existing = document.getElementById('pause-modal');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'pause-modal';
  overlay.className = 'pause-modal-overlay';

  const card = document.createElement('div');
  card.className = 'pause-modal-card';

  const title = document.createElement('div');
  title.className = 'pause-modal-title';
  title.textContent = '⏸ ПАУЗА И ЗАЗЕМЛЕНИЕ';
  card.appendChild(title);

  const bodyBox = document.createElement('div');
  bodyBox.className = 'pause-modal-body';
  bodyBox.innerHTML =
    '<p>Стоп. Это просто волна — она обязательно спадёт.</p>' +
    '<p>Ты дома, в безопасности. Почувствуй стопы на полу, сделай медленный выдох и заметь 3 привычных предмета вокруг.</p>' +
    '<p>Можно продолжить с того же места или остановиться на сегодня.</p>';
  card.appendChild(bodyBox);

  const supportBlock = document.createElement('div');
  supportBlock.className = 'pause-support-box';
  supportBlock.style.display = 'none';

  const supportLabel = document.createElement('div');
  supportLabel.innerHTML = '<strong>Бесплатная круглосуточная помощь (РФ):</strong>';
  supportBlock.appendChild(supportLabel);

  const phones = new Array(
    { num: '88003334434', label: '📞 8-800-333-44-34 — Горячая линия' },
    { num: '112', label: '📞 112 — Единая служба помощи' }
  );
  phones.forEach(function(item) {
    const phoneLink = document.createElement('a');
    phoneLink.className = 'pause-phone-btn';
    phoneLink.href = 'tel:' + item.num;
    phoneLink.textContent = item.label;
    phoneLink.addEventListener('click', function() {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(item.num).catch(function() {});
      }
      showComingSoonToast('Номер ' + item.num + ' открыт для звонка и скопирован 💛');
    });
    supportBlock.appendChild(phoneLink);
  });

  card.appendChild(supportBlock);

  const actions = document.createElement('div');
  actions.className = 'pause-modal-actions';

  const resumeBtn = document.createElement('button');
  resumeBtn.type = 'button';
  resumeBtn.className = 'btn next-step-btn';
  resumeBtn.style.textAlign = 'center';
  resumeBtn.textContent = 'Я в порядке, вернуться в игру';
  resumeBtn.onclick = function() {
    isGamePaused = false;
    overlay.remove();
    if (frost) frost.style.opacity = prevFrostOpacity;
    const currentSceneObj = typeof STORY_SCENES !== 'undefined' ? STORY_SCENES[gameState.currentScene] : null;
    if (currentSceneObj && currentSceneObj.img !== undefined) {
      setBackgroundImage(currentSceneObj.img);
    }
    resumeAudioAfterRest();
    renderCurrentStep();
  };

  const supportBtn = document.createElement('button');
  supportBtn.type = 'button';
  supportBtn.className = 'btn gold-lit';
  supportBtn.style.textAlign = 'center';
  supportBtn.textContent = 'Мне нужна поддержка прямо сейчас';
  supportBtn.onclick = function() {
    supportBlock.style.display = supportBlock.style.display === 'none' ? 'flex' : 'none';
  };

  const stopTodayBtn = document.createElement('button');
  stopTodayBtn.type = 'button';
  stopTodayBtn.className = 'btn';
  stopTodayBtn.style.textAlign = 'center';
  stopTodayBtn.textContent = 'Завершить на сегодня';
  stopTodayBtn.onclick = function() {
    isGamePaused = false;
    overlay.remove();
    saveState();
    showComingSoonToast('Прогресс бережно сохранён. Выдохни и отдохни 💛');
  };

  actions.appendChild(resumeBtn);
  actions.appendChild(supportBtn);
  actions.appendChild(stopTodayBtn);
  card.appendChild(actions);

  overlay.appendChild(card);
  document.body.appendChild(overlay);
}

function resetFullGame() {
isGamePaused = false;
clearAllTimers();
stopLoopSfx();
fadeOutOneShotSfx(100);
if (crossfadeTimer) {
clearInterval(crossfadeTimer);
crossfadeTimer = null;
}
if (bgVolFadeTimer) {
clearInterval(bgVolFadeTimer);
bgVolFadeTimer = null;
}
clearBgLoopWatchers();
try {
localStorage.removeItem('loop_novel_save');
} catch (e) {}
document.body.classList.remove('light-mode');
const frost = document.getElementById('frost');
if (frost) {
frost.style.opacity = '0';
frost.style.backdropFilter = 'none';
frost.style.webkitBackdropFilter = 'none';
frost.style.boxShadow = '';
frost.className = 'frost-overlay';
}
const fx = document.getElementById('fx-layer');
if (fx) fx.className = 'fx-layer';
const wipeCanvas = document.getElementById('wipe-canvas');
const wipeHint = document.getElementById('wipe-hint');
if (wipeCanvas) {
wipeCanvas.style.display = 'none';
wipeCanvas.style.backdropFilter = 'none';
wipeCanvas.style.webkitBackdropFilter = 'none';
}
if (wipeHint) wipeHint.style.display = 'none';
const existingModal = document.getElementById('journal-modal');
if (existingModal) existingModal.remove();
const existingPause = document.getElementById('pause-modal');
if (existingPause) existingPause.remove();
const bgEl = document.getElementById('bg-image');
if (bgEl) bgEl.style.filter = '';
const restartBtn = document.getElementById('restart-btn');
if (restartBtn) restartBtn.classList.remove('gold-lit');
resetAudioSlotCleanly(document.getElementById('bg-audio-a'));
resetAudioSlotCleanly(document.getElementById('bg-audio-b'));
currentBgTrack = '';
pendingBgTrack = '';
stopHazard();
stopRainLoop();
gameState = Object.assign({}, DEFAULT_STATE, { journal: new Array() });
saveState();
goToScene('disclaimer');
}
document.addEventListener('DOMContentLoaded', function() {
initTelegramApp();
const pauseBtn = document.getElementById('pause-btn');
if (pauseBtn) {
pauseBtn.addEventListener('click', function() {
openPauseModal();
});
}
const restartBtn = document.getElementById('restart-btn');
if (restartBtn) {
restartBtn.addEventListener('click', function() {
if (!restartBtn.classList.contains('confirm-reset')) {
restartBtn.classList.add('confirm-reset');
restartBtn.textContent = 'Точно сбросить?';
if (resetConfirmTimer) clearTimeout(resetConfirmTimer);
resetConfirmTimer = setTimeout(function() {
restartBtn.classList.remove('confirm-reset');
restartBtn.textContent = '↺ Заново';
if (gameState.currentScene === 'ending') {
restartBtn.classList.add('gold-lit');
}
}, 3000);
return;
}
if (resetConfirmTimer) clearTimeout(resetConfirmTimer);
restartBtn.classList.remove('confirm-reset');
restartBtn.textContent = '↺ Заново';
resetFullGame();
});
}
const soundToggle = document.getElementById('sound-toggle');
if (soundToggle) {
soundToggle.addEventListener('click', function() {
soundEnabled = !soundEnabled;
soundToggle.textContent = soundEnabled ? 'Звук: ВКЛ' : 'Звук: ВЫКЛ';
if (soundEnabled) {
if (!isGamePaused) {
resumeAudioAfterRest();
}
} else {
pauseAllAudioForRest();
}
});
}
if (typeof STORY_SCENES !== 'undefined' && gameState.currentScene && Object.prototype.hasOwnProperty.call(STORY_SCENES, gameState.currentScene)) {
goToScene(gameState.currentScene);
} else if (typeof STORY_SCENES !== 'undefined') {
goToScene('disclaimer');
}
});
