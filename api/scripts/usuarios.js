// Administra el personal de la base indicada en DATABASE_URL (local o la de Vercel).
//   npm run usuarios -- listar
//   npm run usuarios -- crear <usuario> "<nombre completo>" <ROL> <contraseña>
//   npm run usuarios -- clave <usuario> <contraseña nueva>
//   npm run usuarios -- desactivar <usuario>
//   npm run usuarios -- activar <usuario>
// Roles: ADMINISTRADOR, CAJERO, COCINA, MOZO
import bcrypt from 'bcryptjs';
import pg from 'pg';

const ROLES = ['ADMINISTRADOR', 'CAJERO', 'COCINA', 'MOZO'];
const LONGITUD_MINIMA_CLAVE = 8;
const COSTO_BCRYPT = 12;

function validarClave(clave) {
  if (!clave || clave.length < LONGITUD_MINIMA_CLAVE) {
    throw new Error(`La contraseña debe tener al menos ${LONGITUD_MINIMA_CLAVE} caracteres.`);
  }
}

async function listar(bd) {
  const { rows } = await bd.query(
    `SELECT u.username, u.nombre, r.nombre AS rol, u.activo
       FROM usuario u JOIN rol r USING (id_rol) ORDER BY r.nombre, u.username`,
  );
  console.table(rows);
}

async function crear(bd, [usuario, nombreCompleto, rol, clave]) {
  if (!usuario || !nombreCompleto || !ROLES.includes(rol)) {
    throw new Error(`Uso: npm run usuarios -- crear <usuario> "<nombre completo>" <${ROLES.join('|')}> <contraseña>`);
  }
  validarClave(clave);
  const hash = await bcrypt.hash(clave, COSTO_BCRYPT);
  await bd.query(
    `INSERT INTO usuario (id_rol, username, nombre, password_hash)
     SELECT id_rol, $1, $2, $3 FROM rol WHERE nombre = $4`,
    [usuario, nombreCompleto, hash, rol],
  );
  console.log(`Usuario "${usuario}" creado con rol ${rol}.`);
}

async function cambiarClave(bd, [usuario, clave]) {
  validarClave(clave);
  const hash = await bcrypt.hash(clave, COSTO_BCRYPT);
  const { rowCount } = await bd.query(
    'UPDATE usuario SET password_hash = $2, intentos_fallidos = 0, bloqueado_hasta = NULL WHERE username = $1',
    [usuario, hash],
  );
  console.log(rowCount ? `Contraseña de "${usuario}" cambiada.` : `No existe el usuario "${usuario}".`);
}

async function cambiarActivo(bd, usuario, activo) {
  const { rowCount } = await bd.query('UPDATE usuario SET activo = $2 WHERE username = $1', [usuario, activo]);
  console.log(rowCount ? `Usuario "${usuario}" ${activo ? 'activado' : 'desactivado'}.` : `No existe el usuario "${usuario}".`);
}

if (!process.env.DATABASE_URL) {
  console.error('Falta DATABASE_URL en el .env (la cadena de conexión de la base).');
  process.exit(1);
}

const [accion, ...argumentos] = process.argv.slice(2);
const bd = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await bd.connect();
  if (accion === 'listar') await listar(bd);
  else if (accion === 'crear') await crear(bd, argumentos);
  else if (accion === 'clave') await cambiarClave(bd, argumentos);
  else if (accion === 'desactivar') await cambiarActivo(bd, argumentos[0], false);
  else if (accion === 'activar') await cambiarActivo(bd, argumentos[0], true);
  else console.log('Acciones: listar, crear, clave, desactivar, activar (detalle al inicio de scripts/usuarios.js)');
} catch (error) {
  console.error(error.code === '23505' ? 'Ese nombre de usuario ya existe.' : error.message);
  process.exitCode = 1;
} finally {
  await bd.end().catch(() => {});
}
