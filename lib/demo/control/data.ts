// DEMO: dane demonstracyjne SPORTGRID CONTROL — przeniesione 1:1 z zatwierdzonego prototypu (template.html, SGD()).
// DEMO: to NIE są dane ani statystyki MOSiR Lublin; w UI zawsze z etykietą „Dane demonstracyjne”.
// Plik wygenerowany skryptem (eval prototypu → literały), więc liczby i teksty są dokładnie takie jak w projekcie.
import type { Alert, AutoHistRow, Automation, CalEvent, Device, Facility, FinRow, Integration, LedgerRow, LogEntry, Maint, Opp, Ticket, UserRow } from "./types";

/** DEMO: 7 obiektów sieci (mapa x/y w % schematu, lb = strona etykiety). */
export const FACILITIES: readonly Facility[] = [
  {id:"aqua",lb:"l",name:"Aqua Lublin",type:"Pływalnia",addr:"al. Zygmuntowskie 4",status:"warn",occ:412,cap:900,kw:486,eToday:7420,opToday:11640,wToday:1890,dOn:64,dAll:66,x:54,y:56,mgr:"Anna Kowalczyk",hours:"06:00–22:00",area:"12 400 m²",sys:"BMS (BACnet/IP) · Modbus TCP · MQTT",tiles:[["Temp. wody, niecka sportowa","27,4 °C",""],["Temp. powietrza, hala","30,1 °C",""],["Wilgotność hali","58 %",""],["Chlor wolny","0,42 mg/l",""],["Przepływ obiegu","412 m³/h",""],["AHU-2 w nocy","100 %","warn"]],infra:[["Pompy obiegowe PC-1 do PC-6","5 z 6 w pracy","ok","PC-AQ-3"],["Centrala wentylacyjna AHU-2","100 % poza harmonogramem","warn","AHU-AQ-2"],["Węzeł cieplny","Tryb pogodowy, 1,2 MW","ok",""],["Uzdatnianie wody","Praca normalna","ok",""],["Wodomierz główny","7,8 m³/h","ok","WM-AQ-1"]],inc:[["02.12","Spadek chloru wolnego do 0,21 mg/l","Zamknięte"],["20.11","Wymiana łożyska pompy PC-2","Zamknięte"]]},
  {id:"h2o",lb:"r",name:"Strefa H2O",type:"Pływalnia",addr:"al. Zygmuntowskie 4",status:"warn",occ:138,cap:350,kw:142,eToday:2360,opToday:3820,wToday:1140,dOn:28,dAll:28,x:58.5,y:52,mgr:"Paweł Nowak",hours:"06:00–22:00",area:"3 900 m²",sys:"Modbus TCP · MQTT (wodomierze)",tiles:[["Temp. wody","29,8 °C",""],["Przepływ obiegu","96 m³/h",""],["Woda nocą, 01–05","2,4 m³/h","warn"],["Chlor wolny","0,38 mg/l",""],["Temp. powietrza","31,2 °C",""],["Woda dziś","74 m³",""]],infra:[["Pompy obiegowe","2 z 2 w pracy","ok",""],["Zawór uzupełniania niecki","Podejrzenie nieszczelności","warn",""],["Wentylacja AHU-1","Auto","ok",""],["Wodomierz główny","3,1 m³/h","ok","WM-H2-1"]],inc:[["12.11","Wyciek na spłuczce, szatnia męska","Zamknięte"]]},
  {id:"ice",lb:"l",name:"Icemania",type:"Lodowisko",addr:"al. Zygmuntowskie 4",status:"ok",occ:96,cap:400,kw:318,eToday:4860,opToday:5410,wToday:230,dOn:32,dAll:32,x:51.5,y:61,mgr:"Krzysztof Zając",hours:"08:00–22:00",area:"1 800 m² tafli",sys:"Modbus RTU (agregaty) · Bramka ESP32 · Modbus TCP",tiles:[["Temp. tafli","−4,8 °C",""],["Temp. solanki, zasilanie","−9,6 °C",""],["Moc agregatów","182 kW",""],["COP chłodzenia","2,9",""],["Odzysk ciepła","64 kW",""],["Wilgotność hali","62 %",""]],infra:[["Agregat chłodniczy CH-1","Praca, 2 sprężarki","ok","CH-IC-1"],["Agregat chłodniczy CH-2","Rezerwa","ok",""],["Pompy solanki","2 z 2 w pracy","ok",""],["Czujnik temperatury tafli","−4,8 °C","ok","TS-IC-1"],["Oświetlenie tafli","Wg harmonogramu","ok","OSW-IC-1"]],inc:[["28.11","Alarm ciśnienia ssania CH-2","Zamknięte"]]},
  {id:"globus",lb:"r",name:"Hala Globus",type:"Hala sportowa",addr:"ul. Kazimierza Wielkiego 8",status:"warn",occ:0,cap:600,kw:74,eToday:1090,opToday:2480,wToday:60,dOn:22,dAll:24,x:40,y:34,mgr:"Ewa Mazur",hours:"07:00–23:00",area:"4 200 m²",sys:"BMS (BACnet/IP) · Modbus TCP · System rezerwacji (API)",tiles:[["Oświetlenie hali","48,0 kW","warn"],["Obłożenie","0 osób",""],["Temp. hali","18,6 °C",""],["CO₂","540 ppm",""],["Wentylacja AHU","11,4 kW",""],["Ostatnia rezerwacja","do 20:30",""]],infra:[["Oświetlenie hali głównej OSW-HG-01","WŁ, tryb ręczny, brak rezerwacji","warn","OSW-HG-01"],["Centrala wentylacyjna AHU-HG-1","Auto wg obłożenia","ok","AHU-HG-1"],["Węzeł cieplny","Pogodowy, 142 kW ciepła","ok","WC-HG-1"],["Kontrola dostępu","Offline od 18:41","warn","ACC-HG-1"],["Licznik główny EM-HG-0","Pomiar co 1 min","ok","EM-HG-0"]],inc:[["09.12","Awaria czytnika bramki wejściowej","Otwarte"],["18.11","Przepalona oprawa, strefa C","Zamknięte"]]},
  {id:"csr",lb:"r",name:"CSR Łabędzia",type:"Kompleks rekreacyjny",addr:"ul. Łabędzia 4",status:"crit",occ:64,cap:250,kw:96,eToday:1640,opToday:2690,wToday:610,dOn:18,dAll:19,x:29,y:64,mgr:"Marek Wójcik",hours:"06:00–22:00",area:"5 100 m²",sys:"Modbus TCP · HTTP API",tiles:[["Moc 15-min teraz","96 kW",""],["Szczyt dziś, 18:15","312 kW","crit"],["Moc umowna","300 kW",""],["Pompa obiegowa P2","Awaria","crit"],["Temp. wody","27,1 °C",""],["Pompa ciepła PCI-1","64 kW",""]],infra:[["Pompa obiegowa P2","Brak przepływu","crit","PC-CS-2"],["Pompa obiegowa P3 (rezerwa)","Gotowa, start lokalny","ok",""],["Pompa ciepła PCI-1","Praca","ok","PCI-CS-1"],["Wentylacja hali sportowej","Auto","ok",""],["Kompensacja mocy biernej","Brak urządzenia","warn",""]],inc:[["10.12","Awaria pompy obiegowej P2","Otwarte"],["10.12","Przekroczenie mocy umownej","Otwarte"]]},
  {id:"arena",lb:"r",name:"Arena Lublin",type:"Stadion",addr:"ul. Stadionowa 1",status:"closed",occ:0,cap:15500,kw:38,eToday:590,opToday:1410,wToday:40,dOn:40,dAll:41,x:51,y:80,mgr:"Tomasz Lis",hours:"Wg wydarzeń",area:"Murawa 105 × 68 m",sys:"BMS (BACnet/IP) · HTTP API",tiles:[["Oświetlenie zewnętrzne","21 kW","warn"],["Podgrzewanie murawy","Wyłączone",""],["Temp. murawy","3,1 °C",""],["Moc bazowa","17 kW",""],["Najbliższe wydarzenie","brak w tym tyg.",""],["Stan obiektu","Zamknięty",""]],infra:[["Oświetlenie zewnętrzne OSW-AR-EXT","WŁ, automatyzacja bez potwierdzenia","warn","OSW-AR-EXT"],["Podgrzewanie murawy","Wyłączone","ok",""],["Maszty oświetleniowe","Wyłączone","ok",""],["Węzeł cieplny","Tryb dyżurny","ok",""]],inc:[["10.12","Automatyzacja bez potwierdzenia wykonania","Otwarte"]]},
  {id:"bys",lb:"r",name:"Stadion Bystrzyca",type:"Stadion",addr:"al. Zygmuntowskie 5",status:"offline",occ:null,cap:13000,kw:null,eToday:null,opToday:null,wToday:null,dOn:0,dAll:12,x:61.5,y:59,mgr:"Tomasz Lis",hours:"08:00–20:00",area:"Tor 370 m",sys:"Bramka ESP32 (LTE)",tiles:[["Ostatni pakiet","19:58","warn"],["Punkty danych","12 bez aktualizacji","warn"],["Moc","brak danych",""],["Obłożenie","brak danych",""],["Bramka GW-BY-01","Offline","warn"],["Łącze","LTE",""]],infra:[["Bramka ESP32 GW-BY-01","Brak komunikacji od 19:58","warn","GW-BY-01"],["Licznik energii (przez bramkę)","Brak danych","warn",""],["Oświetlenie toru","Stan nieznany","warn",""]],inc:[["10.12","Utrata komunikacji z bramką","Otwarte"]]},
];

/** DEMO: koszty i przychody miesięczne (zł) per obiekt. */
export const FIN: Readonly<Record<string, FinRow>> = {
  aqua: {en:214800,heat:96400,water:38900,rev:412600,vis:41200,hrs:480,bud:338000,integ:18400},
  h2o: {en:68200,heat:31500,water:21400,rev:118300,vis:14800,hrs:480,bud:112000,integ:8200},
  ice: {en:142600,heat:12100,water:6800,rev:96400,vis:16900,hrs:420,bud:158000,integ:12600},
  globus: {en:38400,heat:41200,water:3100,rev:52800,vis:7400,hrs:480,bud:79000,integ:9800},
  csr: {en:46100,heat:22800,water:14600,rev:71900,vis:11300,hrs:480,bud:86000,integ:10200},
  arena: {en:31900,heat:18700,water:4200,rev:64000,vis:38600,hrs:96,bud:58000,integ:11600},
  bys: {en:12300,heat:3900,water:1600,rev:9800,vis:2100,hrs:300,bud:18000,integ:7200},
};

/** DEMO: 19 urządzeń prototypu (sterowanie symulowane w przeglądarce). */
export const DEVICES: readonly Device[] = [
  {id:"OSW-HG-01",name:"Oświetlenie hali głównej, strefy A–C",fac:"globus",cat:"Oświetlenie",proto:"BACnet/IP",kind:"ext",online:true,last:"2 s temu",st:"on",mode:"Ręczny",kw:48,res:2.1,ctl:"control",auto:"Brak",modes:["Auto (wg rezerwacji)","Ręczny","Eco 50 %"],sched:"07:00–23:00",params:[["Tryb","Ręczny (od 16:58)"],["Poziom","100 %"],["Opraw w pracy","96 z 96"],["Źródło sterowania","BMS hali, obiekt BACnet BO-112"],["Licznik","EM-HG-0, kanał 3"],["Obłożenie hali","0 osób od 20:31"]],fails:[["18.11","Przepalona oprawa, strefa C","Wymieniona 19.11"]]},
  {id:"OSW-HG-02",name:"Oświetlenie korytarzy i szatni",fac:"globus",cat:"Oświetlenie",proto:"BACnet/IP",kind:"ext",online:true,last:"2 s temu",st:"on",mode:"Harmonogram",kw:3.2,res:0.4,ctl:"control",auto:"Harmonogram nocny",modes:["Harmonogram","Ręczny"],sched:"06:30–23:15",params:[["Tryb","Harmonogram"],["Poziom","100 %"]],fails:[]},
  {id:"AHU-HG-1",name:"Centrala wentylacyjna hali",fac:"globus",cat:"Wentylacja",proto:"BACnet/IP",kind:"ext",online:true,last:"5 s temu",st:"on",mode:"Auto",kw:11.4,res:0.3,ctl:"control",auto:"Wentylacja wg obłożenia",modes:["Auto","Nocny 30 %","100 %"],sched:"06:30–23:00",params:[["Wydatek","8 400 m³/h"],["Temp. nawiewu","19,5 °C"],["CO₂ wywiew","540 ppm"]],fails:[]},
  {id:"WC-HG-1",name:"Węzeł cieplny",fac:"globus",cat:"Ogrzewanie",proto:"Modbus TCP",kind:"ext",online:true,last:"10 s temu",st:"on",mode:"Pogodowy",kw:1.8,ctl:"read",crit:true,auto:"Brak",params:[["Moc cieplna","142 kW"],["Temp. zasilania","68 °C"]],fails:[]},
  {id:"EM-HG-0",name:"Licznik energii główny",fac:"globus",cat:"Liczniki energii",proto:"Modbus TCP",kind:"ext",online:true,last:"1 s temu",st:"meas",mode:"Pomiar",kw:null,ctl:"read",auto:"Brak",params:[["Moc czynna","74,0 kW"],["cos φ","0,93"]],fails:[]},
  {id:"ACC-HG-1",name:"Kontrola dostępu, wejście główne",fac:"globus",cat:"Kontrola dostępu",proto:"HTTP API",kind:"ext",online:false,last:"18:41",st:"unknown",mode:"Brak danych",kw:null,ctl:"read",crit:true,auto:"Brak",params:[],fails:[["09.12","Awaria czytnika bramki","Zgłoszenie ZG-1042"]]},
  {id:"AHU-AQ-2",name:"Centrala wentylacyjna hali basenowej AHU-2",fac:"aqua",cat:"Wentylacja",proto:"BACnet/IP",kind:"ext",online:true,last:"4 s temu",st:"on",mode:"100 %",kw:38.6,res:16.6,ctl:"approval",auto:"Brak",modes:["Auto","Nocny 30 %","100 %"],sched:"05:30–23:00",params:[["Wydatek","24 000 m³/h"],["Wilgotność wywiewu","58 %"]],fails:[]},
  {id:"PC-AQ-3",name:"Pompa obiegowa niecki sportowej PC-3",fac:"aqua",cat:"Pompy obiegowe",proto:"Modbus TCP",kind:"ext",online:true,last:"3 s temu",st:"on",mode:"Falownik 85 %",kw:22,ctl:"locked",crit:true,auto:"Nocny tryb pomp obiegowych",params:[["Przepływ","138 m³/h"],["Ciśnienie","2,3 bar"]],fails:[]},
  {id:"WM-AQ-1",name:"Wodomierz główny",fac:"aqua",cat:"Woda",proto:"MQTT",kind:"ext",online:true,last:"30 s temu",st:"meas",mode:"7,8 m³/h",kw:null,ctl:"read",auto:"Wykrywanie nocnego zużycia wody",params:[],fails:[]},
  {id:"WM-H2-1",name:"Wodomierz główny",fac:"h2o",cat:"Woda",proto:"MQTT",kind:"ext",online:true,last:"30 s temu",st:"meas",mode:"3,1 m³/h",kw:null,ctl:"read",auto:"Wykrywanie nocnego zużycia wody",params:[],fails:[]},
  {id:"CH-IC-1",name:"Agregat chłodniczy CH-1",fac:"ice",cat:"Chłodnictwo",proto:"Modbus RTU",kind:"ext",online:true,last:"6 s temu",st:"on",mode:"2 sprężarki",kw:182,ctl:"locked",crit:true,auto:"Brak",params:[["Temp. solanki","−9,6 °C"],["Ciśnienie ssania","2,1 bar"]],fails:[]},
  {id:"TS-IC-1",name:"Czujnik temperatury tafli",fac:"ice",cat:"Chłodnictwo",proto:"Bramka ESP32",kind:"phys",online:true,last:"15 s temu",st:"meas",mode:"−4,8 °C",kw:null,ctl:"read",auto:"Brak",params:[],fails:[]},
  {id:"OSW-IC-1",name:"Oświetlenie tafli",fac:"ice",cat:"Oświetlenie",proto:"Bramka ESP32",kind:"phys",online:true,last:"15 s temu",st:"on",mode:"Harmonogram",kw:14,res:0.6,ctl:"control",auto:"Brak",modes:["Harmonogram","Ręczny","Eco 50 %"],sched:"08:00–22:15",params:[["Poziom","100 %"]],fails:[]},
  {id:"PC-CS-2",name:"Pompa obiegowa P2",fac:"csr",cat:"Pompy obiegowe",proto:"Modbus TCP",kind:"ext",online:true,last:"3 s temu",st:"fault",mode:"Awaria",kw:0,ctl:"locked",crit:true,auto:"Brak",params:[["Przepływ","0 m³/h"],["Ciśnienie","0,4 bar"]],fails:[["10.12","Brak przepływu, zatrzymanie","Zgłoszenie ZG-1043"]]},
  {id:"PCI-CS-1",name:"Pompa ciepła PCI-1",fac:"csr",cat:"Ogrzewanie",proto:"Modbus TCP",kind:"ext",online:true,last:"4 s temu",st:"on",mode:"Auto",kw:64,res:1.2,ctl:"approval",auto:"Alert mocy umownej 95 %",modes:["Auto","Ograniczenie 70 %"],sched:"05:00–22:00",params:[["COP","3,4"],["Temp. zasilania","52 °C"]],fails:[]},
  {id:"OSW-AR-EXT",name:"Oświetlenie zewnętrzne stadionu",fac:"arena",cat:"Oświetlenie",proto:"HTTP API",kind:"ext",online:true,last:"41 s temu",st:"on",mode:"Wg zmierzchu",kw:21,res:0.8,ctl:"control",fail:true,auto:"Oświetlenie zewnętrzne wg zmierzchu",modes:["Wg zmierzchu","Ręczny"],sched:"15:45–23:00",params:[["Obwody","4 z 4"]],fails:[["10.12","Brak potwierdzenia polecenia, 16:12","Otwarte"]]},
  {id:"GW-BY-01",name:"Bramka ESP32, rozdzielnia R1",fac:"bys",cat:"Bramki",proto:"Bramka ESP32",kind:"phys",online:false,last:"19:58",st:"unknown",mode:"Brak danych",kw:null,ctl:"read",auto:"Brak",params:[],fails:[["10.12","Utrata łącza LTE","Otwarte"]]},
];

export const ALERTS: readonly Alert[] = [
  {id:"A1",sev:"crit",cat:"Przekroczenie mocy umownej",fac:"csr",time:"18:15",title:"Moc 15-min 312 kW przy mocy umownej 300 kW",tel:"Szczyt 312 kW o 18:15; trzy okresy 15-min powyżej 300 kW od 17:45; start pompy ciepła PCI-1 o 17:40.",impact:"ok. 2 760 zł opłaty za nadwyżkę (szac.)",rec:"Przesuń start PCI-1 o 30 min i dodaj automatyzację limitu mocy 95 %.",who:"Marek Wójcik",st:"Nowy",dev:"PCI-CS-1"},
  {id:"A2",sev:"crit",cat:"Awaria urządzenia",fac:"csr",time:"20:52",title:"Pompa obiegowa P2: brak przepływu",tel:"Przepływ 0 m³/h, prąd silnika 0 A, ciśnienie spadło z 2,1 do 0,4 bar w 40 s.",impact:"Ryzyko zamknięcia basenu; utracony przychód ok. 1 900 zł/dzień",rec:"Uruchom lokalnie pompę rezerwową P3. Serwis w ramach gwarancji (do 31.03.2027).",who:"Tomasz Lis",st:"Potwierdzony",dev:"PC-CS-2"},
  {id:"A3",sev:"warn",cat:"Nadmierne zużycie energii",fac:"globus",time:"20:40",title:"Oświetlenie hali włączone bez rezerwacji i obecności",tel:"OSW-HG-01: 48,0 kW od 20:30; obłożenie 0 osób; ostatnia rezerwacja zakończona 20:30; tryb ręczny od 16:58.",impact:"44,16 zł/h; ok. 1 170 zł/mies. przy obecnej powtarzalności",rec:"Wyłącz OSW-HG-01 i utwórz automatyzację wyłączania po zakończeniu rezerwacji.",who:"",st:"Nowy",dev:"OSW-HG-01"},
  {id:"A4",sev:"warn",cat:"Anomalia zużycia wody",fac:"h2o",time:"03:10",title:"Nocne zużycie wody 2,4 m³/h przy normie 0,3 m³/h",tel:"Dziewięć kolejnych nocy z przepływem 2,2 do 2,6 m³/h w oknie 01:00–05:00 przy zamkniętym obiekcie.",impact:"ok. 7 157 zł/mies.",rec:"Sprawdź zawór uzupełniania niecki i spłuczki w szatniach.",who:"Paweł Nowak",st:"W trakcie",dev:"WM-H2-1"},
  {id:"A5",sev:"warn",cat:"Nadmierne zużycie energii",fac:"aqua",time:"wczoraj 23:05",title:"AHU-2 pracuje na 100 % poza harmonogramem",tel:"23:05–05:30 wydatek 100 % zamiast 30 %; nadwyżka ok. 22 kW przez 6,5 h.",impact:"ok. 3 947 zł/mies.",rec:"Przywróć tryb nocny 30 % i dodaj automatyzację harmonogramu.",who:"",st:"Nowy",dev:"AHU-AQ-2"},
  {id:"A6",sev:"warn",cat:"Urządzenie offline",fac:"bys",time:"19:58",title:"Bramka ESP32 GW-BY-01 bez komunikacji",tel:"Ostatni pakiet 19:58; 12 punktów danych bez aktualizacji; poziom sygnału LTE przed utratą −109 dBm.",impact:"Brak monitoringu kosztów obiektu",rec:"Sprawdź zasilanie rozdzielni R1 i łącze LTE bramki.",who:"",st:"Nowy",dev:"GW-BY-01"},
  {id:"A7",sev:"warn",cat:"Błąd automatyzacji",fac:"arena",time:"16:12",title:"„Oświetlenie zewnętrzne wg zmierzchu” bez potwierdzenia",tel:"Polecenie wysłane 16:12, brak potwierdzenia z API w 5 s; moc obwodu 21 kW.",impact:"ok. 19 zł/h pracy poza harmonogramem",rec:"Sprawdź połączenie z API oświetlenia i ponów polecenie.",who:"",st:"Nowy",dev:"OSW-AR-EXT"},
  {id:"A8",sev:"info",cat:"Zbliżający się przegląd techniczny",fac:"globus",time:"15.12.2026",title:"Przegląd instalacji elektrycznej (5-letni)",tel:"Termin ustawowy 15.12.2026; wykonawca z umowy ramowej.",impact:"Koszt planowany 2 400 zł",rec:"Potwierdź termin z wykonawcą.",who:"Ewa Mazur",st:"Zaplanowany",dev:""},
  {id:"A9",sev:"info",cat:"Wygasająca gwarancja",fac:"ice",time:"28.02.2027",title:"Gwarancja agregatu CH-1 wygasa za 80 dni",tel:"Zaplanowano zewnętrzny przegląd za 6 800 zł; gwarancja obejmuje przegląd w ASO.",impact:"6 800 zł do uniknięcia (jednorazowo)",rec:"Zamów przegląd gwarancyjny zamiast zewnętrznego.",who:"",st:"Nowy",dev:"CH-IC-1"},
  {id:"A10",sev:"info",cat:"Wygasająca gwarancja",fac:"aqua",time:"31.01.2027",title:"Gwarancja pompy PC-3 wygasa za 52 dni",tel:"Ostatni przegląd 06.2026; drgania łożysk w normie.",impact:"Przegląd w ramach gwarancji: 0 zł",rec:"Zaplanuj przegląd gwarancyjny przed 31.01.2027.",who:"",st:"Nowy",dev:"PC-AQ-3"},
];

export const OPPS: readonly Opp[] = [
  {id:"o1",title:"Zbędne oświetlenie",fac:"globus",cat:"Oświetlenie",problem:"Oświetlenie hali (48 kW) pracuje bez rezerwacji i bez obecności osób. Teraz: od 20:30.",data:"19 zdarzeń w ciągu 30 dni, łącznie 26,5 h; 1 272 kWh; licznik EM-HG-0 kanał 3, system rezerwacji, bramki wejściowe.",cost:"1 170 zł/mies.",action:"Wyłącz OSW-HG-01 i dodaj automatyzację wyłączania 10 min po zakończeniu rezerwacji.",impl:"0 zł (istniejący BMS)",implN:0,ben:"1 170 zł/mies.",benN:1170,kind:"save",pay:"Natychmiast",eff:"Niski",effN:1,conf:92,dev:"OSW-HG-01",st:"Nowa",short:"48 kW bez rezerwacji od 20:30"},
  {id:"o2",title:"Nadmierna moc umowna",fac:"aqua",cat:"Moc umowna",problem:"Moc umowna 1 200 kW, a maksymalna moc 15-min w ostatnich 12 mies. to 868 kW.",data:"Profil mocy 15-min z licznika rozliczeniowego, 12 mies.; faktury OSD XII.2025–XI.2026.",cost:"4 600 zł/mies. opłat stałych ponad potrzebę",action:"Wniosek do OSD o obniżenie mocy umownej do 950 kW (zapas 9 %).",impl:"0 zł, formalności 1–2 okresy rozliczeniowe",implN:0,ben:"4 600 zł/mies.",benN:4600,kind:"save",pay:"Natychmiast po zmianie umowy",eff:"Średni",effN:2,conf:86,dev:"",st:"Nowa",short:"868 kW szczytu przy 1 200 kW umownej"},
  {id:"o3",title:"Nocne zużycie wody",fac:"h2o",cat:"Woda",problem:"Przepływ 2,4 m³/h w nocy przy zamkniętym obiekcie (norma 0,3 m³/h).",data:"Wodomierz WM-H2-1 (MQTT), 9 nocy, okno 01:00–05:00.",cost:"7 157 zł/mies. (504 m³ × 14,20 zł)",action:"Inspekcja zaworu uzupełniania niecki i spłuczek; naprawa.",impl:"1 800 zł",implN:1800,ben:"7 157 zł/mies.",benN:7157,kind:"save",pay:"8 dni",eff:"Niski",effN:1,conf:71,dev:"WM-H2-1",st:"Do analizy",short:"2,4 m³/h przy zamkniętym obiekcie"},
  {id:"o4",title:"Wentylacja poza harmonogramem",fac:"aqua",cat:"Wentylacja",problem:"AHU-2 pracuje 100 % w godz. 23:00–05:30 zamiast 30 %.",data:"BMS (BACnet/IP) AHU-2, 30 nocy; moc z licznika podrzędnego.",cost:"3 947 zł/mies.",action:"Przywróć tryb nocny 30 % i dodaj automatyzację harmonogramu.",impl:"0 zł",implN:0,ben:"3 947 zł/mies.",benN:3947,kind:"save",pay:"Natychmiast",eff:"Niski",effN:1,conf:88,dev:"AHU-AQ-2",st:"Nowa",short:"100 % w nocy zamiast 30 %"},
  {id:"o5",title:"Opłaty za energię bierną",fac:"csr",cat:"Energia bierna",problem:"tg φ 0,62 przy progu 0,4 generuje opłaty za energię bierną.",data:"Faktury OSD, 6 mies.; pomiar cos φ z licznika głównego.",cost:"1 340 zł/mies.",action:"Montaż automatycznego kompensatora mocy biernej.",impl:"14 500 zł",implN:14500,ben:"1 340 zł/mies.",benN:1340,kind:"save",pay:"10,8 mies.",eff:"Wysoki",effN:3,conf:79,dev:"",st:"Nowa",short:"tg φ 0,62 przy progu 0,4"},
  {id:"o6",title:"Zawyżona moc cieplna",fac:"globus",cat:"Moc cieplna",problem:"Zamówiona moc cieplna 0,62 MW, szczyt sezonu 0,41 MW.",data:"Licznik ciepła węzła WC-HG-1, sezon 2025/26.",cost:"1 150 zł/mies. opłaty stałej ponad potrzebę",action:"Wniosek do dostawcy ciepła o zmianę na 0,48 MW.",impl:"0 zł",implN:0,ben:"1 150 zł/mies.",benN:1150,kind:"save",pay:"Natychmiast po zmianie",eff:"Średni",effN:2,conf:74,dev:"",st:"Nowa",short:"0,41 MW szczytu przy 0,62 MW"},
  {id:"o7",title:"Niewykorzystane godziny basenu",fac:"aqua",cat:"Przychód",problem:"Tory 1–3 we wt. i czw. 06:00–08:00 mają obłożenie 14 %.",data:"System rezerwacji i bramki, 12 tygodni.",cost:"Utracony przychód ok. 4 200 zł/mies.",action:"Sprzedaż rezerwacji na wyłączność dla klubów i szkół.",impl:"0 zł",implN:0,ben:"+4 200 zł/mies. przychodu",benN:4200,kind:"rev",pay:"Natychmiast",eff:"Niski",effN:1,conf:63,dev:"",st:"Nowa",short:"Obłożenie 14 % rano, wt. i czw."},
  {id:"o8",title:"Serwis w ramach gwarancji",fac:"ice",cat:"Utrzymanie",problem:"Zaplanowano płatny przegląd zewnętrzny agregatu CH-1, objętego gwarancją do 28.02.2027.",data:"Rejestr gwarancji, umowa serwisowa, harmonogram przeglądów.",cost:"6 800 zł (jednorazowo)",action:"Zamów przegląd w ASO w ramach gwarancji, anuluj zlecenie zewnętrzne.",impl:"0 zł",implN:0,ben:"6 800 zł jednorazowo",benN:6800,kind:"once",pay:"Natychmiast",eff:"Niski",effN:1,conf:95,dev:"CH-IC-1",st:"Nowa",short:"Gwarancja do 28.02.2027"},
];

export const AUTOS: readonly Automation[] = [
  {id:"R1",name:"Wentylacja wg obłożenia",fac:"globus",when:"Zmiana obłożenia",cond:"Obłożenie < 10 osób przez 15 min",then:"AHU-HG-1: tryb 30 %",on:true,appr:false,last:"20:45",res:"ok",impact:1840,runs:124},
  {id:"R2",name:"Oświetlenie zewnętrzne wg zmierzchu",fac:"arena",when:"Zachód słońca",cond:"Brak wydarzenia",then:"OSW-AR-EXT: włącz; wyłącz 23:00",on:true,appr:false,last:"16:12",res:"fail",impact:960,runs:71},
  {id:"R3",name:"Alert mocy umownej 95 %",fac:"csr",when:"Moc 15-min > 285 kW",cond:"Brak",then:"Powiadom kierownika (SMS, e-mail)",on:true,appr:false,last:"18:10",res:"ok",impact:0,runs:9},
  {id:"R4",name:"Nocny tryb pomp obiegowych",fac:"aqua",when:"Codziennie 22:30",cond:"Obiekt zamknięty, brak alarmów jakości wody",then:"PC-1 do PC-6: falownik 70 %",on:true,appr:true,last:"wczoraj 22:30",res:"ok",impact:3280,runs:70},
  {id:"R5",name:"Wykrywanie nocnego zużycia wody",fac:"pools",when:"01:00–05:00, co 15 min",cond:"Przepływ > 0,8 m³/h",then:"Utwórz alert",on:true,appr:false,last:"03:10",res:"ok",impact:0,runs:640},
  {id:"R6",name:"Przypomnienia o przeglądach gwarancyjnych",fac:"all",when:"60 dni przed końcem gwarancji",cond:"Brak zaplanowanego przeglądu",then:"Utwórz zgłoszenie serwisowe",on:false,appr:false,last:"nigdy",res:"off",impact:0,runs:0},
];

export const AHIST: Readonly<Record<string, AutoHistRow[]>> = {
  R1: [["20:45","Obłożenie spadło do 0 osób na 15 min (bramki)","AHU-HG-1 ustawiono na 30 %; potwierdzone przez BMS po 3 s","ok"],["17:02","Obłożenie wzrosło do 48 osób","AHU-HG-1 ustawiono na Auto","ok"]],
  R2: [["16:12","Zachód słońca 15:47 + 25 min","Polecenie wysłane do API oświetlenia; brak potwierdzenia w 5 s. Stan rzeczywisty nieznany","fail"],["wczoraj 16:13","Zachód słońca 15:47 + 25 min","Włączono OSW-AR-EXT; potwierdzone pomiarem 21 kW","ok"]],
  R3: [["18:10","Moc 15-min 287 kW (95,7 % mocy umownej)","Wysłano SMS i e-mail do M. Wójcika","ok"]],
  R4: [["wczoraj 22:30","Harmonogram 22:30; obiekt zamknięty","Zatwierdzone przez A. Kowalczyk; falowniki 70 %, potwierdzone","ok"]],
  R5: [["03:10","Strefa H2O: 2,4 m³/h przez 2 h","Utworzono alert A4","ok"]],
  R6: [],
};

export const LEDGER: readonly LedgerRow[] = [
  {d:"06.10.2026",fac:"aqua",ev:"Nocny tryb pomp obiegowych (falowniki 70 %)",type:"meas",amt:9840,basis:"Licznik podrzędny pomp vs. linia bazowa IX.2026"},
  {d:"14.10.2026",fac:"ice",ev:"Odzysk ciepła z agregatów do c.w.u.",type:"meas",amt:12460,basis:"Licznik ciepła węzła vs. linia bazowa"},
  {d:"21.10.2026",fac:"globus",ev:"Wentylacja wg obłożenia (R1)",type:"meas",amt:7310,basis:"Licznik EM-HG-0, kanał AHU"},
  {d:"03.11.2026",fac:"csr",ev:"Przesunięcie startu pompy ciepła, brak nadwyżek mocy",type:"meas",amt:6920,basis:"Faktura OSD XI vs. X"},
  {d:"08.11.2026",fac:"arena",ev:"Oświetlenie zewnętrzne wg zmierzchu (R2)",type:"meas",amt:5340,basis:"Licznik obwodu oświetlenia"},
  {d:"12.11.2026",fac:"h2o",ev:"Wczesne wykrycie wycieku spłuczki",type:"est",amt:2380,basis:"Unikniony koszt wody, szacunek z przepływu"},
  {d:"27.10.2026",fac:"csr",ev:"Wczesne wykrycie zużycia łożysk pompy P1",type:"est",amt:1150,basis:"Uniknięta naprawa awaryjna, szacunek serwisu"},
  {d:"Q4 2026",fac:"aqua",ev:"Sprzedaż porannych torów klubom",type:"rev",amt:11200,basis:"System rezerwacji, faktury"},
  {d:"Q4 2026",fac:"globus",ev:"Wynajem pustych godzin 21:00–23:00",type:"rev",amt:7440,basis:"System rezerwacji, faktury"},
  {d:"11–31.12.2026",fac:"all",ev:"Prognoza oszczędności i przychodu do końca Q4",type:"fcst",amt:20600,basis:"Model: tempo z 71 dni, korekta pogodowa"},
  {d:"01.10.2026",fac:"all",ev:"Konfiguracja integracji z istniejącymi BMS",type:"inv",amt:41200,basis:"Faktura wdrożeniowa"},
  {d:"01.10.2026",fac:"all",ev:"Wdrożenie i szkolenia",type:"inv",amt:32000,basis:"Faktura wdrożeniowa"},
  {d:"05.10.2026",fac:"bys",ev:"Bramki ESP32 (2 szt.) z montażem",type:"inv",amt:4800,basis:"Faktura sprzętowa"},
];

export const LOG: readonly LogEntry[] = [
  {dev:"OSW-HG-01",t:"16:58:40",a:"Zmiana trybu: Ręczny",by:"M. Kaczmarek (obsługa obiektu)",r:"Potwierdzono"},
  {dev:"OSW-HG-01",t:"07:00:02",a:"Włącz",by:"Harmonogram BMS",r:"Potwierdzono pomiarem"},
  {dev:"AHU-AQ-2",t:"wczoraj 23:05",a:"Tryb nocny 30 %",by:"Harmonogram BMS",r:"Odrzucone przez sterownik (blokada serwisowa)"},
  {dev:"OSW-AR-EXT",t:"16:12:00",a:"Włącz",by:"Automatyzacja R2",r:"Brak potwierdzenia w 5 s"},
];

export const TICKETS: readonly Ticket[] = [
  {id:"ZG-1043",fac:"csr",title:"Awaria pompy obiegowej P2",pri:"Krytyczny",who:"Tomasz Lis",st:"W trakcie",created:"10.12 20:58",due:"11.12",cost:"Gwarancja do 31.03.2027",src:"Alert A2"},
  {id:"ZG-1042",fac:"globus",title:"Awaria czytnika bramki wejściowej",pri:"Średni",who:"Serwis zewnętrzny (umowa)",st:"Otwarte",created:"09.12 14:20",due:"11.12",cost:"W ramach umowy",src:"Zgłoszenie ręczne"},
  {id:"ZG-1039",fac:"h2o",title:"Inspekcja zaworu uzupełniania niecki",pri:"Wysoki",who:"Paweł Nowak",st:"Zaplanowane",created:"08.12 09:10",due:"11.12",cost:"1 800 zł",src:"Alert A4"},
  {id:"ZG-1031",fac:"aqua",title:"Wymiana łożyska pompy PC-2",pri:"Wysoki",who:"Serwis producenta",st:"Zamknięte",created:"18.11 07:40",due:"20.11",cost:"0 zł (gwarancja)",src:"Alert"},
];

export const MAINT: readonly Maint[] = [
  {eq:"Agregat chłodniczy CH-1",fac:"ice",war:"28.02.2027",left:"80 dni",cond:"Przegląd co 6 mies. w ASO; części i robocizna",next:"15.01.2027",cost:"0 zł (gwarancja)",tech:"Serwis producenta",hist:"2 przeglądy, 0 awarii",flag:"Zewnętrzny przegląd za 6 800 zł zbędny",lvl:"warn"},
  {eq:"Pompa obiegowa PC-3",fac:"aqua",war:"31.01.2027",left:"52 dni",cond:"Części i robocizna; przegląd roczny",next:"do 31.01.2027",cost:"0 zł (gwarancja)",tech:"Serwis producenta",hist:"1 przegląd",flag:"Zaplanuj przegląd przed końcem gwarancji",lvl:"warn"},
  {eq:"Pompa obiegowa P2",fac:"csr",war:"31.03.2027",left:"111 dni",cond:"Pełna gwarancja",next:"Naprawa 11.12",cost:"0 zł (gwarancja)",tech:"Tomasz Lis + serwis",hist:"Awaria 10.12",flag:"Naprawa gwarancyjna w toku",lvl:"crit"},
  {eq:"Centrala AHU-2",fac:"aqua",war:"Wygasła 09.2025",left:"",cond:"",next:"20.12.2026",cost:"3 900 zł",tech:"Firma HVAC (umowa)",hist:"4 przeglądy, 1 awaria",flag:"",lvl:""},
  {eq:"Instalacja elektryczna",fac:"globus",war:"Nie dotyczy",left:"",cond:"",next:"15.12.2026",cost:"2 400 zł",tech:"Wykonawca z umowy ramowej",hist:"Przegląd 5-letni",flag:"",lvl:""},
  {eq:"Pompa ciepła PCI-1",fac:"csr",war:"30.06.2028",left:"568 dni",cond:"Przegląd co 12 mies.",next:"05.03.2027",cost:"0 zł (gwarancja)",tech:"Serwis producenta",hist:"1 przegląd",flag:"",lvl:""},
  {eq:"Oświetlenie LED hali",fac:"globus",war:"31.08.2029",left:"995 dni",cond:"Wymiana opraw",next:"Brak",cost:"0 zł",tech:"Dostawca opraw",hist:"1 wymiana oprawy",flag:"",lvl:""},
  {eq:"Bramka ESP32 GW-BY-01",fac:"bys",war:"05.10.2028",left:"665 dni",cond:"Wymiana urządzenia",next:"Diagnostyka 11.12",cost:"0 zł",tech:"SPORTGRID",hist:"Utrata łącza 10.12",flag:"",lvl:""},
];

/** DEMO: kalendarz przeglądów, grudzień 2026: [dzień, opis, poziom]. */
export const CAL: readonly CalEvent[] = [
  [11,"Inspekcja zaworu, Strefa H2O","warn"],
  [11,"Naprawa P2, CSR Łabędzia","crit"],
  [15,"Przegląd elektryczny, Hala Globus",""],
  [17,"Badanie wody, Aqua Lublin",""],
  [20,"Serwis AHU-2, Aqua Lublin",""],
  [22,"Kalibracja liczników, CSR",""],
  [29,"Przegląd CH-2, Icemania",""],
];

export const INTEG: readonly Integration[] = [
  {name:"BMS Aqua Lublin",type:"BACnet/IP",fac:"aqua",st:"ok",dev:38,pts:312,sync:"21:40:02",fresh:"2 s",err:"Brak",perm:"Odczyt + sterowanie zatwierdzone",kind:"ext"},
  {name:"BMS Hala Globus",type:"BACnet/IP",fac:"globus",st:"ok",dev:16,pts:86,sync:"21:40:01",fresh:"2 s",err:"Brak",perm:"Odczyt + sterowanie zatwierdzone",kind:"ext"},
  {name:"Liczniki energii",type:"Modbus TCP",fac:"all",st:"ok",dev:14,pts:168,sync:"21:40:00",fresh:"60 s",err:"Brak",perm:"Tylko odczyt",kind:"ext"},
  {name:"Agregaty chłodnicze Icemania",type:"Modbus RTU",fac:"ice",st:"ok",dev:4,pts:54,sync:"21:39:58",fresh:"6 s",err:"Brak",perm:"Tylko odczyt (krytyczne)",kind:"ext"},
  {name:"Wodomierze",type:"MQTT (TLS)",fac:"pools",st:"ok",dev:5,pts:15,sync:"21:39:40",fresh:"30 s",err:"Brak",perm:"Tylko odczyt",kind:"ext"},
  {name:"BMS i oświetlenie Arena",type:"BACnet/IP + HTTP API",fac:"arena",st:"warn",dev:41,pts:204,sync:"21:39:20",fresh:"41 s",err:"3 z 12 poleceń bez potwierdzenia",perm:"Odczyt + sterowanie zatwierdzone",kind:"ext"},
  {name:"Kontrola dostępu",type:"HTTP API",fac:"globus",st:"err",dev:2,pts:6,sync:"18:41:12",fresh:"3 h",err:"HTTP 504, przekroczony czas",perm:"Tylko odczyt",kind:"ext"},
  {name:"Bramka ESP32 Icemania",type:"Bramka ESP32",fac:"ice",st:"ok",dev:3,pts:9,sync:"21:39:45",fresh:"15 s",err:"Brak",perm:"Odczyt + sterowanie oświetleniem",kind:"phys"},
  {name:"Bramka ESP32 Bystrzyca",type:"Bramka ESP32",fac:"bys",st:"err",dev:12,pts:12,sync:"19:58:10",fresh:"1 h 42 min",err:"Brak łącza LTE",perm:"Tylko odczyt",kind:"phys"},
  {name:"System rezerwacji SPORTGRID",type:"HTTP API",fac:"all",st:"ok",dev:0,pts:42,sync:"21:40:00",fresh:"5 s",err:"Brak",perm:"Odczyt",kind:"ext"},
  {name:"Faktury i taryfy (CSV)",type:"Import ręczny",fac:"all",st:"ok",dev:0,pts:0,sync:"01.12.2026",fresh:"miesięczne",err:"Brak",perm:"Odczyt",kind:"ext"},
  {name:"Furtka SmartGate (stanowisko demo)",type:"Bramka ESP32",fac:"csr",st:"sim",dev:1,pts:2,sync:"symulacja",fresh:"n/d",err:"Brak połączenia z backendem w prototypie",perm:"Sterowanie (demo)",kind:"sim"},
];

/** DEMO: [imię i nazwisko, rola, obiekty, uprawnienia, ostatnie logowanie]. */
export const USERS: readonly UserRow[] = [
  ["Katarzyna Lewandowska","Administrator systemu","Wszystkie obiekty","Sterowanie zatwierdzone, zatwierdzanie poleceń","21:40"],
  ["Anna Kowalczyk","Kierownik obiektu","Aqua Lublin","Sterowanie, zatwierdzanie w obiekcie","21:12"],
  ["Paweł Nowak","Kierownik obiektu","Strefa H2O","Sterowanie w obiekcie","19:30"],
  ["Krzysztof Zając","Kierownik obiektu","Icemania","Sterowanie w obiekcie","20:05"],
  ["Ewa Mazur","Kierownik obiektu","Hala Globus","Sterowanie w obiekcie","18:47"],
  ["Marek Wójcik","Kierownik obiektu","CSR Łabędzia","Sterowanie, zatwierdzanie w obiekcie","21:02"],
  ["Tomasz Lis","Technik utrzymania","Arena Lublin, Stadion Bystrzyca, CSR","Zgłoszenia, odczyt","20:58"],
  ["Joanna Pawlak","Analityk finansowy","Wszystkie obiekty","Finanse, tylko odczyt","16:20"],
];
