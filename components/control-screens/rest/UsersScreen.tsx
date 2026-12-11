"use client";

import { Btn, PageHead, RowTh, Screen, sx, TableScroll, useControl, useScreenTitle } from "@/components/control-ui";
import { USERS } from "@/lib/demo/control/data";

// G6: Użytkownicy — 1:1 z projektu (dane DEMO); zaproszenie tylko jako symulacja (toast).

const initials = (n: string) =>
  n
    .split(" ")
    .map((x) => x[0])
    .join("");

export function UsersScreen() {
  useScreenTitle("Użytkownicy");
  const ctl = useControl();
  return (
    <Screen>
      <PageHead
        title="Użytkownicy"
        sub="Role i zakres uprawnień do obiektów oraz sterowania"
        demo
        actions={
          <Btn variant="primary" onClick={() => ctl.flash("Zaproszenie wysłane (symulacja)")}>
            Zaproś użytkownika
          </Btn>
        }
      />
      <div className="card">
        <TableScroll minWidth={900} label="Użytkownicy">
          <thead>
            <tr>
              <th scope="col" style={{ width: "24%" }}>
                Osoba
              </th>
              <th scope="col" style={{ width: "18%" }}>
                Rola
              </th>
              <th scope="col" style={{ width: "22%" }}>
                Obiekty
              </th>
              <th scope="col" style={{ width: "26%" }}>
                Uprawnienia
              </th>
              <th scope="col" style={{ width: "10%" }}>
                Ostatnio
              </th>
            </tr>
          </thead>
          <tbody>
            {USERS.map((u) => (
              <tr key={u[0]}>
                <RowTh>
                  <span className="row" style={sx("gap:10px")}>
                    <span
                      aria-hidden="true"
                      style={sx("width:26px;height:26px;border-radius:50%;background:#1F1F23;border:1px solid #2E2E33;display:inline-flex;align-items:center;justify-content:center;font-size:10.5px")}
                    >
                      {initials(u[0])}
                    </span>
                    {u[0]}
                  </span>
                </RowTh>
                <td>{u[1]}</td>
                <td className="mut" style={sx("white-space:normal")}>
                  {u[2]}
                </td>
                <td className="mut" style={sx("white-space:normal;font-size:12px")}>
                  {u[3]}
                </td>
                <td className="mono dim">{u[4]}</td>
              </tr>
            ))}
          </tbody>
        </TableScroll>
      </div>
    </Screen>
  );
}
