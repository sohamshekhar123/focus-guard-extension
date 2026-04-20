/* ============================================
   Focus Guard — Application Logic
   - lock-in-theme.mp3 loops while focused
   - auughhh.mp3 / fahhhhhhhhhhhhhh.mp3 randomly on distraction
   ============================================ */

(() => {
  'use strict';

  // --- DOM ---
  const startScreen = document.getElementById('startScreen');
  const loadingScreen = document.getElementById('loadingScreen');
  const monitorScreen = document.getElementById('monitorScreen');
  const startBtn = document.getElementById('startBtn');
  const stopBtn = document.getElementById('stopBtn');
  const loadingStatus = document.getElementById('loadingStatus');
  const progressFill = document.getElementById('progressFill');

  const video = document.getElementById('video');
  const overlay = document.getElementById('overlay');
  const badgeDot = document.getElementById('badgeDot');
  const badgeText = document.getElementById('badgeText');
  const focusRing = document.getElementById('focusRing');

  const headerDot = document.getElementById('headerDot');
  const headerStatusText = document.getElementById('headerStatusText');

  const statusDisplay = document.getElementById('statusDisplay');
  const statusIconFocused = document.getElementById('statusIconFocused');
  const statusIconDistracted = document.getElementById('statusIconDistracted');
  const statusIconScanning = document.getElementById('statusIconScanning');
  const statusLabel = document.getElementById('statusLabel');
  const statusDesc = document.getElementById('statusDesc');

  const focusedTimeEl = document.getElementById('focusedTime');
  const distractedTimeEl = document.getElementById('distractedTime');
  const focusScoreEl = document.getElementById('focusScore');
  const distractionCountEl = document.getElementById('distractionCount');
  const sessionTimeEl = document.getElementById('sessionTime');
  const focusedBar = document.getElementById('focusedBar');
  const distractedBar = document.getElementById('distractedBar');

  const sensitivitySlider = document.getElementById('sensitivitySlider');
  const volumeSlider = document.getElementById('volumeSlider');

  const productiveInput = document.getElementById('productiveInput');
  const addProductiveBtn = document.getElementById('addProductiveBtn');
  const productiveList = document.getElementById('productiveList');

  const distractingInput = document.getElementById('distractingInput');
  const addDistractingBtn = document.getElementById('addDistractingBtn');
  const distractingList = document.getElementById('distractingList');

  // --- Audio elements ---
  const audioLockedIn = document.getElementById('audioLockedIn');
  const audioAuughhh = document.getElementById('audioAuughhh');
  const audioFahh = document.getElementById('audioFahh');
  const distractionSounds = [audioAuughhh, audioFahh];

  // --- Extension State ---
  let currentWebsiteStatus = 'neutral';
  
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((message) => {
      if (message.type === 'WEBSITE_STATUS_CHANGED') {
        currentWebsiteStatus = message.status;
        updateWebContextUI();
      }
    });
  }

  function updateWebContextUI() {
    const badge = document.getElementById('webContextBadge');
    if (!badge) return;
    badge.className = 'web-context-badge ' + currentWebsiteStatus;
    if (currentWebsiteStatus === 'distracting') {
      badge.textContent = 'Web Context: Distracting!';
    } else if (currentWebsiteStatus === 'productive') {
      badge.textContent = 'Web Context: Productive';
    } else {
      badge.textContent = 'Web Context: Normal';
    }
  }

  function requestInitialContext() {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      chrome.runtime.sendMessage({ type: 'REQUEST_INITIAL_STATUS' }, (res) => {
        if (res) {
          currentWebsiteStatus = res.status;
          updateWebContextUI();
        }
      });
    }
  }

  // --- State ---
  let isMonitoring = false;
  let detectionInterval = null;
  let stream = null;

  let sessionStartTime = 0;
  let focusedSeconds = 0;
  let distractedSeconds = 0;
  let distractionCount = 0;
  let statsInterval = null;

  let consecutiveDistracted = 0;
  let consecutiveFocused = 0;
  let isCurrentlyDistracted = false;
  let alertCooldown = false;

  const defaultDistracting = ['instagram.com', 'tiktok.com', 'reddit.com', 'twitter.com', 'x.com', 'netflix.com', 'youtube.com/shorts'];
  const defaultProductive = ['classroom.google.com', 'wikipedia.org', 'github.com', 'stackoverflow.com', 'docs.google.com'];

  // --- Site Config UI ---
  function renderSiteList(type, list) {
    const container = type === 'productive' ? productiveList : distractingList;
    container.innerHTML = '';
    list.forEach(site => {
      const chip = document.createElement('div');
      chip.className = `site-chip ${type}`;
      chip.innerHTML = `
        ${site}
        <span class="site-chip-rm" title="Remove">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </span>
      `;
      chip.querySelector('.site-chip-rm').addEventListener('click', () => {
        removeSite(type, site);
      });
      container.appendChild(chip);
    });
  }

  function addSite(type, inputEl) {
    const val = inputEl.value.trim().toLowerCase();
    if (!val) return;
    inputEl.value = '';

    const key = type === 'productive' ? 'productiveSites' : 'distractingSites';
    chrome.storage.local.get([key], (res) => {
      let list = res[key] || (type === 'productive' ? defaultProductive : defaultDistracting);
      if (!list.includes(val)) {
        list.push(val);
        chrome.storage.local.set({ [key]: list }, () => {
          renderSiteList(type, list);
        });
      }
    });
  }

  function removeSite(type, site) {
    const key = type === 'productive' ? 'productiveSites' : 'distractingSites';
    chrome.storage.local.get([key], (res) => {
      let list = res[key] || (type === 'productive' ? defaultProductive : defaultDistracting);
      list = list.filter(item => item !== site);
      chrome.storage.local.set({ [key]: list }, () => {
        renderSiteList(type, list);
      });
    });
  }

  function initSiteLists() {
    if (typeof chrome === 'undefined' || !chrome.storage) return;
    chrome.storage.local.get(['productiveSites', 'distractingSites'], (res) => {
      const pList = res.productiveSites || defaultProductive;
      const dList = res.distractingSites || defaultDistracting;
      renderSiteList('productive', pList);
      renderSiteList('distracting', dList);
    });

    addProductiveBtn.addEventListener('click', () => addSite('productive', productiveInput));
    productiveInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') addSite('productive', productiveInput); });

    addDistractingBtn.addEventListener('click', () => addSite('distracting', distractingInput));
    distractingInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') addSite('distracting', distractingInput); });
  }

  const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.12/model';

  // --- Utility ---
  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  function showScreen(screen) {
    [startScreen, loadingScreen, monitorScreen].forEach(s => s.classList.remove('active'));
    screen.classList.add('active');
  }

  function setStatusIcon(which) {
    statusIconFocused.classList.add('hidden');
    statusIconDistracted.classList.add('hidden');
    statusIconScanning.classList.add('hidden');
    if (which === 'focused') statusIconFocused.classList.remove('hidden');
    else if (which === 'distracted') statusIconDistracted.classList.remove('hidden');
    else statusIconScanning.classList.remove('hidden');
  }

  // --- Audio management ---
  function updateVolume() {
    const vol = volumeSlider.value / 100;
    audioLockedIn.volume = vol;
    audioAuughhh.volume = vol;
    audioFahh.volume = vol;
  }

  function startFocusedAudio() {
    updateVolume();
    audioLockedIn.currentTime = 0;
    audioLockedIn.play().catch(() => {});
  }

  function stopFocusedAudio() {
    audioLockedIn.pause();
    audioLockedIn.currentTime = 0;
  }

  function stopDistractionSounds() {
    audioAuughhh.pause();
    audioAuughhh.currentTime = 0;
    audioFahh.pause();
    audioFahh.currentTime = 0;
  }

  function playRandomDistractionSound() {
    stopDistractionSounds(); // stop any currently playing distraction sound first
    updateVolume();
    const sound = distractionSounds[Math.floor(Math.random() * distractionSounds.length)];
    sound.currentTime = 0;
    sound.play().catch(() => {});
  }

  // Keep volume synced
  volumeSlider.addEventListener('input', updateVolume);

  // --- Load models ---
  async function loadModels(updateProgress) {
    updateProgress('Loading Tiny Face Detector...', 15);
    await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);

    updateProgress('Loading Face Landmarks...', 45);
    await faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URL);

    updateProgress('Models loaded!', 100);
  }

  // --- Camera ---
  async function startCamera() {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
    });
    video.srcObject = stream;
    return new Promise((resolve) => {
      video.onloadedmetadata = () => { video.play(); resolve(); };
    });
  }

  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }
    video.srcObject = null;
  }

  // --- Detection ---
  function startDetection() {
    const canvas = overlay;
    function resizeCanvas() {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    resizeCanvas();

    const ctx = canvas.getContext('2d');
    const inputSize = 320;

    const sensitivityMap = {
      1: 12, 2: 10, 3: 8, 4: 7, 5: 6, 6: 5, 7: 4, 8: 3, 9: 2, 10: 1,
    };

    async function detect() {
      if (!isMonitoring) return;
      resizeCanvas();

      const options = new faceapi.TinyFaceDetectorOptions({ inputSize, scoreThreshold: 0.4 });
      const result = await faceapi.detectSingleFace(video, options).withFaceLandmarks(true);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const sensitivity = sensitivityMap[sensitivitySlider.value] || 6;
      let isFocusedNow = false;

      if (result) {
        const dims = faceapi.matchDimensions(canvas, video, true);
        const resizedResult = faceapi.resizeResults(result, dims);
        const box = resizedResult.detection.box;

        // Draw bounding box
        ctx.strokeStyle = isCurrentlyDistracted
          ? 'rgba(248, 113, 113, 0.5)'
          : 'rgba(52, 211, 153, 0.5)';
        ctx.lineWidth = 2;
        ctx.strokeRect(box.x, box.y, box.width, box.height);

        // Draw landmarks
        const positions = resizedResult.landmarks.positions;
        ctx.fillStyle = isCurrentlyDistracted
          ? 'rgba(248, 113, 113, 0.4)'
          : 'rgba(52, 211, 153, 0.4)';
        positions.forEach(pt => {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 1.5, 0, 2 * Math.PI);
          ctx.fill();
        });

        // Focus analysis
        const landmarks = resizedResult.landmarks;
        const nose = landmarks.getNose();
        const leftEye = landmarks.getLeftEye();
        const rightEye = landmarks.getRightEye();
        const jaw = landmarks.getJawOutline();

        const noseTip = nose[3];
        const jawLeft = jaw[0].x;
        const jawRight = jaw[jaw.length - 1].x;
        const faceWidth = jawRight - jawLeft;
        const nosePosRatio = (noseTip.x - jawLeft) / faceWidth;

        const eyeLineAngle = Math.abs(
          Math.atan2(rightEye[3].y - leftEye[0].y, rightEye[3].x - leftEye[0].x)
        );

        const horizontalOk = nosePosRatio > 0.3 && nosePosRatio < 0.7;
        const tiltOk = eyeLineAngle < 0.35;

        const faceCenterX = box.x + box.width / 2;
        const faceCenterRatio = faceCenterX / canvas.width;
        const inFrameOk = faceCenterRatio > 0.15 && faceCenterRatio < 0.85;

        const faceIsFocused = horizontalOk && tiltOk && inFrameOk;

        // Overall focus depends on face AND website context
        if (currentWebsiteStatus === 'distracting') {
          isFocusedNow = false;
        } else {
          isFocusedNow = faceIsFocused;
        }
      }

      // Debounce
      if (isFocusedNow) {
        consecutiveFocused++;
        consecutiveDistracted = 0;
        if (consecutiveFocused >= 3 && isCurrentlyDistracted) {
          setFocusState(true);
        } else if (!isCurrentlyDistracted && consecutiveFocused >= 1) {
          setFocusState(true);
        }
      } else {
        consecutiveDistracted++;
        consecutiveFocused = 0;
        if (consecutiveDistracted >= sensitivity && !isCurrentlyDistracted) {
          setFocusState(false);
        }
      }
    }

    detectionInterval = setInterval(detect, 300);
    detect();
  }

  // --- Focus state changes ---
  function setFocusState(focused) {
    const wasDistracted = isCurrentlyDistracted;
    isCurrentlyDistracted = !focused;

    // Badge
    badgeDot.className = 'badge-dot ' + (focused ? 'focused' : 'distracted');
    badgeText.textContent = focused ? 'Focused' : 'Distracted!';

    // Ring
    focusRing.className = 'focus-ring ' + (focused ? 'focused' : 'distracted');

    // Status display
    statusDisplay.className = 'status-display ' + (focused ? 'focused' : 'distracted');
    setStatusIcon(focused ? 'focused' : 'distracted');
    statusLabel.textContent = focused ? 'Locked In' : 'Distracted!';
    statusDesc.textContent = focused
      ? 'Great work — keep your eyes on the screen.'
      : 'Hey! Look back at your screen!';

    // Header
    headerDot.className = 'status-dot ' + (focused ? 'active' : 'distracted');
    headerStatusText.textContent = focused ? 'Focused' : 'Distracted';

    // --- Audio logic ---
    if (focused && wasDistracted) {
      // Transitioning back to focused: kill distraction sounds, start lock-in
      stopDistractionSounds();
      startFocusedAudio();
    } else if (!focused && !wasDistracted) {
      // Transitioning to distracted: kill lock-in, play distraction sound
      distractionCount++;
      distractionCountEl.textContent = distractionCount;

      stopFocusedAudio();

      if (!alertCooldown) {
        playRandomDistractionSound();
        alertCooldown = true;
        setTimeout(() => { alertCooldown = false; }, 3000);
      }
    }
  }

  // --- Stats ticker ---
  function startStatsTicker() {
    sessionStartTime = Date.now();
    focusedSeconds = 0;
    distractedSeconds = 0;
    distractionCount = 0;

    statsInterval = setInterval(() => {
      if (!isMonitoring) return;

      if (isCurrentlyDistracted) {
        distractedSeconds++;
      } else {
        focusedSeconds++;
      }

      focusedTimeEl.textContent = formatTime(focusedSeconds);
      distractedTimeEl.textContent = formatTime(distractedSeconds);

      const total = focusedSeconds + distractedSeconds;
      const score = total > 0 ? Math.round((focusedSeconds / total) * 100) : 100;
      focusScoreEl.textContent = score + '%';

      const elapsed = Math.floor((Date.now() - sessionStartTime) / 1000);
      sessionTimeEl.textContent = formatTime(elapsed);

      if (total > 0) {
        focusedBar.style.width = ((focusedSeconds / total) * 100) + '%';
        distractedBar.style.width = ((distractedSeconds / total) * 100) + '%';
      }
    }, 1000);
  }

  // --- Start ---
  async function startMonitoring() {
    showScreen(loadingScreen);

    const updateProgress = (msg, pct) => {
      loadingStatus.textContent = msg;
      progressFill.style.width = pct + '%';
    };

    try {
      updateProgress('Requesting camera access...', 5);
      await startCamera();
      updateProgress('Camera active!', 10);

      await loadModels(updateProgress);
      await new Promise(r => setTimeout(r, 400));

      isMonitoring = true;
      showScreen(monitorScreen);

      consecutiveDistracted = 0;
      consecutiveFocused = 0;
      isCurrentlyDistracted = false;
      alertCooldown = false;

      headerDot.classList.add('active');
      headerStatusText.textContent = 'Monitoring';

      setStatusIcon('scanning');
      statusLabel.textContent = 'Scanning...';
      statusDesc.textContent = 'Detecting your face...';

      // Start lock-in theme immediately
      startFocusedAudio();

      requestInitialContext();

      startDetection();
      startStatsTicker();

    } catch (err) {
      console.error('Error starting monitoring:', err);
      alert('Failed to start. Make sure camera access is allowed.\n\n' + err.message);
      showScreen(startScreen);
    }
  }

  // --- Stop ---
  function stopMonitoring() {
    isMonitoring = false;

    if (detectionInterval) { clearInterval(detectionInterval); detectionInterval = null; }
    if (statsInterval) { clearInterval(statsInterval); statsInterval = null; }

    stopCamera();
    stopFocusedAudio();

    stopDistractionSounds();

    headerDot.className = 'status-dot';
    headerStatusText.textContent = 'Inactive';

    focusedTimeEl.textContent = '0:00';
    distractedTimeEl.textContent = '0:00';
    focusScoreEl.textContent = '100%';
    distractionCountEl.textContent = '0';
    sessionTimeEl.textContent = '0:00';
    focusedBar.style.width = '0%';
    distractedBar.style.width = '0%';

    focusRing.className = 'focus-ring';
    badgeDot.className = 'badge-dot';

    setStatusIcon('scanning');
    statusDisplay.className = 'status-display';

    showScreen(startScreen);
  }

  // --- Events ---
  startBtn.addEventListener('click', startMonitoring);
  stopBtn.addEventListener('click', stopMonitoring);
  
  // Init features
  initSiteLists();
})();
