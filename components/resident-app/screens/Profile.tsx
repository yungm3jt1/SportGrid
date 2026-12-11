"use client";

import { useResident } from "../state/store";
import { profilePhone } from "../state/selectors";
import { BottomNav, NAV_H_CSS } from "../sheet/BottomNav";
import { SheetFooter } from "../sheet/SheetFooter";
import { Button } from "../ui/Button";
import { NavRow } from "../ui/Rows";

// Profil (template.html linie 478–506). Dwa stany: gość (zachęta do logowania) i zalogowany
// (numer telefonu + menu). Ekran siedzi w pełnym arkuszu pod 18-pikselowym uchwytem.

// DEMO: "Metody płatności", "Powiadomienia" i "Pomoc" nie mają jeszcze backendu. Zamiast martwych
// przycisków (prototyp nie miał tu obsługi kliknięcia) pokazujemy krótki komunikat w toaście.
const SOON_TEXT = "Ta sekcja będzie dostępna wkrótce";

export function Profile() {
  const { state, actions, data } = useResident();
  // Dopóki sesja się nie wczyta, nie wiemy, czy pokazać gościa czy konto — nie migamy złym stanem.
  const loggedIn = data.sessionReady && Boolean(data.user);
  const loggedOut = data.sessionReady && !data.user;

  return (
    <div className="absolute inset-0 flex flex-col bg-sg-canvas animate-[sg-fade_260ms_ease]">
      {/* Jak w prototypie: ekran zakrywa uchwyt (inset 0), więc 64 px liczymy od krawędzi — tak samo jak Bilety,
          dzięki czemu nagłówki „Bilety” i „Profil” stoją w tym samym miejscu przy przełączaniu zakładek. */}
      <div className="flex grow flex-col gap-[20px] overflow-y-auto px-[16px] pb-[12px] pt-[calc(var(--sg-top,56px)_+_8px)]">
        <h1 data-sg-focus tabIndex={-1} className="outline-none m-0 text-[34px] font-[800] leading-[1.05] tracking-[-0.035em]">Profil</h1>

        {loggedOut && (
          <div className="flex flex-col gap-[16px]">
            <p className="m-0 text-[15px] leading-[1.5] text-sg-text-2">
              Zaloguj się numerem telefonu, żeby kupować bilety i mieć je zawsze pod ręką. Obiekty możesz przeglądać
              bez konta.
            </p>
            <Button onClick={() => actions.loginFromProfile()}>Zaloguj się</Button>
          </div>
        )}

        {loggedIn && (
          <div className="flex flex-col">
            <div className="flex flex-col gap-[4px] pb-[16px]">
              {/* DEMO: numer z udawanego logowania SMS (sessionStorage), nie z profilu w API. */}
              <span className="text-[22px] font-[700] tracking-[-0.02em]">{profilePhone(state)}</span>
              <span className="text-[14px] text-sg-text-2">Konto demonstracyjne</span>
            </div>
            <NavRow label="Moje bilety" onClick={() => actions.openTickets()} />
            {/* DEMO: domyślna metoda płatności to BLIK (jak w prototypie) — brak zapisanych metod w API. */}
            <NavRow label="Metody płatności" aside="BLIK" onClick={() => actions.showToast(SOON_TEXT)} />
            <NavRow label="Powiadomienia" onClick={() => actions.showToast(SOON_TEXT)} />
            <NavRow label="Pomoc" onClick={() => actions.showToast(SOON_TEXT)} />
            {/* Wylogowanie: sesja demo → null, czyszczenie numeru i toast "Wylogowano" robi akcja. */}
            <NavRow label="Wyloguj się" tone="danger" onClick={() => actions.logout()} />
          </div>
        )}
      </div>
      {/* Miejsce pod nawigacją: przewijana lista kończy się nad nią (nawigacja jest w slocie stopki). */}
      <div aria-hidden="true" className="shrink-0" style={{ height: NAV_H_CSS }} />
      <SheetFooter className="animate-[sg-fade_260ms_ease]">
        <BottomNav active="profile" />
      </SheetFooter>
    </div>
  );
}
