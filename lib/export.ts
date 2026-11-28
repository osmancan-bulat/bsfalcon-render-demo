/** CSV metni: UTF-8 BOM, ";" ayırıcı ve virgüllü ondalık (Türkçe Excel), tırnaklı hücreler, formül enjeksiyonu koruması. */
export function toCsv(rows: (string | number)[][]): string {
  return (
    "﻿" +
    [["DATOS DE DEMOSTRACIÓN — No son registros reales de la empresa."], ...rows]
      .map((r) =>
        r
          .map(
            (v) =>
              '"' +
              (typeof v === "string" && /^[=+@\-\t\r]/.test(v)
                ? "'" + v
                : typeof v === "number"
                  ? String(v).replace(".", ",")
                  : String(v)
              ).replaceAll('"', '""') +
              '"',
          )
          .join(";"),
      )
      .join("\r\n")
  );
}
/** Dışa aktarma kapısı (Güvenlik katmanı ayarlar): indirme yetkisi + yeniden doğrulama + kayıt. */
let exportGate: ((name: string) => Promise<boolean>) | null = null;
export const setExportGate = (g: typeof exportGate) => {
  exportGate = g;
};
export async function csvDownload(rows: (string | number)[][], name: string) {
  if (exportGate && !(await exportGate(name))) return;
  const url = URL.createObjectURL(
    new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8;" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
