/* ============================================
   FocusGuard — Application Logic
   ============================================ */

(() => {
  'use strict';

  // --- DOM References ---
  const startScreen = document.getElementById('startScreen');
  const loadingScreen = document.getElementById('loadingScreen');
  const monitorScreen = document.getElementById('monitorScreen');
  const startBtn = document.getElementById('startBtn');
  const stopBtn = document.getElementById('stopBtn');
  const loadingStatus = document.getElementById('loadingStatus');
  const progressFill = document.getElementById('progressFill');

  const video = document.getElementById('video');
  const overlay = document.getElementById('overlay');
  const videoBadge = document.getElementById('videoBadge');
  const badgeDot = document.getElementById('badgeDot');
  const badgeText = document.getElementById('badgeText');
  const focusRing = document.getElementById('focusRing');

  const headerDot = document.getElementById('headerDot');
  const headerStatusText = document.getElementById('headerStatusText');

  const statusDisplay = document.getElementById('statusDisplay');
  const statusEmoji = document.getElementById('statusEmoji');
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
  const soundSelect = document.getElementById('soundSelect');
  const volumeSlider = document.getElementById('volumeSlider');

  // --- State ---
  let isMonitoring = false;
  let detectionInterval = null;
  let audioCtx = null;
  let stream = null;

  // Stats
  let sessionStartTime = 0;
  let focusedSeconds = 0;
  let distractedSeconds = 0;
  let distractionCount = 0;
  let lastState = null; // 'focused' | 'distracted' | null
  let lastStateTick = 0;
  let statsInterval = null;

  // Distraction debounce
  let consecutiveDistracted = 0;
  let consecutiveFocused = 0;
  let isCurrentlyDistracted = false;
  let alertCooldown = false;

  // Model URL base
  const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.12/model';

  // --- Utility: Format seconds to M:SS ---
  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  // --- Screen Management ---
  function showScreen(screen) {
    [startScreen, loadingScreen, monitorScreen].forEach(s => s.classList.remove('active'));
    screen.classList.add('active');
  }

  // --- Audio: Generate alert sounds using Web Audio API ---
  function getAudioContext() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    return audioCtx;
  }

  function playSound(type) {
    const ctx = getAudioContext();
    const volume = volumeSlider.value / 100;
    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(volume * 0.5, ctx.currentTime);
    gainNode.connect(ctx.destination);

    switch (type) {
      case 'chime':
        playChime(ctx, gainNode);
        break;
      case 'beep':
        playBeep(ctx, gainNode);
        break;
      case 'bell':
        playBell(ctx, gainNode);
        break;
      case 'buzzer':
        playBuzzer(ctx, gainNode);
        break;
      default:
        playChime(ctx, gainNode);
    }
  }

  function playChime(ctx, gainNode) {
    const notes = [523.25, 659.25, 783.99]; // C5, E5, G5
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.15);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, ctx.currentTime + i * 0.15);
      env.gain.linearRampToValueAtTime(0.3, ctx.currentTime + i * 0.15 + 0.05);
      env.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.15 + 0.4);
      osc.connect(env);
      env.connect(gainNode);
      osc.start(ctx.currentTime + i * 0.15);
      osc.stop(ctx.currentTime + i * 0.15 + 0.5);
    });
  }

  function playBeep(ctx, gainNode) {
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(880, ctx.currentTime + i * 0.2);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, ctx.currentTime + i * 0.2);
      env.gain.linearRampToValueAtTime(0.2, ctx.currentTime + i * 0.2 + 0.02);
      env.gain.linearRampToValueAtTime(0, ctx.currentTime + i * 0.2 + 0.12);
      osc.connect(env);
      env.connect(gainNode);
      osc.start(ctx.currentTime + i * 0.2);
      osc.stop(ctx.currentTime + i * 0.2 + 0.15);
    }
  }

  function playBell(ctx, gainNode) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(830, ctx.currentTime);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.4, ctx.currentTime);
    env.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.5);
    osc.connect(env);
    env.connect(gainNode);

    // Harmonics
    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1660, ctx.currentTime);
    const env2 = ctx.createGain();
    env2.gain.setValueAtTime(0.15, ctx.currentTime);
    env2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    osc2.connect(env2);
    env2.connect(gainNode);

    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 1.5);
    osc2.start(ctx.currentTime);
    osc2.stop(ctx.currentTime + 0.8);
  }

  function playBuzzer(ctx, gainNode) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(110, ctx.currentTime + 0.5);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.25, ctx.currentTime);
    env.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.5);
    osc.connect(env);
    env.connect(gainNode);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.55);
  }

  // --- Load Face Detection Models ---
  async function loadModels(updateProgress) {
    updateProgress('Loading Tiny Face Detector...', 15);
    await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);

    updateProgress('Loading Face Landmarks...', 45);
    await faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URL);

    updateProgress('Models loaded!', 100);
  }

  // --- Start Camera ---
  async function startCamera() {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        facingMode: 'user',
      },
    });
    video.srcObject = stream;
    return new Promise((resolve) => {
      video.onloadedmetadata = () => {
        video.play();
        resolve();
      };
    });
  }

  // --- Stop Camera ---
  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      stream = null;
    }
    video.srcObject = null;
  }

  // --- Face Detection Loop ---
  function startDetection() {
    const canvas = overlay;

    // Match canvas to video dimensions
    function resizeCanvas() {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    resizeCanvas();

    const ctx = canvas.getContext('2d');
    const inputSize = 320;

    // Sensitivity: lower = more frames needed to trigger distracted
    const sensitivityMap = {
      1: 12, 2: 10, 3: 8, 4: 7, 5: 6, 6: 5, 7: 4, 8: 3, 9: 2, 10: 1,
    };

    async function detect() {
      if (!isMonitoring) return;

      resizeCanvas();

      const options = new faceapi.TinyFaceDetectorOptions({
        inputSize,
        scoreThreshold: 0.4,
      });

      const result = await faceapi.detectSingleFace(video, options)
        .withFaceLandmarks(true);

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const sensitivity = sensitivityMap[sensitivitySlider.value] || 6;
      let isFocusedNow = false;

      if (result) {
        // Draw face detection box with landmarks
        const dims = faceapi.matchDimensions(canvas, video, true);
        const resizedResult = faceapi.resizeResults(result, dims);

        // Draw a subtle bounding box
        const box = resizedResult.detection.box;
        ctx.strokeStyle = isCurrentlyDistracted
          ? 'rgba(255, 107, 107, 0.6)'
          : 'rgba(0, 212, 170, 0.6)';
        ctx.lineWidth = 2;
        ctx.strokeRect(box.x, box.y, box.width, box.height);

        // Draw landmarks as dots
        const landmarks = resizedResult.landmarks;
        const positions = landmarks.positions;
        ctx.fillStyle = isCurrentlyDistracted
          ? 'rgba(255, 107, 107, 0.5)'
          : 'rgba(0, 212, 170, 0.5)';
        positions.forEach(pt => {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2, 0, 2 * Math.PI);
          ctx.fill();
        });

        // --- Determine if focused ---
        // Check face angle by comparing nose and face edges
        const nose = landmarks.getNose();
        const leftEye = landmarks.getLeftEye();
        const rightEye = landmarks.getRightEye();
        const jaw = landmarks.getJawOutline();

        // Face center based on eyes
        const eyeCenterX = (leftEye[0].x + rightEye[3].x) / 2;
        const noseTip = nose[3]; // Bottom of nose bridge

        // Check if nose is roughly centered between jaw edges (face rotation)
        const jawLeft = jaw[0].x;
        const jawRight = jaw[jaw.length - 1].x;
        const faceWidth = jawRight - jawLeft;
        const nosePosRatio = (noseTip.x - jawLeft) / faceWidth;

        // Check vertical position - if head is tilted too much
        const eyeLineAngle = Math.abs(
          Math.atan2(rightEye[3].y - leftEye[0].y, rightEye[3].x - leftEye[0].x)
        );

        // Focused if: face roughly centered (nose between 0.3-0.7) and head not tilted much
        const horizontalOk = nosePosRatio > 0.3 && nosePosRatio < 0.7;
        const tiltOk = eyeLineAngle < 0.35; // ~20 degrees

        // Also check if face is within reasonable bounds of frame (not too far to edge)
        const faceCenterX = box.x + box.width / 2;
        const faceCenterRatio = faceCenterX / canvas.width;
        const inFrameOk = faceCenterRatio > 0.15 && faceCenterRatio < 0.85;

        isFocusedNow = horizontalOk && tiltOk && inFrameOk;
      } else {
        // No face detected - distracted
        isFocusedNow = false;
      }

      // --- Debounce logic ---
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

    // Run detection every ~300ms
    detectionInterval = setInterval(detect, 300);
    detect(); // Run immediately
  }

  // --- Set Focus State ---
  function setFocusState(focused) {
    const prevState = isCurrentlyDistracted;
    isCurrentlyDistracted = !focused;

    // Update UI: badge
    badgeDot.className = 'badge-dot ' + (focused ? 'focused' : 'distracted');
    badgeText.textContent = focused ? 'Focused' : 'Distracted!';

    // Update UI: focus ring
    focusRing.className = 'focus-ring ' + (focused ? 'focused' : 'distracted');

    // Update UI: status display
    statusDisplay.className = 'status-display ' + (focused ? 'focused' : 'distracted');
    statusEmoji.textContent = focused ? '🎯' : '😵';
    statusLabel.textContent = focused ? 'Focused' : 'Distracted!';
    statusDesc.textContent = focused
      ? 'Great job! Keep your eyes on the screen.'
      : 'Hey! Look back at your screen!';

    // Update header
    headerDot.className = 'status-dot ' + (focused ? 'active' : 'distracted');
    headerStatusText.textContent = focused ? 'Focused' : 'Distracted';

    // Track distractions
    if (!focused && prevState === false) {
      // Transitioning to distracted
      distractionCount++;
      distractionCountEl.textContent = distractionCount;

      // Play alert sound (with cooldown)
      if (!alertCooldown) {
        playSound(soundSelect.value);
        alertCooldown = true;
        setTimeout(() => { alertCooldown = false; }, 3000); // 3s cooldown
      }
    }
  }

  // --- Stats Ticker ---
  function startStatsTicker() {
    sessionStartTime = Date.now();
    focusedSeconds = 0;
    distractedSeconds = 0;
    distractionCount = 0;

    statsInterval = setInterval(() => {
      if (!isMonitoring) return;

      // Tick focused or distracted
      if (isCurrentlyDistracted) {
        distractedSeconds++;
      } else {
        focusedSeconds++;
      }

      // Update displays
      focusedTimeEl.textContent = formatTime(focusedSeconds);
      distractedTimeEl.textContent = formatTime(distractedSeconds);

      const total = focusedSeconds + distractedSeconds;
      const score = total > 0 ? Math.round((focusedSeconds / total) * 100) : 100;
      focusScoreEl.textContent = score + '%';

      const elapsed = Math.floor((Date.now() - sessionStartTime) / 1000);
      sessionTimeEl.textContent = formatTime(elapsed);

      // Bars
      if (total > 0) {
        focusedBar.style.width = ((focusedSeconds / total) * 100) + '%';
        distractedBar.style.width = ((distractedSeconds / total) * 100) + '%';
      }
    }, 1000);
  }

  // --- Start Monitoring ---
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

      // Brief delay for UI
      await new Promise(r => setTimeout(r, 500));

      // Switch to monitor screen
      isMonitoring = true;
      showScreen(monitorScreen);

      // Reset state
      consecutiveDistracted = 0;
      consecutiveFocused = 0;
      isCurrentlyDistracted = false;
      alertCooldown = false;
      lastState = null;

      // Set initial UI
      headerDot.classList.add('active');
      headerStatusText.textContent = 'Monitoring';

      statusEmoji.textContent = '🔍';
      statusLabel.textContent = 'Scanning...';
      statusDesc.textContent = 'Detecting your face...';

      // Start detection & stats
      startDetection();
      startStatsTicker();

    } catch (err) {
      console.error('Error starting monitoring:', err);
      alert('Failed to start monitoring. Please make sure you allow camera access and try again.\n\nError: ' + err.message);
      showScreen(startScreen);
    }
  }

  // --- Stop Monitoring ---
  function stopMonitoring() {
    isMonitoring = false;

    if (detectionInterval) {
      clearInterval(detectionInterval);
      detectionInterval = null;
    }
    if (statsInterval) {
      clearInterval(statsInterval);
      statsInterval = null;
    }

    stopCamera();

    // Reset header
    headerDot.className = 'status-dot';
    headerStatusText.textContent = 'Inactive';

    // Reset all stats UI
    focusedTimeEl.textContent = '0:00';
    distractedTimeEl.textContent = '0:00';
    focusScoreEl.textContent = '100%';
    distractionCountEl.textContent = '0';
    sessionTimeEl.textContent = '0:00';
    focusedBar.style.width = '0%';
    distractedBar.style.width = '0%';

    // Reset status
    focusRing.className = 'focus-ring';
    badgeDot.className = 'badge-dot';

    showScreen(startScreen);
  }

  // --- Event Listeners ---
  startBtn.addEventListener('click', startMonitoring);
  stopBtn.addEventListener('click', stopMonitoring);

  // Ensure audio ctx is created on user gesture
  document.addEventListener('click', () => {
    getAudioContext();
  }, { once: true });

})();
