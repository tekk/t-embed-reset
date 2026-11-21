/**
 * T-EMBED // NETRUNNER RESET CONSOLE
 * WebSerial ESP32-S3 Bootloader & Hard-Reset Controller
 * Coded with <3 by @tekk (https://github.com/tekk)
 */

const ESPRESSIF_FILTERS = [
  { usbVendorId: 0x303a }, // Espressif Systems (ESP32-S3 native USB-JTAG / TinyUSB)
  { usbVendorId: 0x10c4 }, // Silicon Labs CP210x
  { usbVendorId: 0x1a86 }, // WCH CH340 / CH341 / CH9102
  { usbVendorId: 0x0403 }, // FTDI
];

const USB_IDENTITIES = new Map([
  ['303a:1001', 'ESP32-S3 USB-JTAG/SERIAL'],
  ['303a:0002', 'ESP32-S3 TINYUSB CDC'],
  ['303a:80d1', 'ESP32-S3 CIRCUITPYTHON / CDC'],
  ['10c4:ea60', 'SILABS CP2102N UART'],
  ['1a86:7523', 'WCH CH340 UART'],
  ['1a86:55d4', 'WCH CH9102 UART'],
  ['0403:6001', 'FTDI FT232R UART'],
]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function formatHex4(num) {
  if (typeof num !== 'number') return '----';
  return num.toString(16).toUpperCase().padStart(4, '0');
}

function getTimestamp() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

/**
 * Real-time 4-channel digital logic analyzer waveform renderer.
 */
class LogicAnalyzer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.maxSamples = 180;
    this.dtr = false;
    this.rts = false;
    this.samples = [];
    this.prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    for (let i = 0; i < this.maxSamples; i += 1) {
      this.samples.push({ dtr: 0, rts: 0, gpio0: 1, en: 1 });
    }

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    this.resize();

    this.samplerId = window.setInterval(() => {
      this.pushSample(this.dtr, this.rts);
    }, 90);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.draw();
  }

  updateState(dtr, rts) {
    this.dtr = Boolean(dtr);
    this.rts = Boolean(rts);
    // Push edge twice so sharp transitions stay clearly visible
    this.pushSample(this.dtr, this.rts);
  }

  pushSample(dtr, rts) {
    // Active-low ESP auto-reset hardware model:
    // Logical DTR=true -> GPIO0 pulled LOW (0); RTS=true -> CHIP_EN pulled LOW (0)
    const sample = {
      dtr: dtr ? 1 : 0,
      rts: rts ? 1 : 0,
      gpio0: dtr ? 0 : 1,
      en: rts ? 0 : 1,
    };
    this.samples.push(sample);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
    this.draw();
  }

  draw() {
    const { ctx, canvas, samples } = this;
    if (!ctx || !canvas.width || !canvas.height) return;

    const w = canvas.width;
    const h = canvas.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    ctx.clearRect(0, 0, w, h);

    // Background grid
    ctx.fillStyle = '#04070d';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(43, 63, 95, 0.28)';
    ctx.lineWidth = 1 * dpr;
    const cols = 12;
    for (let c = 1; c < cols; c += 1) {
      const x = (w / cols) * c;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    const channels = [
      { key: 'dtr', label: 'DTR', color: '#00ff9d' },
      { key: 'rts', label: 'RTS', color: '#00e5ff' },
      { key: 'gpio0', label: 'IO0', color: '#ff007f' },
      { key: 'en', label: 'EN', color: '#ffb800' },
    ];

    const laneHeight = h / channels.length;
    const padLeft = 42 * dpr;
    const plotWidth = Math.max(w - padLeft - 8 * dpr, 20);
    const stepX = plotWidth / (this.maxSamples - 1);

    ctx.font = `700 ${Math.round(10.5 * dpr)}px "JetBrains Mono", monospace`;
    ctx.textBaseline = 'middle';

    channels.forEach((ch, idx) => {
      const top = idx * laneHeight;
      const highY = top + laneHeight * 0.24;
      const lowY = top + laneHeight * 0.76;

      // Lane divider
      if (idx > 0) {
        ctx.strokeStyle = 'rgba(43, 63, 95, 0.35)';
        ctx.lineWidth = 1 * dpr;
        ctx.beginPath();
        ctx.moveTo(0, top);
        ctx.lineTo(w, top);
        ctx.stroke();
      }

      // Channel tag
      ctx.fillStyle = ch.color;
      ctx.fillText(ch.label, 8 * dpr, top + laneHeight * 0.5);

      // Digital trace
      ctx.save();
      ctx.strokeStyle = ch.color;
      ctx.lineWidth = 2 * dpr;
      ctx.shadowColor = ch.color;
      ctx.shadowBlur = this.prefersReducedMotion ? 0 : 6 * dpr;
      ctx.beginPath();

      for (let i = 0; i < samples.length; i += 1) {
        const val = samples[i][ch.key];
        const x = padLeft + i * stepX;
        const y = val ? highY : lowY;

        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          const prevVal = samples[i - 1][ch.key];
          const prevY = prevVal ? highY : lowY;
          if (prevY !== y) {
            ctx.lineTo(x, prevY);
          }
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();
    });
  }
}

/**
 * Parse Espressif custom reset DSL string.
 * Supports D0/D1, R0/R1, and W<number> (ms if >= 10 and integer, seconds if < 10 or decimal).
 */
export function parseCustomDsl(seqStr) {
  const tokens = seqStr
    .split('|')
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    throw new Error('Sequence is empty.');
  }

  const steps = [];
  for (const token of tokens) {
    const cmd = token[0].toUpperCase();
    const arg = token.slice(1).trim();

    if (cmd === 'D' || cmd === 'R') {
      if (arg !== '0' && arg !== '1') {
        throw new Error(`Invalid ${cmd} state "${token}". Expected ${cmd}0 or ${cmd}1.`);
      }
      steps.push({ type: cmd === 'D' ? 'dtr' : 'rts', state: arg === '1', raw: token });
    } else if (cmd === 'W') {
      const numeric = Number(arg);
      if (!arg || Number.isNaN(numeric) || numeric < 0) {
        throw new Error(`Invalid wait duration "${token}".`);
      }
      // Compatibility: esptool-js uses ms (W100), Python esptool uses seconds (W0.1)
      const ms = arg.includes('.') || numeric < 10 ? Math.round(numeric * 1000) : Math.round(numeric);
      steps.push({ type: 'wait', ms: Math.min(ms, 10000), raw: token });
    } else {
      throw new Error(`Unknown DSL token "${token}". Allowed: D0/D1, R0/R1, W<ms>.`);
    }
  }
  return steps;
}

class TEmbedApp {
  constructor() {
    this.hasWebSerial = 'serial' in navigator;
    this.port = null;
    this.reader = null;
    this.readLoopPromise = null;
    this.readLoopActive = false;
    this.isBusy = false;
    this.demoMode = false;
    this.expectingReset = false;
    this.pendingReconnect = false;
    this.dtr = false;
    this.rts = false;
    this.lastPortInfo = null;
    this.uartBuffer = '';
    this.chipState = 'unknown';

    this.dom = {
      compatBanner: document.getElementById('compat-banner'),
      connectionPill: document.getElementById('connection-pill'),
      connectionText: document.getElementById('connection-text'),
      usbVidPid: document.getElementById('usb-vidpid'),
      demoBtn: document.getElementById('demo-btn'),
      demoStateLabel: document.getElementById('demo-state-label'),
      crtToggle: document.getElementById('crt-toggle'),
      crtStateLabel: document.getElementById('crt-state-label'),
      guideBtn: document.getElementById('guide-btn'),
      guideDialog: document.getElementById('guide-dialog'),

      connectBtn: document.getElementById('connect-btn'),
      connectBtnLabel: document.getElementById('connect-btn-label'),
      baudSelect: document.getElementById('baud-select'),
      filterMode: document.getElementById('filter-mode'),
      autoReconnectToggle: document.getElementById('auto-reconnect-toggle'),
      chipStateBox: document.getElementById('chip-state-box'),
      chipStateBadge: document.getElementById('chip-state-badge'),
      chipStateDetail: document.getElementById('chip-state-detail'),

      btnSmartBootloader: document.getElementById('btn-smart-bootloader'),
      btnHardReset: document.getElementById('btn-hard-reset'),
      btnUsbJtag: document.getElementById('btn-usb-jtag'),
      btn1200bps: document.getElementById('btn-1200bps'),
      btnClassic: document.getElementById('btn-classic'),

      waveformCanvas: document.getElementById('waveform-canvas'),
      toggleDtr: document.getElementById('toggle-dtr'),
      toggleRts: document.getElementById('toggle-rts'),
      dtrLogicPill: document.getElementById('dtr-logic-pill'),
      dtrLevelText: document.getElementById('dtr-level-text'),
      rtsLogicPill: document.getElementById('rts-logic-pill'),
      rtsLevelText: document.getElementById('rts-level-text'),

      dslForm: document.getElementById('dsl-form'),
      dslInput: document.getElementById('dsl-input'),
      btnRunDsl: document.getElementById('btn-run-dsl'),

      romBanner: document.getElementById('rom-banner'),
      romBannerIcon: document.getElementById('rom-banner-icon'),
      romBannerText: document.getElementById('rom-banner-text'),
      terminalPanes: document.getElementById('terminal-panes'),
      sysLog: document.getElementById('sys-log'),
      uartLog: document.getElementById('uart-log'),
      autoscrollToggle: document.getElementById('autoscroll-toggle'),
      btnCopyLogs: document.getElementById('btn-copy-logs'),
      btnClearLogs: document.getElementById('btn-clear-logs'),
      serialTxForm: document.getElementById('serial-tx-form'),
      serialTxInput: document.getElementById('serial-tx-input'),
      lineEndingSelect: document.getElementById('line-ending-select'),
      btnSendTx: document.getElementById('btn-send-tx'),
    };

    this.analyzer = new LogicAnalyzer(this.dom.waveformCanvas);
    this.init();
  }

  init() {
    this.setupDialogFallbacks();
    this.bindEvents();

    if (!this.hasWebSerial) {
      this.dom.compatBanner.hidden = false;
      this.logSys('warn', 'WebSerial API (navigator.serial) unavailable in this browser. Live port access disabled; DEMO SIM remains available.');
    } else {
      this.logSys('info', 'WebSerial ready. Connect T-Embed via USB-C data cable and press CONNECT T-EMBED.');
      this.bindSerialHotplug();
    }

    this.updateUiState();
  }

  setupDialogFallbacks() {
    const dialog = this.dom.guideDialog;

    // Fallback for browsers without Invoker Commands (command / commandfor)
    if (!('commandForElement' in HTMLButtonElement.prototype)) {
      this.dom.guideBtn.addEventListener('click', () => {
        if (!dialog.open) dialog.showModal();
      });
    }

    // Fallback for browsers without <dialog closedby="any">
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e)) {
          dialog.close();
        }
      });
    }

    dialog.addEventListener('close', () => {
      dialog.returnValue = '';
    });
  }

  bindEvents() {
    this.dom.connectBtn.addEventListener('click', () => this.toggleConnection());
    this.dom.demoBtn.addEventListener('click', () => this.toggleDemoMode());
    this.dom.crtToggle.addEventListener('click', () => this.toggleCrt());

    this.dom.baudSelect.addEventListener('change', () => this.handleBaudChange());

    this.dom.btnSmartBootloader.addEventListener('click', () => this.runSequence('Smart Bootloader', () => this.smartAutoBootloader()));
    this.dom.btnHardReset.addEventListener('click', () => this.runSequence('Hard Reset', () => this.hardReset()));
    this.dom.btnUsbJtag.addEventListener('click', () => this.runSequence('USB-JTAG Bootloader', () => this.usbJtagBootloaderReset()));
    this.dom.btn1200bps.addEventListener('click', () => this.runSequence('1200bps Magic Touch', () => this.touch1200BootloaderReset()));
    this.dom.btnClassic.addEventListener('click', () => this.runSequence('Classic UART Bootloader', () => this.classicBootloaderReset()));

    this.dom.toggleDtr.addEventListener('click', () => this.runSequence('Manual DTR Toggle', () => this.setSignals(!this.dtr, this.rts, 'manual DTR toggle')));
    this.dom.toggleRts.addEventListener('click', () => this.runSequence('Manual RTS Toggle', () => this.setSignals(this.dtr, !this.rts, 'manual RTS toggle')));

    this.dom.dslForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.runSequence('Custom DSL', () => this.executeDsl(this.dom.dslInput.value));
    });

    document.querySelectorAll('.preset-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        this.dom.dslInput.value = chip.dataset.dsl || '';
      });
    });

    document.querySelectorAll('.view-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.view-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        const mode = tab.dataset.view;
        this.dom.terminalPanes.className = `terminal-panes view-${mode}`;
      });
    });

    this.dom.btnClearLogs.addEventListener('click', () => {
      this.dom.sysLog.textContent = '';
      this.dom.uartLog.textContent = '';
      this.uartBuffer = '';
      this.dom.romBanner.hidden = true;
      this.setChipState('unknown', 'Logs cleared. Waiting for next hardware event.');
    });

    this.dom.btnCopyLogs.addEventListener('click', async () => {
      const combined = `=== SYSTEM LOG ===\n${this.dom.sysLog.innerText}\n\n=== UART RX ===\n${this.dom.uartLog.textContent}`;
      try {
        await navigator.clipboard.writeText(combined);
        this.logSys('ok', 'Copied System Trace + UART stream to clipboard.');
      } catch {
        this.logSys('warn', 'Clipboard write denied by browser context.');
      }
    });

    this.dom.serialTxForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await this.sendSerialText();
    });
  }

  bindSerialHotplug() {
    navigator.serial.addEventListener('disconnect', (event) => {
      if (this.port && event.target === this.port) {
        this.readLoopActive = false;
        this.port = null;
        this.reader = null;

        if (this.expectingReset || this.pendingReconnect) {
          this.logSys('warn', 'USB serial device detached during reset/re-enumeration. Waiting for host re-attach...');
          this.setConnectionPill('enumerating', '[RE-ENUM]', 'RE-ENUMERATING');
        } else {
          this.logSys('warn', 'T-Embed USB port disconnected.');
          this.setChipState('unknown', 'USB cable disconnected or device powered off.');
          this.updateUiState();
        }
      }
    });

    navigator.serial.addEventListener('connect', async (event) => {
      const info = event.target.getInfo ? event.target.getInfo() : {};
      const vid = formatHex4(info.usbVendorId);
      const pid = formatHex4(info.usbProductId);
      this.logSys('info', `Authorized USB port attached: ${vid}:${pid}.`);

      if (this.dom.autoReconnectToggle.checked && !this.port && !this.demoMode) {
        if (this.pendingReconnect || info.usbVendorId === 0x303a) {
          this.pendingReconnect = false;
          this.expectingReset = false;
          await sleep(160);
          await this.openPort(event.target);
        }
      }
    });
  }

  toggleCrt() {
    const enabled = document.body.classList.toggle('crt-enabled');
    this.dom.crtToggle.setAttribute('aria-pressed', String(enabled));
    this.dom.crtStateLabel.textContent = enabled ? 'ON' : 'OFF';
  }

  async toggleDemoMode() {
    if (this.port) {
      await this.disconnect();
    }
    this.demoMode = !this.demoMode;
    this.dom.demoBtn.setAttribute('aria-pressed', String(this.demoMode));
    this.dom.demoStateLabel.textContent = this.demoMode ? 'ON' : 'OFF';

    if (this.demoMode) {
      this.lastPortInfo = { usbVendorId: 0x303a, usbProductId: 0x1001 };
      this.logSys('ok', 'DEMO SIM enabled: Virtual LilyGO T-Embed (ESP32-S3 303A:1001) attached.');
      this.setChipState('app', 'Virtual T-Embed running simulated firmware. Try ENTER BOOTLOADER or HARD RESET.');
      this.appendUart('[SIM] LilyGO T-Embed CC1101 (ESP32-S3) booted.\r\n[SIM] Ready for WebSerial control tests.\r\n');
    } else {
      this.lastPortInfo = null;
      this.logSys('info', 'DEMO SIM disabled.');
      this.setChipState('unknown', 'Connect a LilyGO T-Embed via USB-C data cable to inspect VID:PID and serial ROM signatures.');
    }

    await this.setSignals(false, false, 'init idle', true);
    this.updateUiState();
  }

  async toggleConnection() {
    if (this.demoMode) {
      await this.toggleDemoMode();
      return;
    }

    if (this.port) {
      await this.disconnect();
      return;
    }

    if (!this.hasWebSerial) {
      this.logSys('err', 'Cannot open WebSerial port: navigator.serial is unsupported in this browser.');
      return;
    }

    try {
      const options = this.dom.filterMode.value === 'espressif' ? { filters: ESPRESSIF_FILTERS } : {};
      const selectedPort = await navigator.serial.requestPort(options);
      await this.openPort(selectedPort);
    } catch (err) {
      if (err && err.name === 'NotFoundError') {
        this.logSys('info', 'Port selection cancelled by user.');
      } else {
        this.logSys('err', `Port request failed: ${err?.message || err}`);
      }
    }
  }

  async openPort(targetPort) {
    const baudRate = Number(this.dom.baudSelect.value) || 115200;
    try {
      await targetPort.open({ baudRate });
      this.port = targetPort;
      this.lastPortInfo = targetPort.getInfo ? targetPort.getInfo() : {};

      const label = this.describePort(this.lastPortInfo);
      this.logSys('ok', `Connected to ${label} @ ${baudRate} bps.`);
      this.setChipState('app', `Link active (${label}). Ready to trigger bootloader or hard reset.`);

      await this.setSignals(false, false, 'port opened (idle)');
      this.startReadLoop();
    } catch (err) {
      this.port = null;
      this.logSys('err', `Failed to open serial port: ${err?.message || err}`);
    } finally {
      this.updateUiState();
    }
  }

  async disconnect() {
    this.pendingReconnect = false;
    this.expectingReset = false;
    await this.closePortSilently();
    this.lastPortInfo = null;
    this.logSys('info', 'Serial port disconnected and released (ready for external flasher).');
    this.setChipState('unknown', 'Port released. Reconnect to monitor or toggle control lines.');
    this.updateUiState();
  }

  async closePortSilently() {
    this.readLoopActive = false;

    if (this.reader) {
      try {
        await this.reader.cancel();
      } catch {
        // Ignore stream cancel errors during reset/disconnect
      }
    }

    if (this.readLoopPromise) {
      try {
        await this.readLoopPromise;
      } catch {
        // Ignore read loop unwind errors
      }
      this.readLoopPromise = null;
    }

    if (this.port) {
      try {
        await this.port.close();
      } catch {
        // Port may have already detached during USB reset
      }
      this.port = null;
    }
  }

  async handleBaudChange() {
    if (!this.port || this.demoMode) return;
    const targetPort = this.port;
    this.logSys('info', `Switching UART baud rate to ${this.dom.baudSelect.value} bps...`);
    await this.closePortSilently();
    await this.openPort(targetPort);
  }

  startReadLoop() {
    if (!this.port || !this.port.readable) return;
    this.readLoopActive = true;
    const decoder = new TextDecoder();

    this.readLoopPromise = (async () => {
      while (this.port && this.port.readable && this.readLoopActive) {
        let currentReader = null;
        try {
          currentReader = this.port.readable.getReader();
          this.reader = currentReader;

          while (this.readLoopActive) {
            const { value, done } = await currentReader.read();
            if (done) break;
            if (value && value.length) {
              const text = decoder.decode(value, { stream: true });
              this.appendUart(text);
            }
          }
        } catch (err) {
          if (this.readLoopActive && !this.expectingReset) {
            this.logSys('warn', `Serial read interrupted: ${err?.message || err}`);
          }
          break;
        } finally {
          if (currentReader) {
            try {
              currentReader.releaseLock();
            } catch {
              // Lock may already be released
            }
          }
          this.reader = null;
        }
      }
    })();
  }

  isActiveLink() {
    return Boolean(this.port || this.demoMode);
  }

  async runSequence(name, fn) {
    if (!this.isActiveLink()) {
      this.logSys('warn', `Cannot run "${name}": no T-Embed port connected.`);
      return;
    }
    if (this.isBusy) {
      this.logSys('warn', 'Another hardware sequence is currently executing.');
      return;
    }

    this.isBusy = true;
    this.updateUiState();
    this.logSys('info', `>>> Executing [${name}]...`);

    try {
      await fn();
      this.logSys('ok', `<<< [${name}] sequence complete.`);
    } catch (err) {
      this.logSys('err', `[${name}] error: ${err?.message || err}`);
    } finally {
      this.isBusy = false;
      this.expectingReset = false;
      this.updateUiState();
    }
  }

  async setSignals(dtr, rts, note = '', silent = false) {
    this.dtr = Boolean(dtr);
    this.rts = Boolean(rts);
    this.analyzer.updateState(this.dtr, this.rts);
    this.updatePinMatrixUi();

    if (!silent) {
      const gpio0 = this.dtr ? 'LOW(0V)' : 'HIGH(3.3V)';
      const en = this.rts ? 'LOW(0V)' : 'HIGH(3.3V)';
      this.logSys('sig', `DTR=${this.dtr ? 1 : 0} RTS=${this.rts ? 1 : 0} [GPIO0=${gpio0}, EN=${en}]${note ? ` (${note})` : ''}`);
    }

    if (this.demoMode || !this.port) {
      return;
    }

    try {
      await this.port.setSignals({
        dataTerminalReady: this.dtr,
        requestToSend: this.rts,
      });
    } catch (err) {
      if (this.expectingReset && (err.name === 'NetworkError' || err.name === 'InvalidStateError')) {
        this.logSys('warn', 'USB control pipe dropped during chip reset (expected on native ESP32-S3 USB).');
      } else {
        throw err;
      }
    }
  }

  /**
   * Smart Auto-Combo: Picks the right bootloader sequence by USB VID:PID.
   */
  async smartAutoBootloader() {
    const vid = this.lastPortInfo?.usbVendorId;
    const pid = this.lastPortInfo?.usbProductId;

    if (vid === 0x303a && pid === 0x1001) {
      this.logSys('info', 'Detected ESP32-S3 native USB-Serial-JTAG (303A:1001). Using USBJTAGSerialReset.');
      await this.usbJtagBootloaderReset();
      return;
    }

    if (vid === 0x303a) {
      this.logSys('info', `Detected Espressif TinyUSB/CDC interface (303A:${formatHex4(pid)}). Using 1200bps Magic Touch.`);
      await this.touch1200BootloaderReset();
      return;
    }

    if (vid === 0x10c4 || vid === 0x1a86 || vid === 0x0403) {
      this.logSys('info', `Detected external UART bridge (${formatHex4(vid)}:${formatHex4(pid)}). Using Classic Bootloader Reset.`);
      await this.classicBootloaderReset();
      return;
    }

    this.logSys('info', 'Unknown USB descriptor; attempting USB-JTAG Bootloader Reset first (use [02] 1200bps Touch if running TinyUSB firmware).');
    await this.usbJtagBootloaderReset();
  }

  /**
   * Espressif usb_jtag_bootloader_reset (ESP32-S3 native PID 0x1001).
   * Mirrors esp_pylib/serial_reset.py ordering through (1,1) -> (0,1).
   */
  async usbJtagBootloaderReset() {
    this.expectingReset = true;
    await this.setSignals(false, false, 'JTAG idle');
    await sleep(100);
    await this.setSignals(true, false, 'assert IO0=LOW');
    await sleep(100);
    // Traverse (DTR=1, RTS=1) before (DTR=0, RTS=1) so USB-JTAG bridge latches IO0
    await this.setSignals(true, true, 'traverse (1,1) reset latch', true);
    await sleep(10);
    await this.setSignals(false, true, 'CHIP_EN=LOW reset');
    await sleep(100);
    await this.setSignals(false, false, 'CHIP_EN=HIGH boot into ROM');
    await sleep(140);

    if (this.demoMode) {
      this.emitDemoBootloaderOutput('USB-SERIAL-JTAG');
    }
  }

  /**
   * 1200 bps Magic Touch for TinyUSB / Arduino CDC firmwares (Bruce, Marauder, M5Launcher, etc).
   */
  async touch1200BootloaderReset() {
    this.expectingReset = true;
    this.pendingReconnect = true;

    if (this.demoMode) {
      this.logSys('info', '[SIM] Closing 115200bps stream -> opening at 1200bps...');
      this.setConnectionPill('enumerating', '[RE-ENUM]', 'RE-ENUMERATING');
      await sleep(120);
      await this.setSignals(true, false, '1200bps DTR assert');
      await sleep(80);
      await this.setSignals(false, true, '1200bps DTR drop');
      await sleep(120);
      await this.setSignals(false, false, '1200bps port close');
      await sleep(750);
      this.lastPortInfo = { usbVendorId: 0x303a, usbProductId: 0x1001 };
      this.updateUiState();
      this.emitDemoBootloaderOutput('1200BPS CDC TOUCH');
      return;
    }

    const activePort = this.port;
    if (!activePort) return;

    this.logSys('info', 'Releasing active stream to reopen port at 1200 bps...');
    await this.closePortSilently();
    this.setConnectionPill('enumerating', '[1200BPS]', 'TOUCHING 1200BPS');

    try {
      await activePort.open({ baudRate: 1200 });
      this.port = activePort;
      await this.setSignals(true, false, '1200bps arm DTR=1');
      await sleep(50);
      await this.setSignals(false, true, '1200bps drop DTR=0, RTS=1');
      await sleep(120);
      await this.setSignals(false, false, 'release lines');
    } catch (err) {
      this.logSys('warn', `1200bps touch write warning: ${err?.message || err}`);
    } finally {
      try {
        await activePort.close();
      } catch {
        // Expected if chip immediately resets USB peripheral
      }
      this.port = null;
    }

    this.logSys('info', 'Waiting 1000ms for ESP32-S3 USB re-enumeration into ROM Download Mode...');
    await sleep(1000);

    // If auto-reconnect didn't already attach via 'connect' event, inspect authorized ports
    if (!this.port && this.dom.autoReconnectToggle.checked) {
      try {
        const ports = await navigator.serial.getPorts();
        const jtagPort = ports.find((p) => {
          const info = p.getInfo ? p.getInfo() : {};
          return info.usbVendorId === 0x303a && info.usbProductId === 0x1001;
        });
        const candidate = jtagPort || (ports.includes(activePort) ? activePort : null);
        if (candidate) {
          this.pendingReconnect = false;
          await this.openPort(candidate);
          return;
        }
      } catch {
        // Ignore getPorts errors
      }
      this.logSys('warn', 'Device may have re-enumerated with a new USB PID (0x303A:1001). Click CONNECT T-EMBED if Chromium requires one-time permission for the ROM Download interface.');
    }
  }

  /**
   * Classic Espressif DTR/RTS bootloader reset for external UART bridges.
   */
  async classicBootloaderReset() {
    this.expectingReset = true;
    await this.setSignals(false, true, 'IO0=HIGH, EN=LOW (reset)');
    await sleep(100);
    await this.setSignals(true, false, 'IO0=LOW, EN=HIGH (boot ROM)');
    await sleep(50);
    await this.setSignals(false, false, 'IO0=HIGH (release)');
    await sleep(120);

    if (this.demoMode) {
      this.emitDemoBootloaderOutput('CLASSIC UART');
    }
  }

  /**
   * Hard Reset (pulse CHIP_EN low via RTS while keeping GPIO0 high).
   */
  async hardReset() {
    this.expectingReset = true;
    this.pendingReconnect = true;
    await this.setSignals(false, false, 'ensure IO0=HIGH');
    await sleep(50);
    await this.setSignals(false, true, 'pulse CHIP_EN=LOW (200ms)');
    await sleep(200);
    await this.setSignals(false, false, 'release CHIP_EN=HIGH (boot app)');
    await sleep(220);

    if (this.demoMode) {
      this.emitDemoAppBootOutput();
    }
  }

  async executeDsl(seqStr) {
    const steps = parseCustomDsl(seqStr);
    this.expectingReset = true;
    this.logSys('info', `Parsed ${steps.length} DSL step(s): ${steps.map((s) => s.raw).join(' | ')}`);

    for (const step of steps) {
      if (step.type === 'dtr') {
        await this.setSignals(step.state, this.rts, `DSL ${step.raw}`);
      } else if (step.type === 'rts') {
        await this.setSignals(this.dtr, step.state, `DSL ${step.raw}`);
      } else if (step.type === 'wait') {
        this.logSys('info', `Wait ${step.ms} ms`);
        await sleep(step.ms);
      }
    }

    if (this.demoMode) {
      this.emitDemoBootloaderOutput('CUSTOM DSL');
    }
  }

  async sendSerialText() {
    const raw = this.dom.serialTxInput.value;
    if (!raw && this.dom.lineEndingSelect.value === 'none') return;

    const eolMap = { crlf: '\r\n', lf: '\n', none: '' };
    const payload = raw + (eolMap[this.dom.lineEndingSelect.value] ?? '\r\n');
    this.dom.serialTxInput.value = '';

    if (this.demoMode) {
      this.appendUart(`> ${raw}\r\n[SIM] ACK: "${raw}" received on UART0.\r\n`);
      return;
    }

    if (!this.port || !this.port.writable) {
      this.logSys('warn', 'Port writable stream unavailable.');
      return;
    }

    let writer = null;
    try {
      writer = this.port.writable.getWriter();
      const bytes = new TextEncoder().encode(payload);
      await writer.write(bytes);
      this.logSys('info', `TX (${bytes.length} bytes): ${JSON.stringify(payload)}`);
    } catch (err) {
      this.logSys('err', `UART TX failed: ${err?.message || err}`);
    } finally {
      if (writer) {
        try {
          writer.releaseLock();
        } catch {
          // Ignore
        }
      }
    }
  }

  emitDemoBootloaderOutput(via) {
    const lines = [
      '',
      `ESP-ROM:esp32s3-20210327 (${via})`,
      'Build:Mar 27 2021',
      'rst:0x15 (USB_UART_CHIP_RESET),boot:0x0 (DOWNLOAD(USB/UART0))',
      'Saved PC:0x40049675',
      'waiting for download',
      '',
    ].join('\r\n');
    this.appendUart(lines);
  }

  emitDemoAppBootOutput() {
    const lines = [
      '',
      'ESP-ROM:esp32s3-20210327',
      'Build:Mar 27 2021',
      'rst:0x1 (POWERON),boot:0x8 (SPI_FAST_FLASH_BOOT)',
      'SPIWP:0xee',
      'mode:DIO, clock div:1',
      'entry 0x403c98d0',
      'I (312) T-EMBED: Application firmware running cleanly.',
      '',
    ].join('\r\n');
    this.appendUart(lines);
  }

  appendUart(chunk) {
    this.uartBuffer = (this.uartBuffer + chunk).slice(-8000);
    this.dom.uartLog.textContent += chunk;
    if (this.dom.uartLog.textContent.length > 40000) {
      this.dom.uartLog.textContent = this.dom.uartLog.textContent.slice(-30000);
    }

    if (this.dom.autoscrollToggle.checked) {
      this.dom.uartLog.scrollTop = this.dom.uartLog.scrollHeight;
    }

    this.inspectRomSignatures(this.uartBuffer);
  }

  inspectRomSignatures(text) {
    const bootloaderRegex = /waiting for download|DOWNLOAD\s*\(USB\/UART0\)|boot:0x[0-9a-f]+\s*\([^)]*DOWNLOAD/i;
    const appBootRegex = /SPI_FAST_FLASH_BOOT|entry 0x403|Application firmware running|ESP-IDF v/i;

    const tail = text.slice(-800);
    const lastBootIdx = tail.search(bootloaderRegex);
    const lastAppIdx = tail.search(appBootRegex);

    if (lastBootIdx !== -1 && lastBootIdx >= lastAppIdx) {
      this.setChipState('bootloader', 'ROM Download Mode confirmed in serial stream. Click DISCONNECT before opening ESPTool / WebFlasher.');
      this.dom.romBanner.hidden = false;
      this.dom.romBanner.classList.remove('is-app');
      this.dom.romBannerIcon.textContent = '[★]';
      this.dom.romBannerText.textContent = 'ESP-ROM DOWNLOAD MODE CONFIRMED ("waiting for download") — READY FOR FLASHING';
    } else if (lastAppIdx !== -1) {
      this.setChipState('app', 'Normal flash boot detected (SPI_FAST_FLASH_BOOT). Application firmware is executing.');
      this.dom.romBanner.hidden = false;
      this.dom.romBanner.classList.add('is-app');
      this.dom.romBannerIcon.textContent = '[✓]';
      this.dom.romBannerText.textContent = 'NORMAL APPLICATION BOOT DETECTED (SPI_FAST_FLASH_BOOT)';
    }
  }

  setChipState(state, detail) {
    this.chipState = state;
    this.dom.chipStateBox.dataset.state = state;
    this.dom.chipStateDetail.textContent = detail;

    this.dom.chipStateBadge.className = `state-badge state-${state}`;
    if (state === 'bootloader') {
      this.dom.chipStateBadge.textContent = '[★] ROM DOWNLOAD / BOOTLOADER';
    } else if (state === 'app') {
      this.dom.chipStateBadge.textContent = '[✓] APP RUNNING';
    } else {
      this.dom.chipStateBadge.textContent = '[?] UNKNOWN';
    }
  }

  logSys(kind, message) {
    const row = document.createElement('div');
    row.className = `log-line kind-${kind}`;

    const ts = document.createElement('span');
    ts.className = 'log-ts';
    ts.textContent = `[${getTimestamp()}]`;

    const badge = document.createElement('span');
    badge.className = 'log-kind';
    const labels = { info: 'INF', ok: 'OK ', warn: 'WRN', err: 'ERR', sig: 'SIG' };
    badge.textContent = `[${labels[kind] || 'LOG'}]`;

    const msg = document.createElement('span');
    msg.className = 'log-msg';
    msg.textContent = message;

    row.append(ts, badge, msg);
    this.dom.sysLog.appendChild(row);

    while (this.dom.sysLog.childElementCount > 400) {
      this.dom.sysLog.firstElementChild.remove();
    }

    if (this.dom.autoscrollToggle.checked) {
      this.dom.sysLog.scrollTop = this.dom.sysLog.scrollHeight;
    }
  }

  describePort(info) {
    if (!info || typeof info.usbVendorId !== 'number') {
      return 'GENERIC SERIAL PORT';
    }
    const vid = formatHex4(info.usbVendorId);
    const pid = formatHex4(info.usbProductId);
    const key = `${vid.toLowerCase()}:${pid.toLowerCase()}`;
    const name = USB_IDENTITIES.get(key) || (info.usbVendorId === 0x303a ? 'ESPRESSIF USB DEVICE' : 'USB SERIAL BRIDGE');
    return `${vid}:${pid} [${name}]`;
  }

  setConnectionPill(state, tag, text) {
    this.dom.connectionPill.className = `status-pill status-${state}`;
    this.dom.connectionPill.querySelector('.status-tag').textContent = tag;
    this.dom.connectionText.textContent = text;
  }

  updatePinMatrixUi() {
    this.dom.toggleDtr.setAttribute('aria-pressed', String(this.dtr));
    this.dom.dtrLogicPill.textContent = this.dtr ? 'ASSERTED (1)' : 'DEASSERTED (0)';
    this.dom.dtrLevelText.textContent = this.dtr
      ? 'PIN: 0V LOW (BOOT / IO0 PULLED)'
      : 'PIN: 3.3V HIGH (NORMAL RUN)';

    this.dom.toggleRts.setAttribute('aria-pressed', String(this.rts));
    this.dom.rtsLogicPill.textContent = this.rts ? 'ASSERTED (1)' : 'DEASSERTED (0)';
    this.dom.rtsLevelText.textContent = this.rts
      ? 'PIN: 0V LOW (CHIP IN RESET)'
      : 'PIN: 3.3V HIGH (CHIP ENABLED)';
  }

  updateUiState() {
    const active = this.isActiveLink();
    const controlsDisabled = !active || this.isBusy;

    if (this.demoMode) {
      this.setConnectionPill('demo', '[SIM]', 'DEMO SIM ACTIVE');
      this.dom.usbVidPid.textContent = this.describePort(this.lastPortInfo);
      this.dom.connectBtn.classList.add('is-connected');
      this.dom.connectBtnLabel.textContent = 'EXIT DEMO SIM';
    } else if (this.port) {
      this.setConnectionPill('connected', '[ONLINE]', 'CONNECTED');
      this.dom.usbVidPid.textContent = this.describePort(this.lastPortInfo);
      this.dom.connectBtn.classList.add('is-connected');
      this.dom.connectBtnLabel.textContent = 'DISCONNECT PORT';
    } else {
      this.setConnectionPill('disconnected', '[OFFLINE]', 'DISCONNECTED');
      this.dom.usbVidPid.textContent = '----:---- [NO TARGET]';
      this.dom.connectBtn.classList.remove('is-connected');
      this.dom.connectBtnLabel.textContent = 'CONNECT T-EMBED';
    }

    const actionControls = [
      this.dom.btnSmartBootloader,
      this.dom.btnHardReset,
      this.dom.btnUsbJtag,
      this.dom.btn1200bps,
      this.dom.btnClassic,
      this.dom.toggleDtr,
      this.dom.toggleRts,
      this.dom.btnRunDsl,
      this.dom.serialTxInput,
      this.dom.btnSendTx,
    ];

    for (const el of actionControls) {
      el.disabled = controlsDisabled;
    }

    this.updatePinMatrixUi();
  }
}

new TEmbedApp();
