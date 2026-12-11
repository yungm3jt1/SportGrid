// SPORTGRID CONTROL — typy danych firmware. W osobnym nagłówku, bo preprocesor Arduino
// wstawia automatyczne prototypy funkcji na początku .ino — typy zdefiniowane w szkicu byłyby wtedy nieznane.
#pragma once
#include <stdint.h>

static const int MAX_OUTPUTS = 8;

enum OutKind : uint8_t { K_LIGHT = 0, K_SERVO = 1 };

struct Output {
  char key[25];
  OutKind kind;
  int gpio;
  bool activeHigh;  // LIGHT
  int closedDeg;    // SERVO
  int openDeg;
  uint32_t pulseMs;
  int sensorGpio;  // -1 = brak czujnika → stan „niezweryfikowany”
  // stan w czasie pracy
  bool servoAttached;
  bool servoOpen;
  uint32_t servoOpenedAt;
  uint32_t servoHoldMs;
};


struct AckData {
  char result[8];   // SUCCESS | FAILURE
  char reason[40];  // kod błędu (FAILURE)
  char key[25];     // wyjście
  char state[10];   // ON/OFF/LOCKED/UNLOCKED
  int level;        // 0/1, -1 = null (serwo)
};

