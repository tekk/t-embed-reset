# T-EMBED // NETRUNNER RESET CONSOLE

A zero-dependency **WebSerial** Single-Page Application (SPA) hosted on GitHub Pages that lets you reset your **LilyGO T-Embed / T-Embed CC1101 (ESP32-S3)** or put it into **ROM Bootloader (Download Mode)** without opening the case to press the internal hardware reset button.

**Live App:** [https://tekk.github.io/t-embed-reset/](https://tekk.github.io/t-embed-reset/)

## Features

- **No-Case-Opening Bootloader Entry:**
  - **Smart Auto-Combo:** Detects your T-Embed's USB `VID:PID` and picks the right reset strategy automatically.
  - **`[01]` USB-JTAG Bootloader (`0x303A:1001`):** Executes Espressif's `usb_jtag_bootloader_reset` DTR/RTS pulse train (`D0R0 -> D1R0 -> D1R1 -> D0R1 -> D0R0`) directly over WebSerial.
  - **`[02]` 1200bps Magic Touch:** Reopens TinyUSB / Arduino / Bruce / Marauder / M5Launcher CDC ports at `1200 bps` and drops `DTR` to jump into ROM Download Mode.
  - **`[03]` Classic UART Bootloader:** Standard `DTR`/`RTS` auto-reset sequence for external `CP210x`, `CH340`, or `FTDI` bridges.
- **One-Click Hard Reset:** Pulses `CHIP_EN` low via `RTS` (`200ms`) to reboot stuck firmware or exit ROM Bootloader back into your application.
- **Live 4-Channel Logic Analyzer:** Real-time `<canvas>` waveform showing `DTR (Host)`, `RTS (Host)`, `GPIO0 (Boot Strap)`, and `CHIP_EN (Reset)`.
- **Custom Sequence DSL Lab:** Execute Espressif-style pipe sequences (`D0|R0|W100|D1|R0|W100|D0|R1|W100|D0|R0`).
- **Live Serial Terminal & ESP-ROM Sniffer:** Streams UART output and automatically detects `ESP-ROM` / `waiting for download` / `SPI_FAST_FLASH_BOOT` signatures.
- **Offline Demo Sim Mode:** Test every sequence, waveform, and ROM readout without plugging in hardware.

## Browser Requirements

- Uses the browser **WebSerial API** (`navigator.serial`).
- Supported on **Google Chrome**, **Microsoft Edge**, **Brave**, **Opera**, and **Arc** over HTTPS (or `localhost`).
- Remember to use a **USB-C data cable** (not charge-only). Once the terminal confirms `waiting for download`, click **DISCONNECT PORT** so your flasher (`esptool`, M5Burner, Bruce WebFlasher, etc.) can claim the serial port.

## Local Development

Serve the repository root with any static HTTP server:

```sh
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

---

Coded with `<3` by [@tekk](https://github.com/tekk)
