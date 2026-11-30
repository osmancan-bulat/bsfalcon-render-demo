// Cuenta temporal de presentación. Solo para la compilación española separada.
// El verificador y los datos viven en el navegador; esto no sustituye autenticación de servidor.
export const DEMO_LOGIN_ENABLED = process.env.NEXT_PUBLIC_CAPITEL_DEMO_LOGIN === "1";
export const DEMO_LOGIN_USER = {
  id: "DEMO-CAPITEL-CAN",
  username: "can",
  email: "can@capitel-demo.test",
  name: "Can · Dirección",
  role: "admin" as const,
  active: true,
  failed: 0,
  createdAt: 0,
  hash: "dyLYJ4LT/tYhB4aNOpbphVFQaIkdtNcuoWwkKXVwK5M=",
  salt: "pzwW5XjYgA4cu4h14UfC4Q==",
  iterations: 210000,
};
