// DEMO: słowniki i stałe prototypu SPORTGRID CONTROL (template.html) — wartości 1:1.
import type { FacStatus, Sev, WizardState } from "./types";

/** Status obiektu → [etykieta, kolor]. */
export const ST: Readonly<Record<FacStatus, readonly [string, string]>> = {
  ok: ["Działa normalnie","#46C28E"],
  warn: ["Ostrzeżenie","#E8A33D"],
  crit: ["Problem krytyczny","#F06363"],
  closed: ["Zamknięty","#8A8A93"],
  offline: ["Brak komunikacji","#8A8A93"],
  setup: ["W konfiguracji","#8A8A93"],
};

/** Waga alertu → [etykieta, kolor]. */
export const SEV: Readonly<Record<Sev, readonly [string, string]>> = {
  crit: ["Krytyczny","#F06363"],
  warn: ["Ostrzeżenie","#E8A33D"],
  info: ["Informacja","#7AA2F7"],
};

/** Kolejność sortowania statusów (najpierw najgorsze). */
export const STORD: Readonly<Record<FacStatus, number>> = {crit:0,warn:1,offline:2,setup:3,closed:4,ok:5};

export const WHENS = {res_end:"Zakończenie rezerwacji",occ:"Zmiana obłożenia",sched:"Harmonogram (godzina)",power:"Przekroczenie progu mocy",night:"Okno nocne 01:00–05:00",warranty:"Termin gwarancji lub przeglądu"} as const;
export type WhenKey = keyof typeof WHENS;

export const ACTS = {off:"Wyłącz urządzenie",on:"Włącz urządzenie",mode:"Zmień tryb pracy (Eco / 30 %)",alert:"Utwórz alert",ticket:"Utwórz zgłoszenie serwisowe"} as const;
export type ActKey = keyof typeof ACTS;

export interface AutoTemplate {
  label: string;
  name: string;
  when: WhenKey;
  conds: string[];
  act: ActKey;
  delay: string;
}
/** Szablony automatyzacji (kolejność = kolejność przycisków). */
export const TPL: Readonly<Record<"light" | "vent" | "power" | "night" | "warranty" | "mode", AutoTemplate>> = {
  light: {label:"Oświetlenie wg dostępności obiektu",name:"Wyłączanie oświetlenia po rezerwacji",when:"res_end",conds:["Brak aktywnych rezerwacji w obiekcie","Brak wykrytego obłożenia (bramki, czujniki obecności)","Urządzenie dostępne do sterowania automatycznego"],act:"off",delay:"10"},
  vent: {label:"Wentylacja wg obłożenia",name:"Wentylacja wg obłożenia",when:"occ",conds:["Obłożenie poniżej 10 osób przez 15 min","Stężenie CO₂ poniżej 800 ppm"],act:"mode",delay:"0"},
  power: {label:"Alert progu mocy umownej",name:"Alert progu mocy umownej 95 %",when:"power",conds:["Moc 15-min powyżej 95 % mocy umownej"],act:"alert",delay:"0"},
  night: {label:"Nietypowe zużycie nocne",name:"Wykrywanie nietypowego zużycia nocnego",when:"night",conds:["Obiekt zamknięty","Zużycie powyżej 150 % mediany nocnej"],act:"alert",delay:"0"},
  warranty: {label:"Przeglądy gwarancyjne",name:"Powiadomienie o przeglądzie gwarancyjnym",when:"warranty",conds:["Urządzenie objęte gwarancją","Brak zaplanowanego przeglądu"],act:"ticket",delay:"0"},
  mode: {label:"Tryby pracy wg harmonogramu",name:"Zatwierdzone tryby pracy wg harmonogramu",when:"sched",conds:["Urządzenie dostępne do sterowania automatycznego"],act:"mode",delay:"0"},
};
export type TplKey = keyof typeof TPL;

/** Punkty danych wykrywane przy teście połączenia: [adres, opis, jednostka]. */
export const POINTS: Readonly<Record<string, readonly (readonly [string, string, string])[]>> = {
  bacnet: [["AV-101","Moc oświetlenia hali","kW"],["BO-112","Oświetlenie hali WŁ/WYŁ","stan"],["AI-204","Temperatura hali","°C"],["AV-310","Wydatek centrali AHU","%"],["AI-415","Stężenie CO₂","ppm"],["BV-501","Alarm węzła cieplnego","stan"]],
  modbus_tcp: [["40001","Moc czynna","kW"],["40003","Energia czynna","kWh"],["40011","Współczynnik mocy cos φ","–"],["40021","Napięcie L1","V"]],
  modbus_rtu: [["30001","Temperatura solanki","°C"],["30005","Ciśnienie ssania","bar"],["30009","Moc sprężarek","kW"]],
  mqtt: [["water/flow","Przepływ wody","m³/h"],["water/total","Licznik wody","m³"],["water/temp","Temperatura wody","°C"]],
  http: [["/occupancy","Obłożenie obiektu","osoby"],["/gates/status","Stan bramek","stan"],["/reservations","Rezerwacje","lista"]],
  esp32: [["relay_1","Przekaźnik obwodu 1","stan"],["ct_1","Moc obwodu 1 (cęgi)","kW"],["temp_1","Temperatura","°C"]],
  manual: [],
};

export const MAPOPTS: readonly string[] = ["Nie mapuj","Oświetlenie","Ogrzewanie","Wentylacja","Klimatyzacja","Woda","Liczniki energii","Pompy obiegowe","Chłodnictwo","Kontrola dostępu","Istniejący BMS","Inne urządzenia"];

/** Stan pustego kreatora (SGW()). Zawsze kopiuj przez blankWizard(). */
export const WIZARD_DEFAULTS: WizardState = {step:1,name:"",type:"",addr:"",lat:"",lng:"",pinned:false,desc:"",mgr:"",photos:0,infra:{"Oświetlenie":true,Ogrzewanie:true,Wentylacja:true,Klimatyzacja:false,Woda:true,"Liczniki energii":true,"Pompy obiegowe":false,"Chłodnictwo":false,"Kontrola dostępu":false,"Istniejący BMS":true,"Inne urządzenia":false},custom:[],newCat:"",equip:[],eqName:"",eqCat:"Oświetlenie",eqKw:"",integ:"bacnet",ip:"",port:"47808",devId:"",auth:"none",user:"",secret:"",serial:"/dev/ttyUSB0",baud:"9600",parity:"N",slave:"1",broker:"",topic:"",endpoint:"",gw:"",pair:"",perm:"read",test:"idle",map:{},skip:false,tariff:"",capKw:"",priceKwh:"",heatT:"",heatPrice:"",waterM3:"",budget:"",maint:"",staff:"",imported:false,sales:false,pubHours:"",maxOcc:"",tickets:false,excl:false,ticketPrice:"",resPrice:"",amen:{Szatnie:false,Prysznice:false,Parking:false,"Wypożyczalnia sprzętu":false},qr:false,eacc:false,saved:""};
