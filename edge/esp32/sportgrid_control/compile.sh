#!/usr/bin/env bash
# Kompilacja kontrolna firmware SPORTGRID CONTROL dla ESP32 i ESP32-S3 (npm run esp32:compile).
# Używa arduino-cli z instalacji Arduino IDE (Windows) albo z PATH. Jeśli nie ma config.h,
# tworzy tymczasowy z config.example.h i usuwa go po kompilacji (prawdziwy config.h nie jest ruszany).
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CLI="${ARDUINO_CLI:-}"
if [ -z "$CLI" ]; then
  WIN_CLI="${LOCALAPPDATA:-}/Programs/Arduino IDE/resources/app/lib/backend/resources/arduino-cli.exe"
  if [ -n "${LOCALAPPDATA:-}" ] && [ -x "$WIN_CLI" ]; then CLI="$WIN_CLI"; elif command -v arduino-cli >/dev/null; then CLI="arduino-cli"; else
    echo "Brak arduino-cli. Zainstaluj Arduino IDE 2.x lub arduino-cli, potem:" >&2
    echo "  arduino-cli core install esp32:esp32 && arduino-cli lib install ArduinoJson@7.4.2" >&2
    exit 2
  fi
fi
TEMP_CFG=0
if [ ! -f "$DIR/config.h" ]; then cp "$DIR/config.example.h" "$DIR/config.h"; TEMP_CFG=1; fi
cleanup() { if [ "$TEMP_CFG" = 1 ]; then rm -f "$DIR/config.h"; fi; }
trap cleanup EXIT
"$CLI" lib list 2>/dev/null | grep -q '^ArduinoJson ' || "$CLI" lib install "ArduinoJson@7.4.2"
for FQBN in ${FQBNS:-esp32:esp32:esp32 esp32:esp32:esp32s3}; do
  echo "=== $FQBN ==="
  "$CLI" compile --fqbn "$FQBN" --build-path "$DIR/build/${FQBN//:/_}" "$DIR"
done
echo "OK: firmware skompilowany (0 błędów)."
