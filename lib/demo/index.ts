// DEMO: zbiorczy eksport wszystkich mocków aplikacji mieszkańca — każdy plik w nagłówku mówi, który endpoint go zastąpi.
// Jedno miejsce importu ułatwia późniejsze usunięcie: grep "@/lib/demo" pokaże każde użycie mocka.

export * from "./access";
export * from "./auth";
export * from "./content";
export * from "./duration";
export * from "./lane";
export * from "./location";
export * from "./names";
export * from "./payment";
export * from "./photos";
export * from "./ranking";
export * from "./route";
export * from "./slots";
