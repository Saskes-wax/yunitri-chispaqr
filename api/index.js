// Punto de entrada de la API en Vercel.
// Vercel ejecuta este archivo como función: recibe cada petición a /api/* y se la pasa a Express.
// En Docker o en local se sigue usando src/server.js (que sí abre un puerto con listen).
import { crearApp } from './src/app.js';

export default crearApp();
