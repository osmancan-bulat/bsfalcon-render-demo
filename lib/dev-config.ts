// Opciones de desarrollador (selector de idioma de revisión español/turco).
// ÚNICO interruptor: se habilitan solo si la compilación define NEXT_PUBLIC_CAPITEL_DEV_OPTIONS=1
// (desarrollo local o una configuración de prueba privada). La demo publicada para la empresa se compila sin esa
// variable: no muestra opciones de desarrollador, ignora cualquier idioma guardado y queda siempre en español.
export const DEV_OPTIONS_ENABLED = process.env.NEXT_PUBLIC_CAPITEL_DEV_OPTIONS === "1";
